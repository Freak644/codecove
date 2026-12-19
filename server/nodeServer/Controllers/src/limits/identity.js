import { createHmac } from "node:crypto";
import { configuration } from "./config.js";

export const config = configuration(process.env);

export function digest(scope, value) {
    if (typeof value !== "string" || !value) throw new Error("Missing verified identity");
    return createHmac("sha256", config.secret).update(scope + ":" + value).digest("hex");
}

export function blockKeys(userKey, policy = "checkauth") {
    const base = "enx:abuse:{" + userKey + "}:";
    return [base + "block", base + "cooldown:" + policy, base + "violations:" + policy, base + "pending"];
}

export function identities(claims, policy, endpoint) {
    const userKey = digest("user", claims.user_id);
    const prefix = "enx:rl:{" + userKey + "}:";
    const suffix = ":" + policy + (endpoint ? ":" + endpoint : "");
    const keys = blockKeys(userKey, policy);
    const buckets = [];
    for (const [scope, bucket] of Object.entries(config.authenticated[policy])) {
        if (scope === "device" && !claims.verifiedDevice) continue;
        const member = scope === "user" ? "" : ":" + digest(scope, claims[scope + "_id"]);
        keys.push(prefix + scope + member + suffix);
        buckets.push({ scope, ...bucket });
    }
    return { userKey, keys, buckets };
}
