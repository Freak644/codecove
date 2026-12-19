// Fixed names only. Emit one aggregate per minute per process, including floods.
const counts = Object.create(null);
export function count(name, amount = 1) {
    counts[name] = (counts[name] ?? 0) + amount;
}
export function observe(name, start) {
    const ms = performance.now() - start;
    count(name + "_count");
    count(name + "_ms", Math.round(ms * 1000) / 1000);
    const bound = [1, 5, 10, 50, 100, 1000].find(limit => ms <= limit);
    count(name + "_bucket_" + (bound ?? "slow"));
}
export function snapshot() {
    return { ...counts };
}
export function startMetrics() {
    setInterval(() => {
        console.info(JSON.stringify({ event: "abuse_metrics", totals: counts }));
    }, 60000).unref();
}
