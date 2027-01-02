import { queueActivity } from "../Notification/events.js";
import { profileSource, recordInteraction } from "../../Controllers/src/services/interactions.js";

export async function changeFollow(connection, viewer, target, active, context = {}) {
    // Lock in a consistent order even when two people follow each other at once.
    const [users] = await connection.execute(
        `SELECT user_id, acStatus, follower_count, following_count
         FROM users WHERE user_id IN (?, ?) ORDER BY user_id FOR UPDATE`, [viewer, target]);
    const actor = users.find(user => user.user_id === viewer);
    const profile = users.find(user => user.user_id !== viewer);
    if (!actor?.acStatus || !profile || (active && !profile.acStatus)) return null;
    const targetId = profile.user_id;
    const [[link]] = await connection.execute(
        "SELECT follower_id FROM follows WHERE follower_id = ? AND following_id = ? FOR UPDATE", [viewer, targetId]);
    const state = {
        viewer, targetId, following: Boolean(link), changed: false,
        followerCount: Number(profile.follower_count ?? 0),
        followingCount: Number(actor.following_count ?? 0),
    };
    if (state.following === active) return state;
    if (active) {
        const source = await profileSource(connection, targetId, context);
        await connection.execute("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [viewer, targetId]);
        const permitted = await recordInteraction(connection, "follow", viewer, { target: targetId, postId: source.postId });
        if (permitted) await connection.execute(`INSERT INTO follow_sources
            (follower_id, following_id, source_post_id, source_moment, source_surface) VALUES (?, ?, ?, ?, ?)`,
            [viewer, targetId, source.postId, source.moment, source.surface]);
        await queueActivity(connection, "Follow", viewer, targetId, targetId);
    } else {
        await connection.execute("DELETE FROM follows WHERE follower_id = ? AND following_id = ?", [viewer, targetId]);
        await recordInteraction(connection, "unfollow", viewer, { target: targetId });
    }

    const delta = active ? 1 : -1;
    state.followerCount = Math.max(0, state.followerCount + delta);
    state.followingCount = Math.max(0, state.followingCount + delta);
    await connection.execute("UPDATE users SET follower_count = ? WHERE user_id = ?", [state.followerCount, targetId]);
    await connection.execute("UPDATE users SET following_count = ? WHERE user_id = ?", [state.followingCount, viewer]);
    state.changed = true;
    state.following = active;
    return state;
}
