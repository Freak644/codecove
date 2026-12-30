import { readPost } from "./getPostFeed/queries.js";
export { GetPostForFeed } from "./getPostFeed/index.js";

export async function getPost(req, res) {
    const { post_id } = req.query;
    if (Object.keys(req.query).length !== 1 || typeof post_id !== "string" ||
        !/^(?:[\w-]{21}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(post_id)) {
        return res.status(400).json({ err: "Invalid post ID." });
    }
    const post = await readPost(req.authData.user_id, post_id);
    if (res.destroyed || res.writableEnded) return;
    if (!post) return res.status(400).json({ err: "Post unavailable." });
    res.json({ pass: post });
}
