import { createHash } from "node:crypto";
import { count, observe } from "./metrics.js";

// Only static scripts declared by the service are registered here.
const hashes = new Map();
export async function runScript(redis, script, keys, args) {
    if (!hashes.has(script)) hashes.set(script, createHash("sha1").update(script).digest("hex"));
    const options = { keys, arguments: args };
    const start = performance.now();
    try {
        try {
            return await redis.evalSha(hashes.get(script), options);
        } catch (error) {
            if (!error.message?.startsWith("NOSCRIPT")) throw error;
            count("script_cache_misses");
            return await redis.eval(script, options);
        }
    } catch (error) {
        count("redis_errors");
        if (error.message?.includes("script")) count("lua_errors");
        throw error;
    } finally {
        observe("redis", start);
    }
}
