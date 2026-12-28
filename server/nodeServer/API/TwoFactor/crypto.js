import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { verifySync } from "otplib";
import { StartupError } from "../../lib/startupError.js";

export function factorKey(env = process.env) {
    const hex = env.TOTP_ENCRYPTION_KEY?.toLowerCase();
    const used = ["jwt_sec","SESSION_SECRET","encryption_key","pepper_sec","redis_sec",
        "RATE_LIMIT_SECRET","MAIL_ENCRYPTION_KEY","OTP_HMAC_KEY"];
    if (!/^[a-f0-9]{64}$/.test(hex || "") || new Set(hex).size < 8 ||
        used.some(name => env[name]?.toLowerCase() === hex)) {
        throw new StartupError("TOTP_ENCRYPTION_KEY must be an independent random 32-byte hex key.");
    }
    return Buffer.from(hex, "hex");
}

export const digest = value => createHash("sha256").update(value).digest("hex");
export const credentialStamp = user => digest(JSON.stringify([user.user_id,user.email,user.password,String(user.factor_id ?? "")]));
export const randomToken = () => randomBytes(32).toString("base64url");
export const validCode = code => typeof code === "string" && /^(?:[0-9]{6}|[a-fA-F0-9]{24})$/.test(code);

export function sealSecret(secret, userId, factorId) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", factorKey(), iv);
    cipher.setAAD(Buffer.from(JSON.stringify(["totp-v1",userId,factorId])));
    return factorId + "." + Buffer.concat([iv,cipher.update(secret,"ascii"),cipher.final(),cipher.getAuthTag()]).toString("base64");
}

export function openSecret(row) {
    const [id, payload] = String(row.encrypted_secret).split(".");
    if (id !== String(row.factor_id) || !payload) throw new Error("Invalid authenticator key");
    const data = Buffer.from(payload,"base64");
    const decipher = createDecipheriv("aes-256-gcm", factorKey(), data.subarray(0,12), {authTagLength:16});
    decipher.setAAD(Buffer.from(JSON.stringify(["totp-v1",row.user_id,id])));
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString("ascii");
}

// otplib v13 reports the actual matched time step, including clock drift.
export function matchedStep(row, code) {
    if (!/^\d{6}$/.test(code)) return null;
    const result = verifySync({secret:openSecret(row),token:code,epochTolerance:30});
    return result.valid && result.timeStep > Number(row.last_used_step ?? -1) ? result.timeStep : null;
}

export function newRecoveryCodes() {
    return Array.from({length:8}, () => randomBytes(12).toString("hex"));
}
