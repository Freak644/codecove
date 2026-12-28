import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { cookieOptions, issuer } from "./accessTokens.js";
import { Decrypt, Encrypt } from "../../utils/Encryption.js";

const devicePurpose = "echonexy:myDeviceToken:v1";

// Server-issued browser label, secondary to the authenticated account. A client
// may clear this cookie, but cannot select a label by posting a UUID.
export async function knownDevice(req) {
    const audience = "echonexy-device";
    const token = req.cookies?.myDeviceToken;
    if (typeof token === "string" && token.length < 1024) {
        try {
            const signed = await Decrypt(token, devicePurpose);
            const label = jwt.verify(signed, process.env.jwt_sec, { algorithms: ["HS256"], issuer, audience });
            if (typeof label.sub === "string" && label.sub.length === 36) return label.sub;
        } catch { /* issue a fresh label */ }
    }
    return null;
}

export async function browserDevice(req, res) {
    const existing = await knownDevice(req);
    if (existing) return existing;
    const audience = "echonexy-device";
    const id = randomUUID();
    const lifetime = 30 * 86400;
    const signed = jwt.sign({}, process.env.jwt_sec, { subject: id, issuer, audience, expiresIn: lifetime });
    res.cookie("myDeviceToken", await Encrypt(signed, devicePurpose), { ...cookieOptions, maxAge: lifetime * 1000 });
    return id;
}
