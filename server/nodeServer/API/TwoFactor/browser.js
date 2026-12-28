import { cookieOptions, nowSeconds } from "../Login/accessTokens.js";
import { knownDevice } from "../Login/browserDevice.js";
import { digest, randomToken } from "./crypto.js";

export const returnCookie = "__Host-enxReturn";
export const challengeCookie = "__Host-enxChallenge";
export const cookieToken = value => typeof value === "string" && /^[\w-]{43}$/.test(value) ? value : null;

export function clearFactorCookies(req,res) {
    for (const name of [challengeCookie,returnCookie]) {
        if (req.cookies?.[name]) res.clearCookie(name,cookieOptions);
    }
}

// This credential is only a first factor after natural expiry. It cannot refresh a session.
// Keep a fixed deadline across code-only returns, even when the ticket rotates.
export async function remember(db, userId, sessionId, device, expires = nowSeconds()+30*86400) {
    const token = randomToken();
    await db.execute("DELETE FROM totp_returns WHERE user_id=? AND (device_id=? OR expires_at<=?)",
        [userId,device,nowSeconds()]);
    await db.execute("INSERT INTO totp_returns(session_id,user_id,device_id,token_hash,expires_at) VALUES (?,?,?,?,?)",
        [sessionId,userId,device,digest(token),expires]);
    return {token,expires};
}
export function sendReturn(res, grant) {
    res.cookie(returnCookie,grant.token,{...cookieOptions,maxAge:Math.max(0,grant.expires-nowSeconds())*1000});
}

export async function readReturn(db,req,lock=false) {
    const token = cookieToken(req.cookies?.[returnCookie]);
    if (!token) return null;
    const device = await knownDevice(req);
    if (!device) return null;
    const now = nowSeconds();
    const [[row]] = await db.execute(`SELECT r.user_id,r.session_id,r.expires_at,r.device_id
        FROM totp_returns r JOIN session_credentials c ON c.session_id=r.session_id AND c.device_id=r.device_id
        JOIN user_sessions s ON s.session_id=r.session_id AND s.user_id=r.user_id
        JOIN users u ON u.user_id=r.user_id JOIN user_2fa t ON t.user_id=u.user_id AND t.enabled=1
        WHERE r.token_hash=? AND r.device_id=? AND c.expires_at<=? AND r.expires_at>? AND s.revoked=0 AND u.acStatus=1` +
        (lock ? " FOR UPDATE" : ""),[digest(token),device,now,now]);
    return row || null;
}
