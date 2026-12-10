import { activeSession } from "./activeSession.js";
import { CrntUser } from "../getUsers/userInfo/getCurrentUserdata.js";

export async function Auth(req, res, next) {
    try {
        const claims = await activeSession(req.cookies.myAuthToken);
        if (!claims) return res.status(401).json({ err: "Invalid or expired login session" });
        req.authData = claims;
        return next();
    } catch {
        return res.status(500).json({ err: "Server side error" });
    }
}

export async function checkAuth(req, res) {
    try {
        const claims = await activeSession(req.cookies.myAuthToken);
        if (!claims) return res.status(401).json({ loggedIn: true, details: "Please login" });
        const userInfo = await CrntUser(claims.user_id);
        if (userInfo.err) return res.status(401).json({ loggedIn: true, details: "Invalid user" });
        return res.status(201).json({ loggedIn: false, userInfo });
    } catch {
        return res.status(500).json({ loggedIn: true, details: "Server side error" });
    }
}
