// Test-only comparison against the former checkAuth stack on the same fixture.
// Bound to loopback and never imported by application code.
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import session from "../nodeServer/Controllers/src/config/session.js";
import { checkAuth } from "../nodeServer/API/Login/tokenChecker.js";
import { activeSession } from "../nodeServer/API/Login/activeSession.js";
import { trustProxy } from "../nodeServer/lib/ipReader.js";
import { measureLimits } from "./limitMeasurements.js";

export async function legacyComparison(redis, concurrency, request) {
    assert.match(process.env.mySQL_DB, /^feed_test_[a-f0-9]{32}$/);
    const app = express();
    app.set("trust proxy", trustProxy);
    app.use(cookieParser(), session);
    app.get("/auth/checkAuth", rateLimit({
        windowMs: 60000, max: 60, standardHeaders: true, legacyHeaders: false,
        store: new RedisStore({ prefix: "bench:legacy:", sendCommand: (...args) => redis.sendCommand(args) }),
    }), async (req, res, next) => {
        req.authData = await activeSession(req.cookies.myAuthToken);
        if (!req.authData) return res.sendStatus(401);
        next();
    }, checkAuth);
    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const url = "http://127.0.0.1:" + server.address().port;
        for (let i = 0; i < 20; i++) await request(i, url);
        const rows = await measureLimits(redis, "legacy approximation", 500, concurrency, i => request(i, url));
        assert(rows.every(r => r.status === 201));
    } finally {
        server.closeAllConnections();
        server.close();
    }
}
