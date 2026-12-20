// Use a named cache isolated from ordinary public CDN lookups. Never put
// credentials, query tokens, request IDs or per-viewer headers into it.
const mediaPath = /^\/myServer\/(?:avatar\/[\w-]+|media\/posts\/[\w-]+\/[\w-]+\/[0-4]|projects\/[\w-]+\/(?:file|thumbnail|release))$/;
const storedHeaders = ["Content-Type", "Content-Disposition", "ETag"];

function cacheKey(url) {
    const key = new URL(url.pathname, url.origin);
    if (url.pathname.startsWith("/myServer/avatar/")) {
        const size = Number(url.searchParams.get("size") ?? 80);
        key.searchParams.set("size", [80, 114, 146, 178].find(pixels => pixels >= size) ?? 178);
    } else if (url.pathname.endsWith("/file")) {
        key.searchParams.set("path", url.searchParams.get("path") || "");
        if (url.searchParams.get("image") === "1") key.searchParams.set("image", "1");
        else if (url.searchParams.get("download") === "1") key.searchParams.set("download", "1");
    }
    return new Request(key);
}

function copyRepresentation(source, headers) {
    for (const name of storedHeaders) {
        const value = source.headers.get(name);
        if (value) headers.set(name, value);
    }
}

async function store(cache, key, response) {
    const headers = new Headers({ "Cache-Control": "max-age=3600" });
    copyRepresentation(response, headers);
    await cache.put(key, new Response(response.body, { headers }));
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        if (request.method !== "GET" || !mediaPath.test(url.pathname) || request.headers.has("Range")) {
            return fetch(request, { cache: "no-store", redirect: "manual" });
        }
        const key = cacheKey(url);
        let cache, saved;
        try {
            cache = await caches.open("echonexy-media-v1");
            saved = await cache.match(key);
        } catch {
            // A cache outage can increase origin traffic but cannot grant access.
            cache = null;
        }
        const headers = new Headers(request.headers);
        const tag = saved?.headers.get("ETag");
        if (tag) headers.set("If-None-Match", tag);
        const origin = await fetch(request, { headers, cache: "no-store", redirect: "manual" });
        if (origin.headers.get("X-EchoNexy-Media") !== "1" || origin.headers.has("Set-Cookie")) return origin;

        const current = origin.headers.get("ETag");
        if (origin.status === 304 && tag && current === tag) {
            if (request.headers.get("If-None-Match") === tag) return origin;
            // Reuse only the entity. Security and CORS headers belong to this request.
            const outgoing = new Headers(origin.headers);
            outgoing.delete("Content-Length");
            outgoing.delete("Content-Encoding");
            copyRepresentation(saved, outgoing);
            return new Response(saved.body, { headers: outgoing });
        }
        if (cache && origin.status === 200 && current && !origin.headers.has("Content-Range")) {
            ctx.waitUntil(store(cache, key, origin.clone()).catch(() => console.warn("media_cache_write_failed")));
        }
        return origin;
    },
};
