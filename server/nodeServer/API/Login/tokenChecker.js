import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import { CrntUser } from "../getUsers/userInfo/getCurrentUserdata.js";
import { activeSession, renewSession } from "./activeSession.js";
import { api } from "./accessTokens.js";

async function browserSession(req, res) {
    if (req.cookies?.myAuthToken) {
        const claims = await activeSession(req.cookies.myAuthToken, api, req.userIp);
        if (claims) return claims;
    }
    return renewSession(req, res);
}
function complete(req) {
    completeRequest(req.userIp, req.originalUrl.split("?")[0]);
}
export async function Auth(req, res, next) {
    try {
        const claims = await browserSession(req, res);
        if (claims) {
            req.authData = claims;
            return next();
        }
        complete(req);
        return res.status(401).json({ err: "Please login" });
    } catch {
        complete(req);
        return res.status(503).json({ err: "Session service unavailable" });
    }
}
export async function checkAuth(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        const claims = await browserSession(req, res);
        if (!claims) return res.status(401).json({ loggedIn: true, details: "Please login" });
        const userInfo = await CrntUser(claims.user_id);
        if (userInfo.err) return res.status(503).json({ loggedIn: true, details: "User unavailable" });
        // Keep the existing web client's response convention.
        return res.status(201).json({ loggedIn: false, userInfo });
    } catch {
        return res.status(503).json({ loggedIn: true, details: "Session service unavailable" });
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
        return res.sendStatus(await renewSession(req, res) ? 204 : 401);
    } catch {
        return res.sendStatus(503);
    } finally { complete(req); }
}
