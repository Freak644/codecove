import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { api, cookieOptions, deviceId, newRefresh, nowSeconds, sessionSeconds, signAccess, validRefresh, verifyAccess } from "./accessTokens.js";
import { cacheSession, recentlyCached } from "./sessionStore.js";

const select = `SELECT s.user_id,s.session_id,s.revoked,s.ip,s.browser,s.os,s.device_type,
    UNIX_TIMESTAMP(s.created_at) AS created_epoch,c.device_id,c.refresh_token_hash,c.expires_at
    FROM user_sessions s LEFT JOIN session_credentials c ON c.session_id=s.session_id
    WHERE s.session_id=? FOR SHARE`;

function setAccess(res, access) {
    res.cookie("myAuthToken", access.cookie, { ...cookieOptions, maxAge: (access.claims.exp - nowSeconds()) * 1000 });
}

export async function issueSession(req, res, userId, sessionId) {
    const device = deviceId(req.body?.device_id || req.session?.loginDeviceId);
    const refresh = newRefresh(sessionId);
    const expires = nowSeconds() + sessionSeconds;
    const access = await withTransaction(database, async db => {
        const [[session]] = await db.execute("SELECT user_id,revoked FROM user_sessions WHERE session_id=? FOR UPDATE", [sessionId]);
        if (!session || session.user_id !== userId || Number(session.revoked)) throw new Error("Session unavailable");
        await db.execute("INSERT INTO session_credentials(session_id,device_id,refresh_token_hash,expires_at) VALUES (?,?,?,?)",
            [sessionId, device, refresh.hash, expires]);
        const [[row]] = await db.execute(select, [sessionId]);
        const access = await signAccess(row);
        return { ...access, row };
    });
    await cacheSession(access.row, access, req.userIp);
    res.cookie("myRefreshToken", refresh.cookie, { ...cookieOptions, maxAge: sessionSeconds * 1000 });
    setAccess(res, access);
}

export async function activeSession(cookie, audience = api, ip) {
    const access = await verifyAccess(cookie, audience);
    if (!access) return null;
    if (!access.legacy && await recentlyCached(access.claims)) {
        const claims = access.claims;
        const [[row]] = await database.execute(
            `SELECT s.revoked FROM user_sessions s JOIN session_credentials c ON c.session_id=s.session_id
             WHERE s.session_id=? AND s.user_id=? AND c.device_id=? AND c.expires_at>?`,
            [claims.session_id, claims.user_id, claims.device_id, nowSeconds()]);
        return row && !Number(row.revoked) ? claims : null;
    }
    const result = await withTransaction(database, async db => {
        const [[row]] = await db.execute(select, [access.claims.session_id]);
        if (!row || Number(row.revoked) || row.user_id !== access.claims.user_id) return null;
        if (access.legacy) return row.device_id == null ? { claims: access.claims } : null;
        if (row.device_id !== access.claims.device_id || Number(row.expires_at) <= nowSeconds()) return null;
        return { row, claims: access.claims };
    });
    if (result?.row) await cacheSession(result.row, access, ip);
    return result?.claims ?? null;
}

export async function renewSession(req, res) {
    const match = /^([\w-]{21})\.([\w-]{43})$/.exec(req.cookies?.myRefreshToken || "");
    if (!match) return null;
    const access = await withTransaction(database, async db => {
        const [[row]] = await db.execute(select.replace("FOR SHARE", "FOR UPDATE"), [match[1]]);
        if (!row || Number(row.revoked) || Number(row.expires_at) <= nowSeconds() ||
            !validRefresh(match[2], row.refresh_token_hash)) return null;
        const refresh = newRefresh(row.session_id);
        await db.execute("UPDATE session_credentials SET refresh_token_hash=? WHERE session_id=?", [refresh.hash, row.session_id]);
        const access = await signAccess(row);
        return { ...access, row, refresh };
    });
    if (!access) return null;
    await cacheSession(access.row, access, req.userIp);
    res.cookie("myRefreshToken", access.refresh.cookie, { ...cookieOptions, maxAge: Math.max(0, (Number(access.row.expires_at) - nowSeconds()) * 1000) });
    setAccess(res, access);
    return access.claims;
}
