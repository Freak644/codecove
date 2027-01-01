export const formats = ["Online", "In person", "Hybrid"];
export const coverLimit = 5 * 1024 * 1024;
export const eventId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export function eventLink(raw, kind) {
    if (!raw || raw.length > 2048 || !/^https:\/\//i.test(raw) || /[\s\\\p{Cc}]/u.test(raw)) return null;
    let url;
    try {
        url = new URL(raw);
    } catch {
        return null;
    }
    const { hostname, pathname, protocol, username, password, port } = url;
    if (
        protocol !== "https:" ||
        username ||
        password ||
        port ||
        url.href.length > 2048 ||
        !/^[a-z\d.-]+\.(?:[a-z]{2,}|xn--[a-z\d-]+)$/i.test(hostname) ||
        hostname
            .split(".")
            .some((label) => !label || label.length > 63 || label.startsWith("-") || label.endsWith("-")) ||
        hostname.endsWith(".localhost")
    )
        return null;
    if (kind === "hackathon") return url;
    if (kind !== "meetup") return null;
    if (
        [...url.searchParams.keys()].some((k) =>
            /^(url|continue|redirect|next|dest|qurl|link|ofl|ifl|afl)$/i.test(k),
        )
    )
        return null;
    if (hostname === "maps.app.goo.gl" && /^\/[\w-]+\/?$/.test(pathname)) return url;
    if (hostname === "goo.gl" && /^\/maps\/[\w-]+\/?$/.test(pathname)) return url;
    if (!["google.com", "www.google.com", "maps.google.com"].includes(hostname)) return null;
    if (hostname === "maps.google.com" && pathname === "/" && url.searchParams.has("q")) return url;
    return /^\/maps(?:\/?$|\/(?:place|search|dir|preview)(?:\/|$)|\/@)/.test(pathname) ? url : null;
}

// Wall times are authored in the host's chosen zone, independent of the browser and DB zones.
export function wallTime(ms, zone) {
    if (ms == null) return "";
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(ms);
    const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}

export function instant(local, zone) {
    if (!local) return null;
    if (!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(local)) throw Error("Invalid date or time.");
    const target = Date.parse(local + "Z");
    if (!Number.isFinite(target)) throw Error("Invalid date or time.");
    // Check both offsets around a clock change. Never silently shift a nonexistent or repeated hour.
    const candidates = new Set();
    for (const offset of [-86400000, 86400000]) {
        const sample = target + offset;
        const ms = target + sample - Date.parse(wallTime(sample, zone) + "Z");
        if (wallTime(ms, zone) === local) candidates.add(ms);
    }
    if (candidates.size !== 1) throw Error("Choose a valid, unambiguous time outside the clock change.");
    return [...candidates][0];
}
