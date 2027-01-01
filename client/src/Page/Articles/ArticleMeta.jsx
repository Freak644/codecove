import Badges from "../../components/safety/Badges";
import ReadyImage from "../../components/loading/ReadyImage";
import { Link, useLocation } from "react-router-dom";
import { useState } from "react";
import { Bookmark, Heart, MessageCircle } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";
import { avatarSrc } from "../../utils/avatar";
import { univPostStore } from "../../lib/basicUserinfo";

export function Author({post, subtitle}) {
    const name = post.ownerName || post.name || post.username;
    const src = avatarSrc(post.avatar);
    const [failed, setFailed] = useState(null);
    return <Link className="ar-author" to={"/Lab/" + post.username}>
        {src && failed !== src ? <ReadyImage src={src} alt="" onError={() => setFailed(src)}/>
            : <span className="ar-initial">{name.slice(0, 1)}</span>}
        <span><strong>{name}<Badges username={post.username} verified={post.verified}/></strong>
            <small>{subtitle || (post.created_at && new Date(post.created_at).toLocaleDateString(undefined,
                {year:"numeric", month:"short", day:"numeric"}))}</small></span>
    </Link>;
}

export function Actions({post, onChange, comments, bookmarkOnly = false}) {
    const location = useLocation();
    const [busy, setBusy] = useState(false);
    const id = post.post_id;
    async function toggle(like) {
        if (busy) return;
        setBusy(true);
        try {
            const {data} = await axios.post("/myServer/writePost/" + (like ? "addStar" : "savePost"),
                like ? {post_id:id, active:!post.isLiked} : {pst_id:id, active:!post.isSaved});
            const change = like ? {isLiked:data.isLiked, isDisliked:data.isDisliked, totalLike:data.totalLike,
                totalDislike:data.totalDislike} : {isSaved:data.isSaved};
            const store = univPostStore.getState();
            if (store.postsById[id]) store.setUnivPost({[id]:change});
            onChange?.(post, change);
        } catch (e) {
            toast.error(e.response?.data?.err || "Could not update this article.");
        } finally {
            setBusy(false);
        }
    }
    const bookmark = !!Number(post.canSave) && <button aria-label="Save article" title="Save article"
        aria-pressed={!!post.isSaved} disabled={busy} onClick={() => toggle(false)}><Bookmark/></button>;
    if (bookmarkOnly) return bookmark;
    return <div className="ar-actions">
        <button aria-label="Like article" aria-pressed={!!post.isLiked} disabled={busy} onClick={() => toggle(true)}>
            <Heart/>{post.totalLike}
        </button>
        {comments ? <button aria-label="Comments" onClick={comments}><MessageCircle/>{post.totalComment || 0}</button> :
            <Link aria-label="Comments" state={{background:location}} to={"/Articles/"+id+"#comments"}>
                <MessageCircle/>{post.totalComment || 0}
            </Link>}
        {!comments && bookmark}
    </div>;
}
