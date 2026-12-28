import { createHmac, randomInt } from "node:crypto";
import { mailKeys } from "../config/mailKeys.js";
import { sealMail, releaseDelivery } from "../queue/secureMail.js";
import { digest } from "./identity.js";
import { verification } from "./config.js";
import redis from "../config/redis.js";
import { runScript } from "./script.js";

export function registrationKeys(sessionId, email) {
    const tag = digest("registration", sessionId + ":" + email);
    const prefix = "enx:registration:{" + tag + "}:";
    return [prefix + "code", prefix + "proof", prefix + "attempts", prefix + "delivery"];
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
    if count >= tonumber(ARGV[2]) then
        redis.call('DEL', KEYS[4])
        return {'limited', ttl}
    end
    return {'invalid', 0}
end
redis.call('DEL', KEYS[1], KEYS[3], KEYS[4])
if ARGV[4] == 'registration' then redis.call('SET', KEYS[2], '1', 'EX', ARGV[3]) end
return {'verified', 0}`;

function verifier(key, code) {
    return createHmac("sha256",mailKeys().otp).update(key).update("\0").update(String(code)).digest("hex");
}

export async function issueCode(keys, code, delivery, client=redis) {
    const [key,proof,attempts,slot] = keys;
    const expiry = { PXAT:delivery?.ticket.expires ?? Date.now()+verification.seconds*1000 };
    const tx = client.multi().set(key,verifier(key,code),expiry).del([proof,attempts]);
    if (delivery) tx.set(slot,delivery.sealed,expiry);
    else tx.del(slot);
    await tx.exec();
}

export async function issueEmailCode(keys, message, queue, client=redis) {
    const code = String(randomInt(100000,1000000));
    const delivery = sealMail({...message,infoObj:{...message.infoObj,otp:code}},keys[3]);
    await issueCode(keys, code, delivery, client);
    try {
        await queue.add("mail-job",delivery.ticket);
    } catch (error) {
        await runScript(client,releaseDelivery,[keys[3],keys[0]],[delivery.ticket.ref+"."]);
        throw error;
    }
}

export function verifyCode(keys, candidate, purpose="registration", client=redis) {
    return runScript(client, verify, keys, [verifier(keys[0],candidate),
        String(verification.attempts),String(verification.seconds),purpose]);
}
