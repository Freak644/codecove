import redis from "../config/redis.js";

const key = "echonexy:reaction-counters:v1";
export function createReactionBuffer(client) {
    let publishing = 0;

    // Only wake-ups live in Redis. Bound memory on both sides when publishers outrun the worker.
    function notifyReaction(kind, targetId) {
        if (!client.isReady || publishing >= 128) return;
        publishing++;
        return client.multi()
            .zAdd(key, { score: Date.now(), value: kind + ":" + targetId }, { NX: true })
            .zRemRangeByRank(key, 65536, -1)
            .exec()
            .catch(error => console.warn("Reaction buffer", error.code ?? error.name))
            .finally(() => publishing--);
    }

    async function popTargets() {
        if (!client.isReady) return [];
        const entries = await client.zPopMinCount(key, 64);
        return entries.map(({ value }) => {
            const separator = value.indexOf(":");
            return [value.slice(0, separator), value.slice(separator + 1)];
        }).filter(([kind, id]) => (kind === "post" || kind === "comment") && id.length > 0 && id.length <= 36);
    }
    return { notifyReaction, popTargets };
}

export const { notifyReaction, popTargets } = createReactionBuffer(redis);
