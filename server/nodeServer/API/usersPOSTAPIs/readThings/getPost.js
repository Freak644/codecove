import { readPost } from "./getPostFeed/queries.js";
import { isPostId } from "../postAccess.js";
export { GetPostForFeed } from "./getPostFeed/index.js";

export async function getPost(req, res) {
    const { post_id } = req.query;
    if (Object.keys(req.query).length !== 1 || !isPostId(post_id)) {
        return res.status(400).json({ err: "Invalid post ID." });
    }
    const post = await readPost(req.authData.user_id, post_id);
    if (res.destroyed || res.writableEnded) return;
    if (!post) return res.status(400).json({ err: "Post unavailable." });
    res.json({ pass: post });
}
