import { sessionFetch } from "./session.js";
import { UnivuUserInfo, univPostStore } from "./basicUserinfo.js";

const listeners = new Set();
export function onFollowChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// HTTP and the viewer's private socket may both deliver a change. Always assign
// the server's state, never invert a flag or increment a count on delivery.
export function applyFollow(state) {
    const store = univPostStore.getState();
    const updates = Object.fromEntries(Object.values(store.postsById)
        .filter(post => post.user_id === state.user_id && post.isFollowing !== state.isFollowing)
        .map(post => [post.post_id, { isFollowing: state.isFollowing }]));
    if (Object.keys(updates).length) store.setUnivPost(updates);
    for (const listener of listeners) listener(state);
}

export async function setFollowing(target, active, { sourcePostId, sourceCommentId, surface } = {}) {
    const viewer = UnivuUserInfo.getState().userInfo?.user_id;
    const response = await sessionFetch("/myServer/writeUser/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: target, active, sourcePostId, sourceCommentId, surface }),
    });
    const data = await response.json();
    if (!response.ok || data.err) throw new Error(data.err || "Could not change follow status.");
    if (viewer === UnivuUserInfo.getState().userInfo?.user_id) applyFollow(data);
}
