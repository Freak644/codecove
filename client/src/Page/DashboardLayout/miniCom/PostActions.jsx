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
const reasons = [
    ["spam", "Spam or scam"],
    ["harassment", "Harassment or bullying"],
    ["hate", "Hate speech"],
    ["violence", "Violence or threats"],
    ["sexual_content", "Sexual content"],
    ["privacy", "Sharing private information"],
    ["other", "Something else"],
];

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
            aria-haspopup="dialog" onClick={() => show({ deleting: owner, onUpdate })}>
            <Icon size={16} aria-hidden="true" />
            {owner ? "Delete post" : reported ? "Reported" : "Report post"}
        </button>
    </>;
}

function PostActionDialog({ post, deleting, onUpdate, close }) {
    const dialog = useRef(null);
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [reason, setReason] = useState("");
    const [details, setDetails] = useState("");
    const [error, setError] = useState("");
    const navigate = useNavigate();
    const { post_id, username, post_moment } = post;
    const project = post_moment === "project";
    const title = (post.title || post.caption || post.excerpt || "").trim().split("\n")[0];
    const Icon = deleting ? Trash2 : Flag;

    useEffect(() => {
        const element = dialog.current;
        element.showModal();
        return () => element.close();
    }, []);

    async function submit() {
        if (pending.current || (!deleting && !reason)) return;
        pending.current = true;
        setBusy(true);
        setError("");
        let duplicate = false;
        try {
            if (deleting) await axios.delete("/myServer/writePost/deletePost", { data: { post_id } });
            else await axios.post("/myServer/writePost/reportPost", { post_id, reason, details: details.trim() });
        } catch (cause) {
            duplicate = !deleting && cause.response?.status === 409 && cause.response.data?.isReported;
            if (!duplicate) {
                setError(cause.response?.data?.err || "Could not save your request. Please try again.");
                pending.current = false;
                setBusy(false);
                return;
            }
        }

        const store = univPostStore.getState();
        if (deleting) {
            store.removePost(post_id);
            onUpdate?.(post_id, null);
            if (!onUpdate) navigate(project ? "/Explore" : "/", { replace: true });
            toast.success("Post deleted.");
        } else {
            const change = { isReported: true };
            if (store.postsById[post_id]) store.setUnivPost({ [post_id]: change });
            onUpdate?.(post_id, change);
            if (duplicate) toast.info("You already reported this post.");
            else toast.success("Report submitted. Thank you.");
        }
        close();
    }

    return <dialog ref={dialog} aria-labelledby="post-action-title" className={"post-action-dialog my-scroll-visible text-skin-text" + (deleting ? " deleting" : "")}
        onCancel={event => { event.preventDefault(); if (!pending.current) close(); }}
        onClick={event => { if (event.target === dialog.current && !pending.current) close(); }}>
        <form onSubmit={debounceSubmit((deleting ? "post:delete:" : "post:report:") + post_id, submit)} aria-busy={busy}>
            <header>
                <span className="post-action-icon"><Icon size={21} /></span>
                <h2 id="post-action-title">{deleting ? "Delete this post?" : "Report post"}</h2>
                <button className="post-action-close" type="button" aria-label="Close" disabled={busy} onClick={close}><X size={19} /></button>
            </header>
            <div className="post-action-summary">
                <strong>@{username}</strong>{title && <span>{title}</span>}
            </div>
            {deleting ? <p className="post-action-warning">
                {project ? "This permanently deletes the project, its uploaded files, releases and comments. Forks and external repositories will remain."
                    : "This permanently deletes the post, its attachments, comments and reactions."} This cannot be undone.
            </p> : <>
                <fieldset disabled={busy}>
                    <legend>Why are you reporting this post?</legend>
                    {reasons.map(([value, label]) => <label key={value}>
                        <input type="radio" name="reason" value={value} required checked={reason === value}
                            onChange={() => setReason(value)} />{label}
                    </label>)}
                </fieldset>
                <label className="post-action-details">
                    <span>Details <small>(optional)</small><small>{details.length} / 500</small></span>
                    <textarea className="my-scroll-visible" value={details} rows={3} maxLength={500} disabled={busy}
                        placeholder="Add context to help us review this post…" onChange={event => setDetails(event.target.value)} />
                </label>
            </>}
            {error && <p role="alert">{error}</p>}
            <footer>
                <button type="button" disabled={busy} onClick={close}>Cancel</button>
                <button type="submit" disabled={busy || (!deleting && !reason)}>
                    {deleting ? busy ? "Deleting…" : "Delete post" : busy ? "Submitting…" : "Submit report"}
                </button>
            </footer>
        </form>
    </dialog>;
}
