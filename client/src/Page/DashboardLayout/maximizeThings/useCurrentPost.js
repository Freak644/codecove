import { useEffect, useState } from "react";
import axios from "axios";
import { univPostStore } from "../../../lib/basicUserinfo";

export function useCurrentPost(postID) {
    const post = univPostStore(state => state.postsById[postID]);
    const cached = Boolean(post?.post_id);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!postID || cached) return;
        const controller = new AbortController();
        axios.get("/myServer/readPost/getCrntPost", {
            params: { post_id: postID },
            signal: controller.signal,
        }).then(({ data }) => {
            if (data.pass?.post_id !== postID) throw new Error("Post unavailable.");
            if (!controller.signal.aborted) univPostStore.getState().setUnivPost({ [postID]: data.pass });
        }).catch(cause => {
            if (!controller.signal.aborted) setError(cause.response?.data?.err || cause.message);
        });
        return () => controller.abort();
    }, [postID, cached, attempt]);

    function retry() {
        setError("");
        setAttempt(previous => previous + 1);
    }
    return { post: cached ? post : null, error, retry };
}
