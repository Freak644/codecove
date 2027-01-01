import { safety } from "../../API/Safety/routes.js";
import { apiError } from "./middleware/requestBody.js";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { attachIP, trustProxy } from "../../lib/ipReader.js";
import { networkLimiter } from "../rateLimits.js";
import { unavailable } from "./limits/responses.js";

import sessionConfig from "./config/session.js";
import { timeOut } from "./middleware/timeOut.js";
import { readRoutes, userRoutes, writeRoutes } from "./Routes/user.route.js";
import { authRoute } from "./Routes/auth.Route.js";
import { readAchievement, writeAchievement } from "./Routes/achievement.Route.js";
import { readPost, writePost } from "./Routes/post.Route.js";
import { readProject, writeProject } from "./Routes/project.Route.js";
import { events } from "./Routes/event.Route.js";
import emailRoute from "./Routes/email.Route.js";
import { imgRoutes } from "./Routes/image.route.js";

const myApp = express();
myApp.disable("x-powered-by");

myApp.set("trust proxy", trustProxy);

// Set FRONTEND_URLS to a comma-separated list of exact browser origins.
// FRONTEND_URL remains supported as a backward-compatible fallback.
const configuredOrigins =
    process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "";

const allowedOrigins = new Set(
    configuredOrigins
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
);

if (allowedOrigins.size === 0) {
    console.warn(
        "[CORS] No FRONTEND_URLS or FRONTEND_URL configured; browser cross-origin requests will not receive CORS permission."
    );
}

myApp.use(
    cors({
        origin(origin, callback) {
            // Requests without an Origin header (for example, server-to-server
            // calls) do not need CORS response headers.
            if (!origin) return callback(null, false);
            return callback(null, allowedOrigins.has(origin));
        },
        credentials: true,
        exposedHeaders: ["Retry-After", "X-Session-Status"],
    })
);


// Only OAuth callbacks and other reads accept ordinary cross-site navigation.
myApp.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    const site = req.get("Sec-Fetch-Site");
    const origin = req.get("Origin");
    // A sibling site must not use an image or navigation to exhaust a signed-in
    // visitor's checkAuth quota. OAuth callbacks still allow navigation.
    const sessionCheck = /^\/auth\/checkAuth\/?$/i.test(req.path);
    if ((sessionCheck || !["GET", "HEAD", "OPTIONS"].includes(req.method)) && site !== "same-origin" &&
        (origin || site === "cross-site" || site === "same-site") && !allowedOrigins.has(origin)) {
        return res.status(403).json({ err: "Untrusted request origin." });
    }
    next();
});

myApp.use(timeOut);
myApp.use(attachIP, networkLimiter);
myApp.use(async (req,res,next)=>{
    if(process.env.SAFETY_SOCKET && /^\/user\/createuser\/?$/i.test(req.path)){
        const {default:redis}=await import("./config/redis.js");
        if(await redis.exists(["policy:registration","policy:maintenance"]))return res.status(403).json({err:"Registration paused."});
    }
    next();
});
myApp.use(cookieParser());

function browserState(req, res, next) {
    sessionConfig(req, res, error => error ? unavailable(res) : next());
}


// Routes
myApp.use("/safety", safety);
myApp.use(imgRoutes);
// Browser state is used by registration, recovery and OAuth. API authentication
// independently verifies the access cookie against Redis in Auth.
myApp.use("/email", browserState, emailRoute);
myApp.use("/user", browserState, userRoutes);
myApp.use("/auth", (req, res, next) => {
    if (/^\/(checkAuth|refresh|twoFactor(?:\/cancel)?)\/?$/i.test(req.path)) return next();
    browserState(req, res, next);
}, authRoute);
myApp.use("/readUser", readRoutes);
myApp.use("/writeUser", writeRoutes);
myApp.use("/readPost", readPost);
myApp.use("/writePost", writePost);
myApp.use("/readAchievement", readAchievement);
myApp.use("/writeAchievement", writeAchievement);

myApp.use("/events", events);
myApp.use("/projects", readProject, writeProject);
myApp.use((_req, res) => res.status(404).json({ err: "API route not found." }));
myApp.use(apiError);
export default myApp;
