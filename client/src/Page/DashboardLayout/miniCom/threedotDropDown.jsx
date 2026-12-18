import { debounceClick } from "../../../utils/debounceFun.js";
import { useState } from "react";
import { Download, Eye, EyeOff, MessageCircle, MessageCircleOff, X } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";
import { UnivuUserInfo } from "../../../lib/basicUserinfo";
import { PostActionButton } from "./PostActions";

export default function MiniDropDown({ postInfo, toggle, onUpdate, onFollow, following, followingBusy }) {
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const [busy, setBusy] = useState(false);
    const { post_id, images_url, username, likeCount, canComment } = postInfo;
    const owner = viewer && viewer === postInfo.user_id;
    const close = () => toggle(false);

    async function downloadAll() {
        setBusy(true);
        try {
            for (const [index, url] of images_url.entries()) {
                const response = await fetch(url);
                if (!response.ok) throw new Error("Download failed.");
                const blob = await response.blob();
                const link = document.createElement("a");
                link.href = URL.createObjectURL(blob);
                link.download = `ImageFrom-${username}.${index}.${blob.type.split("/")[1] || "jpg"}`;
                link.click();
                URL.revokeObjectURL(link.href);
            }
            close();
        } catch {
            toast.error("Could not download the attachment.");
        } finally { setBusy(false); }
    }

    async function change(setting) {
        setBusy(true);
        try {
            await axios.patch("/myServer/writePost/toggles", { setting, post_id });
            window.location.reload();
        } catch (error) {
            toast.error(error.response?.data?.err || "Could not update this post.");
            setBusy(false);
        }
    }

    return <div className="post-options my-scroll bg-skin-bg/20 backdrop-blur-lg text-skin-text" role="group" aria-label="Post actions">
        {owner && <>
            <button type="button" disabled={busy} onClick={debounceClick("post:likeCount:" + post_id, () => change("likeCount"))}>
                {likeCount ? <EyeOff /> : <Eye />}{likeCount ? "Hide star count" : "Show star count"}
            </button>
            <button type="button" disabled={busy} onClick={debounceClick("post:canComment:" + post_id, () => change("canComment"))}>
                {canComment ? <MessageCircleOff /> : <MessageCircle />}{canComment ? "Turn off comments" : "Turn on comments"}
            </button>
        </>}
        {!owner && onFollow && <button type="button" disabled={followingBusy} onClick={() => { onFollow(); close(); }}>
            {(following ? "Unfollow @" : "Follow @") + username}
        </button>}
        {images_url?.length > 0 && <button type="button" disabled={busy} onClick={debounceClick("post:download:" + post_id, downloadAll)}><Download />Download</button>}
        <PostActionButton post={postInfo} closeMenu={close} onUpdate={onUpdate} />
        <button type="button" className="post-options-cancel" onClick={close}><X />Cancel</button>
    </div>;
}
