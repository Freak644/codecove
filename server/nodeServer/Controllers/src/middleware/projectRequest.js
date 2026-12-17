import { ProjectError, problem } from "../../../API/projects/files.js";
import { checkProjectOwner } from "../../../API/projects/repository.js";

const trustedOrigins = new Set(
    (process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "")
        .split(",").map(origin => origin.trim()).filter(Boolean)
);

export function projectRequest(req, res, next) {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    const { id } = req.params;
    if (id !== undefined && !/^(?:[\w-]{21}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(id)) {
        throw problem(400, "Invalid project ID.");
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
        const site = req.get("Sec-Fetch-Site");
        const origin = req.get("Origin");
        // Same-origin browser requests can arrive through the Vite reverse proxy.
        if (site !== "same-origin" && (origin || site) && !trustedOrigins.has(origin)) {
            throw problem(403, "Untrusted project origin");
        }
    }
    next();
}

// Reject unauthorized uploads before buffering them. The transaction rechecks ownership.
export async function requireProjectOwner(req, res, next) {
    await checkProjectOwner(req.params.id, req.authData.user_id);
    next();
}

export function projectError(error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error instanceof ProjectError) return res.status(error.status).json({ err: error.message });
    next(error);
}
