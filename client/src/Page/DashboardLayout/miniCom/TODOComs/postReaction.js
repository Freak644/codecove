import { runAction } from "../../../../utils/debounceFun.js";
import axios from "axios";
import { toast } from "react-toastify";
import { univPostStore } from "../../../../lib/basicUserinfo";
import { starAudio } from "../../../../utils/sound";

const pending = new Set();

export function reactToPost(postID, action, onlyLike = false) {
    return runAction("post:" + action + ":" + postID, () => sendReaction(postID, action, onlyLike));
}

async function sendReaction(postID, action, onlyLike) {
    const { postsById, setUnivPost } = univPostStore.getState();
    const post = postsById[postID];
    if (!post || pending.has(postID) || (onlyLike && post.isLiked)) return;
    const wasLiked = Boolean(post.isLiked);
    const wasDisliked = Boolean(post.isDisliked);
    const isLiked = action === "like" && !wasLiked;
    const isDisliked = action === "dislike" && !wasDisliked;
    const previous = {
        isLiked: post.isLiked, isDisliked: post.isDisliked,
        totalLike: post.totalLike, totalDislike: post.totalDislike,
    };
    pending.add(postID);
    setUnivPost({ [postID]: {
        isLiked, isDisliked,
        totalLike: Math.max(0, Number(post.totalLike || 0) + Number(isLiked) - Number(wasLiked)),
        totalDislike: Math.max(0, Number(post.totalDislike || 0) + Number(isDisliked) - Number(wasDisliked)),
    } });
    try {
        if (action === "like") {
            starAudio.currentTime = 0;
            starAudio.play().catch(() => {});
        }
        const { data } = await axios.post(action === "like" ? "/myServer/writePost/addStar" : "/myServer/writePost/addDislike", {
            post_id: postID, active: action === "like" ? isLiked : isDisliked,
        });
        if (univPostStore.getState().postsById[postID] && typeof data.isDisliked === "boolean") {
            setUnivPost({ [postID]: {
                isLiked: data.isLiked, isDisliked: data.isDisliked,
                totalLike: data.totalLike, totalDislike: data.totalDislike,
            } });
        }
    } catch (error) {
        if (univPostStore.getState().postsById[postID]) setUnivPost({ [postID]: previous });
        toast.error(error.response?.data?.err || error.message);
    } finally {
        pending.delete(postID);
    }
}
