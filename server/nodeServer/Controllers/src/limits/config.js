import { StartupError } from "../../../lib/startupError.js";
import chat from "../../../../shared/chat.json" with { type: "json" };
import shared from "../../../../shared/network.json" with { type: "json" };
// Token rates are per minute. Fractional rates keep the former long windows.
const bucket = (capacity, refillPerMinute = capacity, cost = 1) => ({ capacity, refillPerMinute, cost });
const ip = {
    ...shared,
    avatar: bucket(400, 3000),
    login: bucket(10, 10 / 15),
    oauthStart: bucket(20),
    oauthCallback: bucket(30),
    mergeToken: bucket(10),
    refresh: bucket(300, 3000),
    verifyPassword: bucket(10, 2),
    username: bucket(50, 300),
    registration: bucket(5, 5 / 60),
    email: bucket(5, 2.5),
    verifyEmail: bucket(10, 60),
    recovery: bucket(5, 5 / 15),
    publicRead: bucket(120),
    passwordChange: bucket(5, 0.5),
};

export const verification = Object.freeze({ attempts: 5, seconds: 300 });
export const destinations = { registration: bucket(1, 0.5), merge: bucket(1), oauthLink: bucket(1, 60 / 361) };

const authenticated = {
    ...chat,
    checkauth: { session: bucket(30), user: bucket(100), device: bucket(60) },
    read: { session: bucket(240), user: bucket(300) },
    media: { session: bucket(400, 1200), user: bucket(800, 2400) },
    write: { session: bucket(50), user: bucket(60) },
    upload: { session: bucket(10, 1), user: bucket(10, 1) },
    logout: { session: bucket(5), user: bucket(20) },
    socket: { session: bucket(20), user: bucket(60) },
    event: { session: bucket(60), user: bucket(120) },
    refresh: { session: bucket(10), user: bucket(60) },
};

export const escalation = Object.freeze({
    windowSeconds: 3600, cooldownSeconds: Object.freeze([60, 120, 300, 600]), blockSeconds: 3600,
});

export function configuration(env) {
    if (env.NODE_ENV === "production") {
        const keys = [env.SESSION_SECRET, env.redis_sec, env.jwt_sec, env.encryption_key, env.pepper_sec];
        if (keys.some(key => !key?.trim()) || Buffer.byteLength(env.jwt_sec.trim()) < 32 ||
            !/^[a-f0-9]{64}$/i.test(env.encryption_key) ||
            new Set(keys.map(key => key.toLowerCase())).size !== keys.length) {
            throw new StartupError("Configure independent credentials and a JWT secret of at least 32 bytes.");
        }
    }
    const secret = env.RATE_LIMIT_SECRET;
    if (!secret) {
        throw new StartupError("Missing RATE_LIMIT_SECRET in server/.env. Configure the shared 32-byte hex key.");
    }
    if (!/^[a-fA-F0-9]{64}$/.test(secret) || new Set(secret.toLowerCase()).size < 8 ||
        [env.jwt_sec, env.encryption_key, env.SESSION_SECRET, env.redis_sec, env.pepper_sec].some(
            value => value?.toLowerCase() === secret.toLowerCase())) {
        throw new StartupError("RATE_LIMIT_SECRET must be a dedicated random 32-byte hex key");
    }
    const policies = structuredClone({ ip, authenticated });
    let overrides;
    try {
        overrides = JSON.parse(env.RATE_LIMIT_OVERRIDES ?? "{}");
    } catch {
        throw new StartupError("RATE_LIMIT_OVERRIDES must be a valid JSON object.");
    }
    function apply(target, values) {
        if (!values || typeof values !== "object" || Array.isArray(values)) throw new StartupError("Invalid rate limit configuration");
        for (const [key, value] of Object.entries(values)) {
            if (!Object.hasOwn(target, key)) throw new StartupError("Unknown rate limit configuration field");
            if (typeof target[key] === "object") apply(target[key], value);
            else {
                if (!Number.isFinite(value) || value <= 0 || value > 100000) throw new StartupError("Invalid rate limit value");
                target[key] = value;
            }
        }
    }
    apply(policies, overrides);
    for (const policy of [policies.ip, ...Object.values(policies.authenticated)]) {
        for (const { capacity, refillPerMinute, cost } of Object.values(policy)) {
            if (!Number.isInteger(capacity) || !Number.isInteger(cost) || cost > capacity ||
                capacity / refillPerMinute > 60) throw new StartupError("Invalid bucket cost or refill horizon");
        }
    }
    return { ...policies, secret: Buffer.from(secret, "hex") };
}
