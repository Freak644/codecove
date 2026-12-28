import { debounceClick } from "../../utils/debounceFun.js";
import { useRef, useState } from "react";
import { Star, Bookmark, Eye, GitFork, MessageCircle, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { univPostStore } from "../../lib/basicUserinfo";
import { formatCount } from "../../utils/formatCount";
import "./projects.css";

export function useProjectVote(id, liked, onUpdate) {
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    async function click() {
        if (!id || inFlight.current) return;
        inFlight.current = true; setBusy(true);
        try {
            const { data } = await axios.post("/myServer/writePost/addStar", { post_id: id, active: !liked });
            const changes = { isLiked: data.isLiked, totalLike: data.totalLike };
            const store = univPostStore.getState();
            if (store.postsById[id]) store.setUnivPost({ [id]: changes });
            onUpdate?.(id, changes);
        } catch (e) { toast.error(e.response?.data?.err || e.message); }
        finally { inFlight.current = false; setBusy(false); }
    }
    return { click: debounceClick("post:like:" + id, click), busy };
}
export async function shareProject(id) {
    const url = new URL("/project/" + id, window.location.origin).href;
    try {
        if (navigator.share) await navigator.share({ url });
        else { await navigator.clipboard.writeText(url); toast.success("Project link copied."); }
    } catch (e) { if (e.name !== "AbortError") toast.error("Could not share the project link."); }
}
export function ProjectActionRow({ post, vote, detail = false }) {
    const [busy, setBusy] = useState(false);
    const navigate = useNavigate(), url = "/project/" + post.post_id;
    async function action(kind) {
        if (busy) return;
        setBusy(true);
        try {
            if (kind === "save") {
                const { data } = await axios.post("/myServer/writePost/savePost", { pst_id: post.post_id, active: !post.isSaved });
                univPostStore.getState().setUnivPost({ [post.post_id]: { isSaved: data.isSaved } });
            } else {
                const { data } = await axios.post("/myServer/projects/" + post.post_id + "/fork"); navigate("/project/" + data.post_id);
            }
        } catch (e) { toast.error(e.response?.data?.err || e.message); } finally { setBusy(false); }
    }
    return <div className="pj-actions" aria-label="Project actions">
        <button aria-label="Star project" aria-pressed={Boolean(post.isLiked)} disabled={vote.busy} onClick={vote.click}><Star /> {post.totalLike == null ? "Star" : formatCount(post.totalLike)}</button>
        <Link aria-label="Project comments" to={url + "?tab=comments#project-files"}><MessageCircle />{formatCount(post.totalComment ?? 0)}</Link>
        {post.github_repo ? <a href={"https://github.com/" + post.github_repo + "/fork"} target="_blank" rel="noreferrer" aria-label="Fork on GitHub"><GitFork /> Fork</a> : !detail ? <Link to={url}>Open project</Link> :
            <button aria-label="Fork project" disabled={busy} onClick={debounceClick("project:fork:" + post.post_id, () => action("fork"))}><GitFork />{formatCount(post.forks ?? post.forkCount ?? 0)}</button>}
        <Link aria-label="Project watches" to={url}><Eye />{formatCount(post.totalViews ?? 0)}</Link>
        {detail && <span className="pd-action-end">{Boolean(post.canSave) && post.canSave !== "0" && <button aria-label="Save project" aria-pressed={Boolean(post.isSaved)} disabled={busy} onClick={debounceClick("post:save:" + post.post_id, () => action("save"))}><Bookmark /></button>}
            <button aria-label="Share project" onClick={() => shareProject(post.post_id)}><Upload /></button></span>}
    </div>;
}
export default function ProjectActions({ post, onUpdate, detail = false }) {
    const cached = univPostStore(s => s.postsById[post.post_id]);
    const state = { ...post, ...cached };
    const vote = useProjectVote(post.post_id, state.isLiked, onUpdate);
    return <ProjectActionRow post={state} vote={vote} detail={detail} />;
}
