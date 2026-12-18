import { checkRequest } from "./progressTracker.js";
import { attachIP } from "../../../lib/ipReader.js";

// Shared observability/IP context only. Rate limits are attached explicitly
// per route so public IP limits and authenticated user limits stay separate.
export const commonStack = [
    attachIP,
    checkRequest,
    function validateQuery(req, res, next) {
        res.set("Cache-Control", "private, no-store");
        if (Object.values(req.query).some(value => typeof value !== "string" || value.includes("\0"))) {
            return res.status(400).json({ err: "Invalid or repeated query parameter." });
        }
        next();
    },
];
