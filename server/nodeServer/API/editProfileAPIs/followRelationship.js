import { profileSource, recordInteraction } from "../../Controllers/src/services/interactions.js";

// All transitions, including approval and cancellation, lock both users first
// in the same order. Read the pending row under those locks before acting.
async function lockRelationship(connection, viewer, target) {
    const [users] = await connection.execute(
        `SELECT user_id, acStatus, private_ac, follower_count, following_count
         FROM users WHERE user_id IN (?, ?) ORDER BY user_id FOR UPDATE`, [viewer, target]);
    const actor = users.find(user => user.user_id === viewer);
    const profile = users.find(user => user.user_id !== viewer);
    if (!actor || !profile) return null;
    const targetId = profile.user_id;
    const [[link]] = await connection.execute(
        "SELECT follower_id FROM follows WHERE follower_id = ? AND following_id = ? FOR UPDATE", [viewer, targetId]);
    const [[pending]] = await connection.execute(
        `SELECT CAST(request_id AS CHAR) AS id, source_post_id AS postId, source_moment AS moment, source_surface AS surface
         FROM follow_requests WHERE requester_id = ? AND owner_id = ? FOR UPDATE`, [viewer, targetId]);
    return {
        actor, profile, pending,
        state: {
            viewer, targetId, following: Boolean(link), changed: false, requestChanged: false,
            requestId: pending?.id ?? null, privateAccount: Boolean(profile.private_ac),
            followerCount: Number(profile.follower_count ?? 0),
            followingCount: Number(actor.following_count ?? 0),
        },
    };
}

async function clearRequest(connection, state) {
    await connection.execute("DELETE FROM follow_requests WHERE request_id = ? AND owner_id = ?",
        [state.requestId, state.targetId]);
    state.requestId = null;
    state.requestChanged = true;
}

async function setMembership(connection, state, active, source) {
    if (state.following === active) return state;
    const { viewer, targetId } = state;
    if (active) {
        await connection.execute("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [viewer, targetId]);
        await connection.execute(`INSERT INTO follow_sources
            (follower_id, following_id, source_post_id, source_moment, source_surface) VALUES (?, ?, ?, ?, ?)`,
            [viewer, targetId, source.postId, source.moment, source.surface]);
        await recordInteraction(connection, "follow", viewer, { target: targetId, postId: source.postId });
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

export async function changeFollow(connection, viewer, target, active, context = {}) {
    const pair = await lockRelationship(connection, viewer, target);
    if (!pair?.actor.acStatus || (!pair.profile.acStatus && active)) return null;
    const { state, pending } = pair;
    if (context.requestId && context.requestId !== state.requestId) return state;
    if (!active) {
        if (pending) await clearRequest(connection, state);
        return setMembership(connection, state, false);
    }
    if (state.following || pending) return state;
    const source = await profileSource(connection, viewer, state.targetId, context);
    if (!state.privateAccount) return setMembership(connection, state, true, source);

    await connection.execute(
        `INSERT INTO follow_requests (requester_id, owner_id, source_post_id, source_moment, source_surface)
         VALUES (?, ?, ?, ?, ?)`, [viewer, state.targetId, source.postId, source.moment, source.surface]);
    const [[row]] = await connection.execute(
        "SELECT CAST(request_id AS CHAR) AS id FROM follow_requests WHERE requester_id = ? AND owner_id = ?",
        [viewer, state.targetId]);
    state.requestId = row.id;
    state.requestChanged = true;
    return state;
}

export async function decideRequest(connection, owner, id, approve) {
    // This lookup identifies the pair without inverting the user / request lock order.
    const [[request]] = await connection.execute(
        "SELECT requester_id FROM follow_requests WHERE owner_id = ? AND request_id = ?", [owner, id]);
    if (!request) return null;
    const pair = await lockRelationship(connection, request.requester_id, owner);
    if (!pair?.profile.acStatus || pair.state.requestId !== id || (approve && !pair.actor.acStatus)) return null;
    await clearRequest(connection, pair.state);
    return approve ? setMembership(connection, pair.state, true, pair.pending) : pair.state;
}
