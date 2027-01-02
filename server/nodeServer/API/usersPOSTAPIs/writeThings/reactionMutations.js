import { maxLevel } from "../../../Controllers/src/services/audience.js";
import { queueActivity } from "../../Notification/events.js";
import { trackProgress } from "../../Achievement/progress.js";
import { recordInteraction } from "../../../Controllers/src/services/interactions.js";
import { visiblePost } from "../postAccess.js";
import { savePending } from "../../../Controllers/src/services/reactionCounters.js";

// Only these two application-owned table names are interpolated.
async function changeMembership(connection, table, delta, userId, postId) {
    if (!delta) return;
    const sql = delta > 0
        ? `INSERT INTO ${table} (user_id, post_id) VALUES (?, ?)`
        : `DELETE FROM ${table} WHERE user_id = ? AND post_id = ?`;
    await connection.execute(sql, [userId, postId]);
}

export async function applyPostReaction(connection, kind, viewer, postId, active) {
    await connection.execute("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [viewer]);
    const [[post]] = await connection.execute(
        "SELECT user_id, totalLike, totalDislike, likeCount, post_moment FROM posts WHERE post_id = ? FOR SHARE", [postId]);
    if (!post) return null;
    // Serialize votes on the same project before taking a consistent read. The public
    // counter is batched, so measure actual memberships for the 50/500 milestones.
    let project;
    if (post.post_moment === "project" && kind === "like") {
        [[project]] = await connection.execute(
            "SELECT owner_id FROM projects WHERE post_id = ? FOR UPDATE", [postId]);
    }
    const [[state]] = await connection.execute(
        `SELECT EXISTS (SELECT 1 FROM likes WHERE user_id = ? AND post_id = p.post_id) AS liked,
                EXISTS (SELECT 1 FROM dislikes WHERE user_id = ? AND post_id = p.post_id) AS disliked,
                COALESCE(r.like_delta, 0) AS pendingLike, COALESCE(r.dislike_delta, 0) AS pendingDislike
         FROM posts p LEFT JOIN post_reaction_pending r ON r.target_id = p.post_id AND r.user_id = ?
         WHERE p.post_id = ? AND ${visiblePost()}`,
        [viewer, viewer, viewer, postId]);
    if (!state) return null;
    if (post.post_moment === "project" && kind === "dislike") return { unsupported: true };
    const likeAction = kind === "like";
    // Older clients omit active and expect toggle semantics.
    const enabled = active ?? !Boolean(likeAction ? state.liked : state.disliked);
    const isLiked = likeAction ? enabled : !enabled && Boolean(state.liked);
    const isDisliked = likeAction ? !enabled && Boolean(state.disliked) : enabled;
    const likeDelta = Number(isLiked) - Number(state.liked);
    const dislikeDelta = Number(isDisliked) - Number(state.disliked);
    const pendingLike = state.pendingLike + likeDelta;
    const pendingDislike = state.pendingDislike + dislikeDelta;
    const totalLike = Math.max(0, Number(post.totalLike) + pendingLike);
    const totalDislike = Math.max(0, Number(post.totalDislike) + pendingDislike);
    if (likeDelta || dislikeDelta) {
        await changeMembership(connection, "likes", likeDelta, viewer, postId);
        await changeMembership(connection, "dislikes", dislikeDelta, viewer, postId);
        await savePending(connection, "post", postId, viewer, pendingLike, pendingDislike);
        if (likeDelta > 0) await queueActivity(connection, "Like", viewer, post.user_id, postId);
        if (likeDelta) await recordInteraction(connection, likeDelta > 0 ? "like" : "unlike", viewer, { postId });
        if (project && likeDelta > 0) {
            const [[{ stars }]] = await connection.execute(
                "SELECT COUNT(*) AS stars FROM (SELECT 1 FROM likes WHERE post_id = ? LIMIT 500) votes", [postId]);
            await trackProgress(connection, project.owner_id, { stars });
        }
        if (dislikeDelta) await recordInteraction(connection, dislikeDelta > 0 ? "dislike" : "undislike", viewer, { postId });
    }
    return {
        changed: Boolean(likeDelta || dislikeDelta),
        isLiked,
        isDisliked,
        totalLike: post.likeCount ? totalLike : null,
        totalDislike: post.likeCount ? totalDislike : null,
    };
}

export async function applyCommentReaction(connection, viewer, postId, commentID, active) {
    await connection.execute("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [viewer]);
    const [[comment]] = await connection.execute(
        `SELECT totalLike FROM comments
         WHERE commentID = ? AND post_id = ? AND isBlocked = 0 AND safety_level <= ${maxLevel()} FOR SHARE`, [commentID, postId]);
    if (!comment) return null;
    const [[state]] = await connection.execute(
        `SELECT EXISTS (SELECT 1 FROM commentLikes WHERE commentID = ? AND user_id = ?) AS liked,
                COALESCE(r.like_delta, 0) AS pendingLike
         FROM posts p LEFT JOIN comment_reaction_pending r ON r.target_id = ? AND r.user_id = ?
         WHERE p.post_id = ? AND ${visiblePost()}`, [commentID, viewer, commentID, viewer, postId]);
    if (!state) return null;
    const wasLiked = Boolean(state.liked);
    const isLiked = active ?? !wasLiked;
    const pendingLike = state.pendingLike + Number(isLiked) - Number(wasLiked);
    const totalLike = Math.max(0, Number(comment.totalLike) + pendingLike);
    if (isLiked !== wasLiked) {
        if (isLiked) {
            await connection.execute("INSERT INTO commentLikes (commentID, post_id, user_id) VALUES (?, ?, ?)",
                [commentID, postId, viewer]);
        } else {
            await connection.execute("DELETE FROM commentLikes WHERE commentID = ? AND user_id = ?", [commentID, viewer]);
        }
        await savePending(connection, "comment", commentID, viewer, pendingLike, 0);
        await recordInteraction(connection, isLiked ? "comment_like" : "comment_unlike", viewer,
            { postId, commentId: commentID });
    }
    return { changed: isLiked !== wasLiked, isLiked, totalLike };
}
