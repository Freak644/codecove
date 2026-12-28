import { StartupError } from "../../../lib/startupError.js";

export function readMailKeys(env) {
    const other = ["SESSION_SECRET","jwt_sec","encryption_key","RATE_LIMIT_SECRET","pepper_sec",
        "redis_sec","mail_pass","otp_mail_pass"].map(name => env[name]?.toLowerCase());
    function read(name) {
        const value = env[name]?.toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(value || "") || new Set(value).size < 8 || other.includes(value)) {
            throw new StartupError(name + " must be an independent random 32-byte hex key.");
        }
        other.push(value);
        return Buffer.from(value,"hex");
    }
    return { mail:read("MAIL_ENCRYPTION_KEY"), otp:read("OTP_HMAC_KEY") };
}

let cached;
export function mailKeys() {
    return cached ??= readMailKeys(process.env);
}
