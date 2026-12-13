import { profileSource, recordInteraction } from "../../Controllers/src/services/interactions.js";

// Both user rows are locked in the same order for reciprocal follows.
export async function changeFollow(connection, viewer, target, active, context) {
    const [users] = await connection.execute(
        "SELECT user_id FROM users WHERE user_id IN (?, ?) ORDER BY user_id FOR UPDATE", [viewer, target]);
    if (users.length !== 2) return null;
    const viewerRow = users.find(user => user.user_id === viewer);
    if (!viewerRow) return null;
    const targetId = users.find(user => user !== viewerRow).user_id;
    const [[state]] = await connection.execute(
        "SELECT EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?) AS following",
        [viewer, targetId]);
    const following = active ?? !Boolean(state.following);
    if (following === Boolean(state.following)) return { following, changed: false };
    if (following) {
        const source = await profileSource(connection, viewer, targetId, context);
        await connection.execute("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [viewer, targetId]);
        await connection.execute(`INSERT INTO follow_sources
            (follower_id, following_id, source_post_id, source_moment, source_surface) VALUES (?, ?, ?, ?, ?)`,
            [viewer, targetId, source.postId, source.moment, source.surface]);
        await recordInteraction(connection, "follow", viewer, { target: targetId, postId: source.postId });
    } else {
        await connection.execute("DELETE FROM follows WHERE follower_id = ? AND following_id = ?", [viewer, targetId]);
        await recordInteraction(connection, "unfollow", viewer, { target: targetId });
    }
    const delta = following ? 1 : -1;
    await connection.execute("UPDATE users SET follower_count = follower_count + ? WHERE user_id = ?", [delta, targetId]);
    await connection.execute("UPDATE users SET following_count = following_count + ? WHERE user_id = ?", [delta, viewer]);
    return { following, changed: true, targetId };
}
