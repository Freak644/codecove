import { runScript } from "./script.js";
import { readFileSync } from "node:fs";
import { escalation, destinations } from "./config.js";
import { config, digest, identities } from "./identity.js";
import { count } from "./metrics.js";

const script = readFileSync(new URL("../../../../shared/decision.lua", import.meta.url), "utf8");

const rules = JSON.stringify(escalation);

export function createEngine(redis, blocks) {
    async function decide(mode, keys, buckets, userKey) {
        count("evaluations");
        if (!redis.isReady || (userKey && mode !== "security" && !blocks.isReady())) {
            count("unavailable");
            throw new Error("Enforcement unavailable");
        }
        const result = await runScript(redis, script, keys, [mode, JSON.stringify(buckets), rules]);
        const [kind, ms, scope, incidents, deadline] = result;
        count(kind);
        if (scope) count("throttled_" + scope);
        if (incidents) count("violations");
        if (kind === "created") {
            await blocks.persist(userKey, deadline);
            const remaining = await redis.pTTL(keys[0]);
            if (remaining < 0) throw new Error("Block state unavailable");
            return { kind, ms: remaining, scope, incidents };
        }
        return { kind, ms, scope, incidents };
    }

    function network(ip, policy) {
        const key = "enx:rl:ip:" + digest("ip", ip) + ":" + policy;
        const scope = policy === "anonymous" ? "anonymous" : "ip";
        return decide("ip", [key], [{ scope, ...config.ip[policy] }]);
    }

    function account(claims, policy, endpoint = "") {
        const { keys, buckets, userKey } = identities(claims, policy, endpoint);
        const mode = policy === "logout" ? "security" : policy;
        return decide(mode, keys, buckets, userKey);
    }
    function destination(policy, target) {
        const key = "enx:rl:destination:" + digest(policy, target.toLowerCase()) + ":" + policy;
        return decide("ip", [key], [{ scope: "destination", ...destinations[policy] }]);
    }
    return { network, account, destination };
}
