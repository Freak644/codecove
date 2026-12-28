import { blocks } from "../../Controllers/src/limits/runtime.js";
import { blockKeys, digest as identity } from "../../Controllers/src/limits/identity.js";
import { runScript } from "../../Controllers/src/limits/script.js";
import redis from "../../Controllers/src/config/redis.js";
import { unavailable } from "../../Controllers/src/limits/responses.js";
import { digest, matchedStep } from "./crypto.js";

export const windowSeconds = 300;
export function fail(status, message) {
    throw Object.assign(new Error(message), {factorStatus:status});
}
export const endpoint = action => async (req,res) => {
    try { return await action(req,res); }
    catch (error) {
        if (error.factorStatus) return res.status(error.factorStatus).json({err:error.message});
        return unavailable(res);
    }
};

// A new challenge, browser or IP must not reset the account's guessing budget.
const limit = `
    local block = redis.call('TTL',KEYS[2])
    if block == -1 then return redis.error_reply('invalid block expiry') end
    if block >= 0 then return block+1 end
    local n = redis.call('INCR',KEYS[1])
    if n == 1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end
    if n > 5 then return redis.call('TTL',KEYS[1]) + 1 end
    return 0`;

export async function attempt(userId, res) {
    if (!blocks.isReady()) throw new Error("Account restrictions unavailable");
    const account = identity("user",userId);
    const key = "enx:totp:{" + account + "}:attempts";
    const remaining = await runScript(redis,limit,[key,blockKeys(account)[0]],[String(windowSeconds)]);
    if (remaining) {
        res.set("Retry-After", String(remaining));
        fail(429, "Too many attempts. Try again in " + remaining + " seconds.");
    }
    return key;
}

export async function lockedAccount(db, id) {
    const [[user]] = await db.execute("SELECT user_id,username,email,password FROM users WHERE user_id=? AND acStatus=1 FOR UPDATE",[id]);
    if (!user) fail(401,"Sign in again.");
    const [[factor]] = await db.execute("SELECT SUBSTR(encrypted_secret,1,36) AS factor_id,encrypted_secret,last_used_step,enabled AS factorEnabled FROM user_2fa WHERE user_id=? AND enabled=1 FOR UPDATE",[id]);
    return {...user,...factor};
}

export function incorrect() {
    fail(403,"Invalid or already used code. Check the code or wait for the next one.");
}

// Call with the account and factor locked. Each accepted time step or backup code is single-use.
export async function consume(db, row, code, allowRecovery) {
    if (!row.factor_id) fail(401,"Sign in again.");
    if (allowRecovery && code.length === 24) {
        const [result] = await db.execute(
            "UPDATE user_recovery_codes SET used_at=CURRENT_TIMESTAMP WHERE user_id=? AND code_hash=? AND used_at IS NULL",
            [row.user_id,digest(code.toLowerCase())]);
        if (result.affectedRows !== 1) incorrect();
        return;
    }
    const step = matchedStep(row,code);
    if (step === null) incorrect();
    await db.execute("UPDATE user_2fa SET last_used_step=? WHERE user_id=?",[step,row.user_id]);
}
