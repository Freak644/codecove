import "dotenv/config";
import { createInterface } from "node:readline/promises";
import redis, { connectRedis } from "../nodeServer/Controllers/src/config/redis.js";
import { database } from "../nodeServer/Controllers/myConnectionFile.js";
import { blockKeys, digest } from "../nodeServer/Controllers/src/limits/identity.js";

// Operator-only. No public endpoint. Drain all writers and recovery jobs first.
// The expected absolute deadline prevents removing a newer restriction.
const input = createInterface({ input: process.stdin, output: process.stdout });
try {
    const id = (await input.question("Account ID > ")).trim();
    if (!/^[\w-]{1,36}$/.test(id)) throw new Error("Invalid account ID");
    const key = digest("user", id);
    const keys = blockKeys(key);
    await connectRedis();
    const [[row]] = await database.execute(
        "SELECT expires_at, key_fingerprint FROM rate_limit_blocks WHERE user_key=?", [key]);
    if (!row || row.key_fingerprint !== digest("control", "blocks")) throw new Error("No matching record");
    const expiry = String(row.expires_at);
    const current = String(await redis.sendCommand(["PEXPIRETIME", keys[0]]));
    if (await redis.exists(keys[3]) || (current !== "-2" && current !== expiry)) {
        throw new Error("Unreconciled restriction");
    }
    if (await input.question("Confirm approved removal by entering the deadline " + expiry + " > ") !== expiry) {
        throw new Error("Confirmation did not match");
    }
    await database.execute("UPDATE rate_limit_blocks SET expires_at=0 WHERE user_key=? AND expires_at=?", [key, expiry]);
    const removed = await redis.eval(`
        local expiry = redis.call('PEXPIRETIME', KEYS[1])
        if redis.call('EXISTS', KEYS[4]) == 1 then return -1 end
        if expiry ~= -2 and expiry ~= tonumber(ARGV[1]) then return -1 end
        return redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
    `, { keys, arguments: [expiry] });
    if (removed < 0) throw new Error("Restriction changed");
    console.log("Approved restriction cleared. Sessions and other policies preserved.");
} catch {
    console.error("Unblock incomplete. Keep writers drained and compare SQL and Redis deadlines.");
    process.exitCode = 1;
} finally {
    input.close();
    if (redis.isOpen) redis.destroy();
    await database.end();
}
