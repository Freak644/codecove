import { useEffect, useState } from "react";
import axios from "axios";
import { univPostStore } from "../../../lib/basicUserinfo";

export function useCurrentPost(postID) {
    const post = univPostStore(state => state.postsById[postID]);
    const [confirmed, confirm] = useState(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!postID) return;
        const controller = new AbortController();
        axios.get("/myServer/readPost/getCrntPost", {
            params: { post_id: postID },
            signal: controller.signal,
        }).then(({ data }) => {
            if (data.pass?.post_id !== postID) throw new Error("Post unavailable.");
            if (!controller.signal.aborted) univPostStore.getState().setUnivPost({ [postID]: data.pass });
            if (!controller.signal.aborted) confirm(postID);
        }).catch(cause => {
            if (!controller.signal.aborted) setError(cause.response?.data?.err || cause.message);
        });
        return () => controller.abort();
    }, [postID, attempt]);

    function retry() {
        confirm(null);
        setError("");
        setAttempt(previous => previous + 1);
    }
    const missing = confirmed === postID && !post;
    return { post: confirmed === postID ? post : null, error: missing ? "Post unavailable." : error, retry };
}
