import { visiblePublicPost } from "../postAccess.js";
import { postImages } from "../../Promulgation/mediaUrls.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { pagination } from "./getPostFeed/index.js";

export async function GetPostForExport(req, res) {
    const page = pagination(req.query, 30, 30);
    if (!page) return res.status(400).json({ err: "Invalid feed limit or cursor." });
    const { cursor, limit } = page;
    const [rows] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2000) JOIN_FIXED_ORDER() */
            p.post_id, CAST(p.post_sr AS CHAR) AS post_sr, p.user_id, p.images_url
        FROM posts p FORCE INDEX (post_sr)
        JOIN users u ON u.user_id=p.user_id
        WHERE ${visiblePublicPost()} ${cursor === null ? "" : "AND p.post_sr < CAST(? AS SIGNED)"}
        ORDER BY p.post_sr DESC LIMIT ?`, cursor === null ? [limit + 1] : [cursor, limit + 1]);
    if (res.destroyed || res.writableEnded) return;
    if (!rows.length) return res.status(404).json({ err: "No Posts" });
    const posts = rows.slice(0, limit);
    for (const post of posts) post.images_url = postImages(post.post_id, post.images_url);
    res.json({ pass: "Found", post: posts, hasMore: rows.length > limit, cursorObj: { cursorPost_sr: posts.at(-1).post_sr } });
}
