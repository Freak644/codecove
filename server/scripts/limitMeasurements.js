import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

async function stats(redis) {
    const info = await redis.info();
    const value = name => Number(info.match(new RegExp("^" + name + ":([0-9.]+)", "m"))[1]);
    return { memory: value("used_memory"), commands: value("total_commands_processed"),
        cpu: value("used_cpu_sys") + value("used_cpu_user") };
}

export async function measureLimits(redis, label, count, concurrency, task, stagger = 0) {
    const before = await stats(redis);
    const cpu = process.cpuUsage();
    const start = performance.now();
    const durations = [];
    const results = [];
    let next = 0;
    await Promise.all(Array.from({ length: concurrency }, async () => {
        while (next < count) {
            const i = next++;
            const delay = start + i * stagger - performance.now();
            if (delay > 0) await sleep(delay);
            const t = performance.now();
            results[i] = await task(i);
            durations.push(performance.now() - t);
        }
    }));
    const elapsed = performance.now() - start;
    const used = process.cpuUsage(cpu);
    const after = await stats(redis);
    durations.sort((a, b) => a - b);
    const percentile = p => +durations[Math.ceil(count * p) - 1].toFixed(2);
    const outcomes = {};
    for (const result of results) {
        const key = result.kind ?? result.status;
        outcomes[key] = (outcomes[key] || 0) + 1;
    }
    console.log(JSON.stringify({ label, count, concurrency, outcomes, rps: Math.round(count * 1000 / elapsed),
        p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
        processCpuMs: Math.round((used.user + used.system) / 1000),
        redisCpuMs: Math.round((after.cpu - before.cpu) * 1000),
        redisMemoryBytes: after.memory, deltaBytes: after.memory - before.memory,
        redisCommandsPerCall: +((after.commands - before.commands - 1) / count).toFixed(2) }));
    assert.equal(results.length, count);
    return results;
}
