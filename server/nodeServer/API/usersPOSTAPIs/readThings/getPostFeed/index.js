import { readPosts } from "./queries.js";

export function pagination(query, defaultSize, maxSize) {
    const { Limit, cursorPost_sr: cursor = null } = query;
    if (Object.keys(query).some(key => key !== "Limit" && key !== "cursorPost_sr")) return null;
    if (Limit !== undefined && !/^[1-9]\d{0,8}$/.test(Limit)) return null;
    if (cursor !== null && (!/^[1-9]\d{0,18}$/.test(cursor) || BigInt(cursor) > 9223372036854775807n)) return null;
    return { cursor, limit: Limit === undefined ? defaultSize : Math.min(Number(Limit), maxSize) };
}

export async function GetPostForFeed(req, res) {
    const page = pagination(req.query, 10, 15);
    if (!page) return res.status(400).json({ err: "Invalid feed limit or cursor." });
    const { cursor, limit } = page;
    const rows = await readPosts(req.authData.user_id, cursor, limit + 1);
    if (res.destroyed || res.writableEnded) return;
    if (!rows.length) return res.status(404).json({ err: "No posts", count: 0 });

    const posts = rows.slice(0, limit);
    res.json({
        pass: "Found",
        post: posts,
        hasMore: rows.length > limit,
        cursorObj: { cursorPost_sr: posts.at(-1).post_sr },
    });
}
