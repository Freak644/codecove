import { completeRequest } from "../../../../Controllers/src/middleware/progressTracker.js";
import { readPosts, addTags } from "./queries.js";
import { applyLikeCache } from "./likes.js";

export async function GetPostForFeed(req, res) {
    try {
        const userId = req.authData.user_id;
        const requested = Number.parseInt(req.query.Limit, 10);
        const limit = requested > 0 ? Math.min(requested, 15) : 10;
        const rows = await readPosts(userId, req.query.cursorPost_sr || null, limit + 1);
        if (!rows.length) return res.status(404).send({ err: "No posts", count: 0 });

        const posts = rows.slice(0, limit);
        await addTags(posts);
        await applyLikeCache(posts, userId);

        return res.status(200).send({
            pass: "Found",
            post: posts,
            hasMore: rows.length > limit,
            cursorObj: { cursorPost_sr: posts.at(-1).post_sr },
        });
    } catch (error) {
        console.error("Failed to load post feed", error.message);
        return res.status(500).send({ err: "Server side error" });
    } finally {
        completeRequest(req.userIp, req.originalUrl.split("?")[0]);
    }
}
