import { StartupError } from "../../../lib/startupError.js";
import { blockKeys, digest } from "./identity.js";
import { count } from "./metrics.js";

const acknowledge = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

const restore = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
if tonumber(ARGV[1]) <= now or redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], 'checkauth', 'NX', 'PXAT', ARGV[1])
redis.call('DEL', KEYS[2], KEYS[3])
return 1`;

export function blockService(redis, database) {
    let ready = false;
    let generation = 0;
    let retry;
    const fingerprint = digest("control", "blocks");
    const marker = "enx:control:ready:" + fingerprint;

    async function persist(userKey, deadline) {
        const pending = blockKeys(userKey)[3];
        try {
            await database.query({
                sql: `INSERT INTO rate_limit_blocks(user_key, expires_at, key_fingerprint) VALUES (?, ?, ?) AS incoming
                      ON DUPLICATE KEY UPDATE expires_at=GREATEST(rate_limit_blocks.expires_at, incoming.expires_at)`,
                timeout: 2000,
            }, [userKey, deadline, fingerprint]);
            await redis.eval(acknowledge, { keys: [pending], arguments: [String(deadline)] });
        } catch (error) {
            count("block_persistence_failures");
            // Keep enforcing the Redis block and retry outside the request path.
            scheduleRecovery();
            throw error;
        }
    }

    // Run only on startup, reconnect or persistence failure. No request scans.
    async function recover() {
        const current = ++generation;
        ready = false;
        if (process.env.NODE_ENV === "production") {
            const memory = await redis.info("memory");
            if (!/^maxmemory_policy:noeviction\r?$/m.test(memory)) {
                throw new StartupError("Account enforcement requires Redis noeviction");
            }
        }
        const info = await redis.info("server");
        const run = info.match(/^run_id:([a-f0-9]+)/m)?.[1];
        if (!run) throw new StartupError("Cannot determine Redis instance");
        const [seconds] = await redis.sendCommand(["TIME"]);
        let last = Number(seconds) * 1000;
        let key = "";
        while (generation === current) {
            const [rows] = await database.query({
                sql: `SELECT user_key, expires_at, key_fingerprint FROM rate_limit_blocks
                      WHERE expires_at > ? OR (expires_at = ? AND user_key > ?)
                      ORDER BY expires_at, user_key LIMIT 128`, timeout: 3000,
            }, [last, last, key]);
            if (!rows.length) break;
            if (rows.some(row => row.key_fingerprint !== fingerprint)) {
                throw new StartupError("Cannot restore blocks under a different rate limit secret");
            }
            await Promise.all(rows.map(row => redis.eval(restore, {
                keys: blockKeys(row.user_key).slice(0, 3), arguments: [String(row.expires_at)],
            })));
            key = rows.at(-1).user_key;
            last = rows.at(-1).expires_at;
        }
        if (current !== generation || !redis.isReady) return;
        // A deployment must not partition the account namespace by using different secrets.
        const owner = "enx:control:key-fingerprint";
        await redis.set(owner, fingerprint, { NX: true });
        if (await redis.get(owner) !== fingerprint) throw new StartupError("RATE_LIMIT_SECRET does not match the existing Redis configuration. Restore the original key.");
        if (current !== generation || !redis.isReady) return;
        await redis.set(marker, run);
        if (current !== generation || !redis.isReady) return;
        ready = true;
        // Missing acknowledgements are safe to replay, including after a crash.
        reconcile(current).catch(() => {
            if (generation !== current || !redis.isReady) return;
            count("reconcile_errors");
            scheduleRecovery();
        });
    }

    async function reconcile(current) {
        for await (const keys of redis.scanIterator({ MATCH: "enx:abuse:*:pending", COUNT: 256 })) {
            if (generation !== current) return;
            for (const pending of keys) {
                const userKey = pending.match(/^enx:abuse:\{([a-f0-9]{64})\}:pending$/)?.[1];
                if (!userKey) continue;
                const deadline = await redis.get(pending);
                if (deadline) await persist(userKey, Number(deadline));
            }
        }
    }

    function scheduleRecovery() {
        if (retry) return;
        retry = setTimeout(() => {
            retry = null;
            if (redis.isReady) recover().catch(scheduleRecovery);
        }, 15000 + Math.random() * 5000);
        retry.unref();
    }

    async function start() {
        redis.on("reconnecting", () => { ready = false; generation++; });
        redis.on("end", () => { ready = false; generation++; });
        redis.on("ready", () => {
            recover().catch(() => {
                count("recovery_errors");
                scheduleRecovery();
            });
        });
        await recover();
    }
    return { start, persist, recover, isReady: () => ready && redis.isReady };
}
