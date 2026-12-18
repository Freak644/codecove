import { isUtf8 } from "node:buffer";
import { json } from "express";
import multer from "multer";

export const text = value => typeof value === "string" && value.isWellFormed() && !value.includes("\0");
export const identifier = value => text(value) && /^[\w-]{1,36}$/.test(value);
export const flag = value => typeof value === "boolean";
export const optional = check => value => value === undefined || check(value);

export function matchesFields(body, fields) {
    return body !== null && typeof body === "object" && !Array.isArray(body)
        && Object.keys(body).every(key => Object.hasOwn(fields, key))
        && Object.entries(fields).every(([key, check]) => check(Object.hasOwn(body, key) ? body[key] : undefined));
}

// The route supplies the shape and may opt into a larger limit for source text.
export function jsonBody(fields, limit = 64 * 1024) {
    const parse = json({
        limit, strict: true, inflate: false,
        verify(_req, _res, buffer, encoding) {
            if (encoding !== "utf-8" || !isUtf8(buffer)) throw new Error("Expected UTF-8 JSON");
        },
    });
    return function parseJsonBody(req, res, next) {
        if (!req.is("application/json")) return res.status(415).json({ err: "Use application/json." });
        parse(req, res, error => {
            if (error) return next(error);
            if (req.aborted || res.writableEnded) return;
            if (!matchesFields(req.body, fields)) return res.status(400).json({ err: "Invalid or missing request fields." });
            next();
        });
    };
}

const emptyJson = jsonBody({});
export function noBody(req, res, next) {
    if (!req.headers["transfer-encoding"] && !Number(req.headers["content-length"])) return next();
    return emptyJson(req, res, next);
}

export function requireMultipart(req, res, next) {
    if (!req.is("multipart/form-data")) return res.status(415).json({ err: "Use multipart/form-data." });
    next();
}

const unavailable = new Set([
    "LIMIT_STORE_UNAVAILABLE", "ER_QUERY_TIMEOUT", "ER_CON_COUNT_ERROR", "ER_LOCK_WAIT_TIMEOUT",
    "ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "PROTOCOL_CONNECTION_LOST",
]);

export function apiError(error, req, res, next) {
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) return next(error);
    if (unavailable.has(error.code) || error.message === "Queue limit reached.") {
        res.set("Retry-After", "2");
        return res.status(503).json({ err: "Service temporarily unavailable. Please retry shortly." });
    }
    if (error instanceof multer.MulterError) {
        const overLimit = ["LIMIT_FILE_SIZE", "LIMIT_FIELD_VALUE", "LIMIT_PART_COUNT", "LIMIT_FIELD_COUNT", "LIMIT_FILE_COUNT"].includes(error.code);
        return res.status(overLimit ? 413 : 400).json({ err: "Invalid upload field or upload limit exceeded." });
    }
    switch (error.type) {
        case "entity.too.large":
            return res.status(413).json({ err: "Request body too large." });
        case "encoding.unsupported":
        case "charset.unsupported":
            return res.status(415).json({ err: "Unsupported request encoding." });
        case "entity.parse.failed":
        case "entity.verify.failed":
        case "request.size.invalid":
        case "request.aborted":
            return res.status(400).json({ err: "Invalid request body." });
    }
    if (error instanceof URIError && error.status === 400) return res.status(400).json({ err: "Invalid request path." });
    console.error("API request failed", {
        requestId: req.requestId, method: req.method, route: req.route?.path, code: error.code || error.name,
    });
    res.status(500).json({ err: "Server side error." });
}
