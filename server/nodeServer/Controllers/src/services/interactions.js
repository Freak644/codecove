import { maxLevel } from "./audience.js";
import { visiblePost } from "../../../API/usersPOSTAPIs/postAccess.js";

// A locking read inside a mutation serializes recording against withdrawal.
export async function activityAllowed(connection, userId, lock = false) {
    const [[choice]] = await connection.execute(
        `SELECT rp.enabled FROM recommendation_preferences rp
         JOIN account_eligibility ae ON ae.user_id=rp.user_id
         WHERE rp.user_id=? AND ae.age_band='adult' AND rp.enabled=1${lock ? " FOR SHARE" : ""}`,
        [userId]);
    return Boolean(choice);
}

const counters = new Map([
    ["like", "likes_count"], ["unlike", "likes_count"],
    ["save", "save_count"], ["unsave", "save_count"],
    ["comment", "comment_count"], ["profile_open", "profile_open_count"],
]);

// Called inside the action's transaction. Tags always come from the stored post.
export async function recordInteraction(connection, type, viewer, {
    postId = null, target = null, commentId = null, visitId = null,
} = {}) {
    if (type === "watch" || !await activityAllowed(connection, viewer, true)) return;
    try {
        await connection.execute(`INSERT INTO interaction_events
            (user_id, event_type, post_id, target_user_id, comment_id, visit_id) VALUES (?, ?, ?, ?, ?, ?)`,
            [viewer, type, postId, target, commentId, visitId]);
    } catch (error) {
        if (visitId && error.code === "ER_DUP_ENTRY") return;
        throw error;
    }
    if (type === "follow") return true;

    const counter = counters.get(type);
    if (!counter || !postId) return;
    if (type === "unlike" || type === "unsave") {
        // A pre-rollout membership never contributed to the viewer's tracked total.
        await connection.execute(`UPDATE user_tag_interactions SET ${counter} = ${counter} - 1
            WHERE user_id = ? AND ${counter} > 0 AND tag_id IN (SELECT tag_id FROM post_tags WHERE post_id = ?)
            AND EXISTS (SELECT 1 FROM interaction_events WHERE user_id = ? AND post_id = ? AND event_type = ?)`,
            [viewer, postId, viewer, postId, type === "unlike" ? "like" : "save"]);
    } else {
        await connection.execute(`INSERT INTO user_tag_interactions (user_id, tag_id, ${counter})
            SELECT ?, pt.tag_id, 1 FROM post_tags pt WHERE pt.post_id = ? ORDER BY pt.tag_id
            ON DUPLICATE KEY UPDATE ${counter} = ${counter} + 1`, [viewer, postId]);
    }
}

const surfaces = new Set(["profile", "feed", "explore", "detail", "suggestions", "search"]);
export async function profileSource(connection, target, body) {
    const surface = surfaces.has(body.surface) ? body.surface : "profile";
    if (typeof body.sourcePostId === "string" && /^[\w-]{1,36}$/.test(body.sourcePostId)) {
        const [[post]] = await connection.execute(`SELECT p.post_id, p.post_moment FROM posts p
            WHERE p.post_id = ? AND (p.user_id = ? OR EXISTS (
                SELECT 1 FROM comments c WHERE c.commentID = ? AND c.post_id = p.post_id
                AND c.user_id = ? AND c.isBlocked = 0 AND c.safety_level <= ${maxLevel()})) AND ${visiblePost()}`,
            [body.sourcePostId, target, typeof body.sourceCommentId === "string" ? body.sourceCommentId.slice(0, 36) : null, target]);
        if (post) return { surface, postId: post.post_id, moment: post.post_moment };
    }
    return { surface: ["feed", "explore", "detail"].includes(surface) ? "profile" : surface,
        postId: null, moment: null };
}
