import { useEffect, useRef } from "react";
import axios from "axios";
import { univPostStore, UnivuUserInfo } from "../lib/basicUserinfo";

import { observePostWatch } from "./observePostWatch";

const pending = new Set();

async function recordWatch(postId, viewer, source, visibleMs, watchReceipt) {
    const key = viewer + ":" + postId;
    if (pending.has(key)) return;
    pending.add(key);
    try {
        for (let attempt = 0; attempt < 3; attempt++) {
            if (UnivuUserInfo.getState().userInfo?.user_id !== viewer) return;
            try {
                const { data } = await axios.post("/myServer/writePost/watch", {
                    post_id: postId, source, visible_ms: visibleMs, watchReceipt,
                }, { timeout: 10000 });
                const store = univPostStore.getState();
                const post = store.postsById[postId];
                if (post && UnivuUserInfo.getState().userInfo?.user_id === viewer) {
                    store.setUnivPost({ [postId]: {
                        hasWatched: true,
                        totalViews: Math.max(post.totalViews ?? 0, data.totalViews),
                    } });
                }
                return;
            } catch (error) {
                const status = error.response?.status;
                if (attempt === 2 || (status && status < 500 && status !== 429 && status !== 408)) return;
                const retryAfter = Number(error.response?.headers?.["retry-after"]) * 1000;
                await new Promise(resolve => setTimeout(resolve, retryAfter || 1000 * 2 ** attempt));
            }
        }
    } finally {
        pending.delete(key);
    }
}

export function usePostWatch(postId, source, dwellMs = 5000, watchReceipt) {
    const ref = useRef(null);
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const watched = univPostStore(state => Boolean(state.postsById[postId]?.hasWatched));
    useEffect(() => {
        if (!source || !viewer || !postId || watched || !ref.current || typeof IntersectionObserver === "undefined") return;
        return observePostWatch(ref.current, elapsed => { void recordWatch(postId, viewer, source, elapsed, watchReceipt); }, dwellMs);
    }, [postId, source, watched, viewer, dwellMs, watchReceipt]);
    return ref;
}
