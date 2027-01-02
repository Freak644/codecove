import { credentialStamp } from "../TwoFactor/crypto.js";
import { clearFactorCookies, readReturn, remember, sendReturn } from "../TwoFactor/browser.js";
import { browserDevice, knownDevice } from "./browserDevice.js";
import { engine } from "../../Controllers/src/limits/runtime.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { api, cookieOptions, newRefresh, nowSeconds, readRefresh, sessionSeconds, signAccess, validRefresh, verifyAccess } from "./accessTokens.js";
import { cacheSession, cachedSession, recentlyCached } from "./sessionStore.js";

const select = `SELECT s.user_id,s.session_id,s.revoked,s.ip,s.browser,s.os,s.device_type,
    UNIX_TIMESTAMP(s.created_at) AS created_epoch,c.device_id,c.refresh_token_hash,c.expires_at
    FROM user_sessions s LEFT JOIN session_credentials c ON c.session_id=s.session_id
    WHERE s.session_id=? FOR SHARE`;

async function scopedAccess(db,row) {
    if (process.env.SAFETY_SOCKET) {
        const [[ban]] = await db.execute("SELECT action_id FROM account_effects WHERE subject=? AND effect='ban' AND active=1 AND (ends IS NULL OR ends>UTC_TIMESTAMP(3)) LIMIT 1 FOR SHARE",[row.user_id]);
        row.limited=Boolean(ban);
    }
    return signAccess(row);
}

function setAccess(res, access) {
    res.cookie("myAuthToken", access.cookie, { ...cookieOptions, maxAge: (access.claims.exp - nowSeconds()) * 1000 });
}

export async function issueSession(req, res, userId, sessionId, proof) {
    const device = proof?.verified ? await knownDevice(req) : await browserDevice(req, res);
    if (proof?.verified && (!device || proof.device !== device)) throw new Error("Browser authorization expired");
    const refresh = await newRefresh(sessionId);
    const expires = nowSeconds() + sessionSeconds;
    const {access, grant} = await withTransaction(database, async db => {
        const [[session]] = await db.execute(`SELECT s.user_id,s.revoked,u.email,u.password,ae.age_band,t.enabled AS factorEnabled, SUBSTR(t.encrypted_secret,1,36) AS factor_id FROM user_sessions s JOIN users u ON u.user_id=s.user_id
            LEFT JOIN account_eligibility ae ON ae.user_id=s.user_id
            LEFT JOIN user_2fa t ON t.user_id=u.user_id AND t.enabled=1 WHERE s.session_id=? AND u.acStatus=1 FOR UPDATE`, [sessionId]);
        if (!session || session.user_id !== userId || Number(session.revoked)) throw new Error("Session unavailable");
        // Serialize changes to credentials and enrollment against every session issuer.
        if (proof?.stamp && credentialStamp(session) !== proof.stamp) throw new Error("Account changed");
        if (session.factorEnabled && (!proof?.verified || !proof.stamp)) throw new Error("Authenticator required");
        if (proof?.previous) {
            const current = await readReturn(db, req, true);
            if (!current || current.user_id !== userId || current.session_id !== proof.previous.session_id ||
                current.device_id !== device || current.expires_at !== proof.previous.expires_at)
                throw new Error("Browser authorization expired");
        }
        await db.execute("INSERT INTO session_credentials(session_id,device_id,refresh_token_hash,expires_at) VALUES (?,?,?,?)",
            [sessionId, device, refresh.hash, expires]);
        const [[row]] = await db.execute(select, [sessionId]);
        const access = await scopedAccess(db,row);
        const grant = session.factorEnabled ? await remember(db,userId,sessionId,device,proof.previous?.expires_at) : null;
        // Publish while the account and session locks still serialize revocation.
        await cacheSession({...row, adult: session.age_band === 'adult'}, access, req.userIp, true);
        return {access,grant};
    });
    clearFactorCookies(req,res);
    if (grant) sendReturn(res,grant);
    res.cookie("myRefreshToken", refresh.cookie, { ...cookieOptions, maxAge: sessionSeconds * 1000 });
    setAccess(res, access);
}

export async function activeSession(cookie, audience = api, ip) {
    const access = await verifyAccess(cookie, audience);
    if (!access) return null;
    if (access.legacy) return null;
    const cached = await cachedSession(access.claims.session_id);
    if (!cached || cached.user_id !== access.claims.user_id || cached.device_id !== access.claims.device_id) return null;
    return { ...access.claims, verifiedDevice: cached.verifiedDevice, adult: cached.adult };
}

// Logout may need to revoke a still-valid session after its access cookie
// expired during a restriction. Never issue or rotate tokens on this path.
export async function logoutIdentity(req) {
    const credential = await readRefresh(req.cookies?.myRefreshToken);
    if (!credential) return null;
    const { sessionId, secret } = credential;
    const cached = await cachedSession(sessionId);
    if (!cached) return null;
    const [[row]] = await database.execute(select, [sessionId]);
    if (!row || Number(row.revoked) || row.session_id !== sessionId || row.user_id !== cached.user_id ||
        row.device_id !== cached.device_id || Number(row.expires_at) <= nowSeconds() ||
        !validRefresh(secret, row.refresh_token_hash)) return null;
    return { user_id: row.user_id, session_id: sessionId };
}

export async function renewSession(req, res) {
    const credential = await readRefresh(req.cookies?.myRefreshToken);
    if (!credential) return null;
    const { sessionId, secret } = credential;
    // Discard unknown sessions before acquiring a row lock.
    const cached = await cachedSession(sessionId);
    if (!cached || req.aborted || res.destroyed || res.writableEnded) return null;
    const access = await withTransaction(database, async db => {
        // A second request using the same cookie must see the rotated hash.
        const [[row]] = await db.execute(
            `SELECT s.user_id, s.session_id, c.device_id, c.refresh_token_hash, c.expires_at
             FROM user_sessions s JOIN session_credentials c ON c.session_id=s.session_id
             JOIN users u ON u.user_id=s.user_id
             WHERE s.session_id=? AND s.revoked=0 AND u.acStatus=1 FOR UPDATE`, [sessionId]);
        if (!row || row.session_id !== sessionId || row.user_id !== cached.user_id ||
            row.device_id !== cached.device_id || Number(row.expires_at) <= nowSeconds() ||
            !validRefresh(secret, row.refresh_token_hash) || req.aborted || res.destroyed || res.writableEnded) return null;
        // Verify the one-time secret before consulting any account-specific policy.
        const decision = await engine.account(row, "refresh");
        if (decision.kind !== "allowed") return { denied: decision };
        const refresh = await newRefresh(row.session_id);
        await db.execute("UPDATE session_credentials SET refresh_token_hash=? WHERE session_id=?", [refresh.hash, row.session_id]);
        const access = await scopedAccess(db,row);
        return { ...access, row, refresh };
    });
    if (access?.denied) return access;
    if (!access || !await recentlyCached(access.claims) || res.destroyed || res.writableEnded) return null;
    res.cookie("myRefreshToken", access.refresh.cookie, { ...cookieOptions, maxAge: Math.max(0, (Number(access.row.expires_at) - nowSeconds()) * 1000) });
    setAccess(res, access);
    return access.claims;
}
