import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { Encrypt, Decrypt } from "../../utils/Encryption.js";

export const issuer = "echonexy-auth";
export const api = "echonexy-api";
export const chat = "echonexy-chat";
export const accessSeconds = 15 * 60;
export const sessionSeconds = 24 * 60 * 60;
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const cookieOptions = { httpOnly: true, secure: true, sameSite: "strict", path: "/" };

export function deviceId(value) {
    return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
        ? value.toLowerCase() : randomUUID();
}

export const refreshDigest = secret => createHash("sha256").update(secret).digest("hex");
export function newRefresh(sessionId) {
    const secret = randomBytes(32).toString("base64url");
    return { cookie: sessionId + "." + secret, hash: refreshDigest(secret) };
}
export function validRefresh(secret, expected) {
    return typeof expected === "string" && /^[a-f0-9]{64}$/.test(expected) &&
        timingSafeEqual(Buffer.from(refreshDigest(secret), "hex"), Buffer.from(expected, "hex"));
}
export async function signAccess(row) {
    const now = nowSeconds(), exp = Math.min(now + accessSeconds, Number(row.expires_at));
    if (exp <= now) throw new Error("Session expired");
    const claims = { user_id: row.user_id, session_id: row.session_id, device_id: row.device_id,
        iss: issuer, aud: [api, chat], iat: now, exp };
    const signed = jwt.sign(claims, process.env.jwt_sec, { algorithm: "HS256" });
    return { claims, signed, cookie: await Encrypt(signed) };
}
export async function verifyAccess(cookie, audience) {
    if (typeof cookie !== "string" || cookie.length > 8192 || !/^[\da-f]{24}:(?:[\da-f]{2})+:[\da-f]{32}$/i.test(cookie)) return null;
    try {
        const signed = await Decrypt(cookie);
        const claims = jwt.verify(signed, process.env.jwt_sec, { algorithms: ["HS256"] });
        if (!claims || typeof claims.user_id !== "string" || typeof claims.session_id !== "string" ||
            !Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat)) return null;
        // Pre-migration cookies are accepted only against pre-migration SQL sessions.
        const legacy = claims.iss === undefined && claims.aud === undefined && claims.device_id === undefined;
        if (!legacy && (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience) ||
            typeof claims.device_id !== "string" || claims.iat > nowSeconds() + 5 || claims.exp <= claims.iat || claims.exp - claims.iat > accessSeconds)) return null;
        return { signed, claims, legacy };
    } catch {
        return null;
    }
}
