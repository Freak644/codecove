import { createHash } from "node:crypto";

function originOf(value) {
    try {
        const url = new URL(value);
        if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
        return undefined;
    }
}

const origins = new Set((process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "")
    .split(",").map(originOf).filter(Boolean));

// Auth checks the session separately. Browser metadata prevents a foreign page
// from embedding a file using the signed-in visitor's cookies.
export function mediaRequest(req, res, next) {
    res.set({
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
        "Cache-Control": "private, no-store",
        "CDN-Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    });
    const site = req.get("Sec-Fetch-Site");
    const origin = req.get("Origin");
    const referrer = req.get("Referer");
    const trusted = site ? site === "same-origin" : origins.has(originOf(referrer || origin));
    const destination = req.get("Sec-Fetch-Dest");
    const download = req.route.path === "/:id/release" ||
        (req.route.path === "/:id/file" && req.query.download === "1" && req.query.image !== "1");
    if (!trusted || (origin && !origins.has(origin)) || (referrer && !origins.has(originOf(referrer))) ||
        (destination && !["image", "empty"].includes(destination) && !(download && destination === "document"))) {
        return res.status(403).json({ err: "Open this file in EchoNexy." });
    }
    next();
}

// Called only after authorization. Include the resource and representation in
// the validator so an image, a download and a source preview can never alias.
export function mediaTag(...parts) {
    const hash = createHash("sha256").update(JSON.stringify(parts)).digest("base64url");
    return '"enx-' + hash + '"';
}

export function mediaCurrent(req, res, tag) {
    res.set({ "ETag": tag, "X-EchoNexy-Media": "1", "Cache-Control": "private, no-cache" });
    if (req.get("If-None-Match") !== tag) return false;
    res.status(304).end();
    return true;
}
