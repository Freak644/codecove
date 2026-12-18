import { debounceClick } from "../../../../utils/debounceFun.js";
import { BookmarkHeartIcon, BookmarkIcon } from "../../../../utils/SVG/SVG";
import axios from "axios";
import { univPostStore } from "../../../../lib/basicUserinfo";
import { toast } from "react-toastify";

const saving = new Set();

export default function SvCom({ Data }) {
    const { canSave, post_id, isSaved } = Data;
    async function toggleSave() {
        if (!canSave || canSave === "0" || saving.has(post_id)) return;
        saving.add(post_id);
        try {
            const { data } = await axios.post("/myServer/writePost/savePost", { pst_id: post_id, active: !isSaved });
            const { postsById, setUnivPost } = univPostStore.getState();
            const post = postsById[post_id];
            if (post) setUnivPost({ [post_id]: {
                isSaved: data.isSaved,
                totalSave: Math.max(0, Number(post.totalSave || 0) + Number(data.isSaved) - Number(Boolean(post.isSaved))),
            } });
        } catch (error) {
            toast.error(error.response?.data?.err || error.message);
        } finally {
            saving.delete(post_id);
        }
    }
    return (
        <div onClick={debounceClick("post:save:" + post_id, toggleSave)} className="underTaker cursor-pointer">
            {isSaved ? <BookmarkHeartIcon className="svgicon" /> : <BookmarkIcon className="svgicon" />}
        </div>
    );
}
