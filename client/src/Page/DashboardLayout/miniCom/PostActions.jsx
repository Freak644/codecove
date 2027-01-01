import {report} from "../../../components/safety/api";
import { debounceSubmit } from "../../../utils/debounceFun.js";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Flag, Pencil, Trash2, X } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";
import { univPostStore, UnivuUserInfo } from "../../../lib/basicUserinfo";
import EditPostDialog from "./EditPostDialog";
import "./postActions.css";

const ActionContext = createContext(null);
// Keep the dialog outside virtualized rows and menus that close on blur.
export function PostActionProvider({ children }) {
    const [action, setAction] = useState(null);
    return <ActionContext.Provider value={setAction}>
        {children}
        {action?.editing
            ? <EditPostDialog {...action} close={() => setAction(null)} />
            : action && <PostActionDialog {...action} close={() => setAction(null)} />}
    </ActionContext.Provider>;
}

export function PostActionButton({ post, closeMenu, onUpdate, onEdit = onUpdate }) {
    const open = useContext(ActionContext);
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const cached = univPostStore(state => state.postsById[post.post_id]?.isReported);
    if (!viewer || !post.user_id || !post.post_id) return null;
    const owner = viewer === post.user_id;
    const reported = !owner && Boolean(cached ?? post.isReported);
    const Icon = owner ? Trash2 : reported ? Check : Flag;

    function show(options) {
        closeMenu?.();
        open({ post, ...options });
    }

    return <>
        {owner && <button type="button" className="post-action-trigger text-skin-text" aria-haspopup="dialog"
            onClick={() => show({ editing: true, onEdit })}>
            <Pencil size={16} aria-hidden="true" /> Edit post
        </button>}
        <button type="button" className="post-action-trigger post-action-warning" disabled={reported}
            aria-haspopup="dialog" onClick={() => {if(owner)show({onUpdate});else{closeMenu?.();report("post",post.post_id)}}}>
            <Icon size={16} aria-hidden="true" />
            {owner ? "Delete post" : reported ? "Reported" : "Report post"}
        </button>
    </>;
}

function PostActionDialog({ post, onUpdate, close }) {
    const dialog = useRef(null);
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const navigate = useNavigate();
    const { post_id, username, post_moment } = post;
    const project = post_moment === "project";
    const title = (post.title || post.caption || post.excerpt || "").trim().split("\n")[0];


    useEffect(() => {
        const element = dialog.current;
        element.showModal();
        return () => element.close();
    }, []);

    async function submit() {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            await axios.delete("/myServer/writePost/deletePost", { data: { post_id } });
        } catch (cause) {
            setError(cause.response?.data?.err || "Could not delete this post. Please try again.");
            pending.current = false;
            setBusy(false);
            return;
        }
        univPostStore.getState().removePost(post_id);
        onUpdate?.(post_id, null);
        if (!onUpdate) navigate(project ? "/Explore" : "/", { replace: true });
        toast.success("Post deleted.");
        close();
    }

    return <dialog ref={dialog} aria-labelledby="post-action-title" className={"post-action-dialog my-scroll-visible text-skin-text deleting"}
        onCancel={event => { event.preventDefault(); if (!pending.current) close(); }}
        onClick={event => { if (event.target === dialog.current && !pending.current) close(); }}>
        <form onSubmit={debounceSubmit("post:delete:" + post_id, submit)} aria-busy={busy}>
            <header>
                <span className="post-action-icon"><Trash2 size={21} /></span>
                <h2 id="post-action-title">Delete this post?</h2>
                <button className="post-action-close" type="button" aria-label="Close" disabled={busy} onClick={close}><X size={19} /></button>
            </header>
            <div className="post-action-summary">
                <strong>@{username}</strong>{title && <span>{title}</span>}
            </div>
            <p className="post-action-warning">
                {project ? "This permanently deletes the project, its uploaded files, releases and comments. Forks and external repositories will remain."
                    : "This permanently deletes the post, its attachments, comments and reactions."} This cannot be undone.
            </p>
            {error && <p role="alert">{error}</p>}
            <footer>
                <button type="button" disabled={busy} onClick={close}>Cancel</button>
                <button type="submit" disabled={busy}>
                    {busy ? "Deleting…" : "Delete post"}
                </button>
            </footer>
        </form>
    </dialog>;
}
