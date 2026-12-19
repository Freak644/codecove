import { digest } from "./identity.js";
import { verification } from "./config.js";
import redis from "../config/redis.js";
import { runScript } from "./script.js";

export function registrationKeys(sessionId, email) {
    const tag = digest("registration", sessionId + ":" + email);
    const prefix = "enx:registration:{" + tag + "}:";
    return [prefix + "code", prefix + "proof", prefix + "attempts"];
}

// Wrong answers only exhaust the code issued to this browser. Sending an OTP
// to someone else's email must never create a block for the recipient.
const verify = `
local stored = redis.call('GET', KEYS[1])
if not stored then return {'expired', 0} end
local ttl = redis.call('PTTL', KEYS[1])
if ttl <= 0 then return {'expired', 0} end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[2]) then
    return {'limited', ttl}
end
if stored ~= ARGV[1] then
    local count = redis.call('INCR', KEYS[3])
    redis.call('PEXPIRE', KEYS[3], ttl)
    if count >= tonumber(ARGV[2]) then return {'limited', ttl} end
    return {'invalid', 0}
end
redis.call('DEL', KEYS[1], KEYS[3])
redis.call('SET', KEYS[2], '1', 'EX', ARGV[3])
return {'verified', 0}`;

export async function issueCode(keys, hash) {
    await redis.multi().set(keys[0], hash, { EX: verification.seconds }).del(keys[2]).exec();
}

export function verifyCode(keys, candidate) {
    return runScript(redis, verify, keys, [candidate, String(verification.attempts), String(verification.seconds)]);
}
