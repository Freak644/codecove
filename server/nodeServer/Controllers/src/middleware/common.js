import { checkRequest } from "./progressTracker.js";


// IP resolution and the network budget run once before cookie parsing.
export const commonStack = [
    checkRequest,
    function validateQuery(req, res, next) {
        res.set("Cache-Control", "private, no-store");
        if (Object.values(req.query).some(value => typeof value !== "string" || value.includes("\0"))) {
            return res.status(400).json({ err: "Invalid or repeated query parameter." });
        }
        next();
    },
];
