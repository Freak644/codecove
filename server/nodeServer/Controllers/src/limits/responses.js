import { count } from "./metrics.js";

export function rejection(decision) {
    const blocked = ["blocked", "created"].includes(decision.kind);
    return {
        success: false,
        code: blocked ? "ACCOUNT_TEMPORARILY_BLOCKED" : "RATE_LIMIT_EXCEEDED",
        message: blocked ? "Your account is temporarily restricted due to repeated excessive requests."
            : "Too many requests. Please try again later.",
        retryAfter: Math.max(1, Math.ceil(decision.ms / 1000)),
    };
}

export function reject(res, decision) {
    const body = rejection(decision);
    return res.set("Cache-Control", "private, no-store").set("Retry-After", String(body.retryAfter)).status(429).json(body);
}

export function unavailable(res) {
    count("infrastructure_failures");
    if (res.destroyed || res.writableEnded) return;
    return res.set("Cache-Control", "private, no-store").set("Retry-After", "2").status(503).json({
        success: false, code: "AUTH_SERVICE_UNAVAILABLE", message: "Authentication service is temporarily unavailable.",
    });
}
