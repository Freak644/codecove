import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { visibleToViewer } from "../postAccess.js";

// Only these two application-owned table names are interpolated.
async function changeMembership(connection, table, delta, userId, postId) {
    if (!delta) return;
    const sql = delta > 0
        ? `INSERT INTO ${table} (user_id, post_id) VALUES (?, ?)`
        : `DELETE FROM ${table} WHERE user_id = ? AND post_id = ?`;
    await connection.execute(sql, [userId, postId]);
}

export function postReaction(kind) {
    return async (req, res) => {
        const { post_id: postId, active } = req.body ?? {};
        const viewer = req.authData.user_id;
        if (typeof postId !== "string" || !postId.trim() || postId.length > 36 ||
            (active !== undefined && typeof active !== "boolean")) {
            return res.status(400).json({ err: "Invalid post reaction" });
        }
        try {
            const result = await withTransaction(database, async connection => {
                const [[post]] = await connection.execute(
                    "SELECT totalLike, totalDislike, likeCount FROM posts WHERE post_id = ? FOR UPDATE", [postId]);
                if (!post) return null;
                const [[state]] = await connection.execute(
                    `SELECT EXISTS (SELECT 1 FROM likes WHERE user_id = ? AND post_id = p.post_id) AS liked,
                            EXISTS (SELECT 1 FROM dislikes WHERE user_id = ? AND post_id = p.post_id) AS disliked
                     FROM posts p WHERE p.post_id = ? AND ${visibleToViewer}`,
                    [viewer, viewer, postId, viewer, viewer]);
                if (!state) return null;
                const likeAction = kind === "like";
                // Older clients omit active and expect toggle semantics.
                const enabled = active ?? !Boolean(likeAction ? state.liked : state.disliked);
                const isLiked = likeAction ? enabled : !enabled && Boolean(state.liked);
                const isDisliked = likeAction ? !enabled && Boolean(state.disliked) : enabled;
                const likeDelta = Number(isLiked) - Number(state.liked);
                const dislikeDelta = Number(isDisliked) - Number(state.disliked);
                const totalLike = Math.max(0, Number(post.totalLike) + likeDelta);
                const totalDislike = Math.max(0, Number(post.totalDislike) + dislikeDelta);
                if (likeDelta || dislikeDelta) {
                    await changeMembership(connection, "likes", likeDelta, viewer, postId);
                    await changeMembership(connection, "dislikes", dislikeDelta, viewer, postId);
                    await connection.execute("UPDATE posts SET totalLike = ?, totalDislike = ? WHERE post_id = ?",
                        [totalLike, totalDislike, postId]);
                }
                return { isLiked, isDisliked, totalLike: post.likeCount ? totalLike : null,
                    totalDislike: post.likeCount ? totalDislike : null };
            });
            if (!result) return res.status(404).json({ err: "Post unavailable" });
            return res.json({ pass: "Ok", ...result });
        } catch (error) {
            console.error("Post reaction", error.code ?? error.name);
            return res.status(500).json({ err: "Could not update post reaction" });
        }
    };
}
