import { withAudience } from "../../Controllers/src/services/audience.js";
import { anonymousLimiter } from "../../Controllers/rateLimits.js";
import { unavailable, reject } from "../../Controllers/src/limits/responses.js";
import { observe } from "../../Controllers/src/limits/metrics.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import { CrntUser } from "../getUsers/userInfo/getCurrentUserdata.js";
import { activeSession, logoutIdentity, renewSession } from "./activeSession.js";
import redis from "../../Controllers/src/config/redis.js";
import { restrictedApi, api, accessSeconds, nowSeconds } from "./accessTokens.js";

function lifetime(claims) {
    const expiresIn = Math.max(0, claims.exp - nowSeconds());
    // A shorter final access token already reaches the absolute session deadline.
    return { expiresIn, renewable: claims.exp - claims.iat === accessSeconds };
}

async function browserSession(req, allowLogout, limited) {
    if (req.cookies?.myAuthToken) {
        const claims = await activeSession(req.cookies.myAuthToken, api, req.userIp);
        if (claims) return claims;
        if (limited || allowLogout) {
            const scoped = await activeSession(req.cookies.myAuthToken, restrictedApi, req.userIp);
            if (scoped) return {...scoped, limited:true};
        }
    }
    return allowLogout ? logoutIdentity(req) : null;
}
function complete(req) {
    completeRequest(req.userIp, req.originalUrl.split("?")[0]);
}
export const accountAuth = (req,res,next) => authenticate(req,res,next,false,true);
export const Auth = (req, res, next) => authenticate(req, res, next, false);
export const logoutAuth = (req, res, next) => authenticate(req, res, next, true);

async function authenticate(req, res, next, allowLogout, limited=false) {
    const started = performance.now();
    try {
        const claims = await browserSession(req, allowLogout, limited);
        observe("authentication", started);
        if (res.destroyed || res.writableEnded) return;
        if (claims) {
            if (!allowLogout && !claims.limited && process.env.SAFETY_SOCKET) {
                const path = req.originalUrl.split("?")[0].toLowerCase().replace(/^\/myserver(?=\/)/, "");
                const keys = ["policy:ban:"+claims.user_id];
                if (!limited) keys.push("policy:maintenance");
                if (/^\/writepost\/(createpost|editpost)\/?$/.test(path) ||
                    (req.method === "PUT" && /^\/events\/[^/]+\/?$/.test(path)) ||
                    (path.startsWith("/projects") && ["POST","PUT","PATCH"].includes(req.method))) {
                    keys.push("policy:posts", "policy:posting:" + claims.user_id);
                }
                if (/^\/writepost\/addcomment\/?$/.test(path)) {
                    keys.push("policy:posts", "policy:commenting:" + claims.user_id);
                }
                if (req.is("multipart/form-data")) keys.push("policy:uploads","policy:uploading:"+claims.user_id);
                if (/^\/projects\/[^/]+\/(file|release)\/?$/.test(path) && ["GET","HEAD"].includes(req.method)) keys.push("policy:downloads");
                if (await redis.exists(keys)) return res.status(403).json({err:"This action is currently restricted."});
            }
            req.authData = claims;
            return withAudience(claims, next);
        }
        complete(req);
        return anonymousLimiter(req, res, () => {
            if (req.route?.path === "/checkAuth") return res.status(401).json({ loggedIn: true, details: "Please login" });
            return res.set("X-Session-Status", "required").status(401).json({ err: "Please login" });
        });
    } catch {
        if (res.destroyed || res.writableEnded) return;
        complete(req);
        return unavailable(res);
    }
}
export async function checkAuth(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        const claims = req.authData;
        const userInfo = claims.limited ? {user_id:claims.user_id,limited:true} : await CrntUser(claims.user_id);
        if (userInfo.err) return unavailable(res);
        // Keep the existing web client's response convention.
        return res.status(201).json({ loggedIn: false, userInfo, ...lifetime(claims) });
    } catch {
        return unavailable(res);
    } finally { complete(req); }
}

// Services forward only myAuthToken. This read-only endpoint cannot renew a browser session.
export async function inspectSession(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        const claims = await activeSession(req.cookies?.myAuthToken, api, req.userIp);
        if (!claims) return res.sendStatus(401);
        const { user_id, session_id, device_id, exp } = claims;
        return res.json({ user_id, session_id, device_id: device_id ?? null, exp });
    } catch {
        return res.sendStatus(503);
    } finally { complete(req); }
}
export async function refreshSession(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        if (Object.keys(req.query).length) return res.status(400).json({ err: "Unexpected refresh parameters." });
        const claims = await renewSession(req, res);
        if (res.destroyed || res.writableEnded) return;
        if (claims?.denied) return reject(res, claims.denied);
        // A stale response must never clear cookies another tab has just rotated.
        if (!claims) return res.status(401).json({ err: "Session expired. Please sign in." });
        return res.json({ user_id: claims.user_id, ...lifetime(claims) });
    } catch {
        if (res.destroyed || res.writableEnded) return;
        return unavailable(res);
    } finally { complete(req); }
}
