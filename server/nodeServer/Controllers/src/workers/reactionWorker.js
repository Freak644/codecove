import pLimit from "p-limit";
import { database } from "../../myConnectionFile.js";
import { batchSize, flushTarget, oldestTargets } from "../services/reactionCounters.js";
import { notifyReaction, popTargets } from "../services/reactionBuffer.js";

const limit = pLimit(4);
function flush(kind, id) {
    return limit(async () => {
        const count = await flushTarget(database, kind, id);
        if (count === batchSize) notifyReaction(kind, id);
        return count === batchSize;
    });
}

// Wait for the entire group even if one target fails. Recovery will retry failed targets.
async function finishBatch(jobs) {
    const results = await Promise.allSettled(jobs);
    const failure = results.find(result => result.status === "rejected");
    if (failure) throw failure.reason;
    return results.some(result => result.value);
}

async function drainBuffer() {
    const entries = await popTargets();
    const full = await finishBatch(entries.map(([kind, id]) => flush(kind, id)));
    return entries.length === 64 || full;
}

async function recover() {
    return finishBatch(["post", "comment"].map(async kind => {
        const { ids, full } = await oldestTargets(database, kind);
        await finishBatch(Array.from(ids, id => flush(kind, id)));
        return full;
    }));
}

function schedule(work, interval) {
    async function run() {
        let delay = interval;
        try {
            if (await work()) delay = 50;
        } catch (error) {
            console.error("Reaction counter worker", error.code ?? error.message);
        }
        setTimeout(run, delay).unref();
    }
    void run();
}

export async function startReactionWorker() {
    // Fail startup with the rollout command if an existing database needs the new tables.
    try {
        await database.query("SELECT 1 FROM post_reaction_pending, comment_reaction_pending LIMIT 0");
    } catch (error) {
        if (error.code === "ER_NO_SUCH_TABLE") {
            throw new Error("Run npm --prefix server run migrate:update before starting the API", { cause: error });
        }
        throw error;
    }
    schedule(drainBuffer, 1000);
    schedule(recover, 5000);
}
