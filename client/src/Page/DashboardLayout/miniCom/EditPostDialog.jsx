import { Rows } from "../../../components/loading/Shapes";
import { mentions, mentionLimit, mentionError } from "../../../../../server/shared/mentions";
import MentionHint from "../../Promulgation/MentionHint";
import { debounceSubmit } from "../../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import { Pencil, X } from "lucide-react";
import { toast } from "react-toastify";
import axios from "axios";
import { univPostStore } from "../../../lib/basicUserinfo";

export default function EditPostDialog({ post, close, onEdit }) {
    const { post_id, post_moment } = post;
    const project = post_moment === "project";
    const article = post_moment === "article";
    const dialog = useRef(null);
    const [draft, setDraft] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const element = dialog.current;
        element.showModal();
        // Explore only has an excerpt. Always edit the full saved text.
        const controller = new AbortController();
        const url = project ? "/myServer/projects/" + post_id : "/myServer/readPost/getCrntPost?post_id=" + post_id;
        axios.get(url, { signal: controller.signal }).then(({ data }) => {
            if (controller.signal.aborted) return;
            setDraft(project ? { title: data.title, summary: data.summary } : { caption: data.pass.caption });
        }).catch(() => {
            if (!controller.signal.aborted) setError("Could not load the post. Close and try again.");
        });
        return () => {
            controller.abort();
            element.close();
        };
    }, [post_id, project]);

    const caption = draft ? (project ? draft.title + "\n" + draft.summary : draft.caption) : "";
    async function save() {
        if (!draft || busy) return;
        if (mentions(caption).length > mentionLimit) return setError(mentionError);
        setBusy(true);
        setError("");
        try {
            const { data } = await axios.patch("/myServer/writePost/editPost", { post_id, ...draft });
            const changes = { ...data, excerpt: Array.from(data.caption).slice(0, 350).join("") };
            const store = univPostStore.getState();
            if (store.postsById[post_id]) store.setUnivPost({ [post_id]: changes });
            onEdit?.(post_id, changes);
            toast.success("Changes saved.");
            close();
        } catch (cause) {
            setError(cause.response?.data?.err || "Could not save changes. Please try again.");
            setBusy(false);
        }
    }

    function field(name, label, limit, rows) {
        return <label className="post-action-details">
            <span>{label}<small>{draft[name].length} / {limit}</small></span>
            <textarea className="my-scroll-visible" name={name} rows={rows} maxLength={limit}
                value={draft[name]} required disabled={busy}
                onChange={event => setDraft({ ...draft, [name]: event.target.value })} />
        </label>;
    }

    return <dialog ref={dialog} aria-labelledby="edit-post-title" className="post-action-dialog my-scroll-visible text-skin-text"
        onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
        <form onSubmit={debounceSubmit("post:edit:" + post_id, save)} aria-busy={busy}>
            <header>
                <span className="post-action-icon"><Pencil size={21} /></span>
                <h2 id="edit-post-title">Edit {project ? "project" : article ? "article" : "moment"}</h2>
                <button className="post-action-close" type="button" aria-label="Close" disabled={busy} onClick={close}><X size={19} /></button>
            </header>
            {!draft && !error && <Rows count={3} label="Loading post"/>}
            {draft && (project ? <>
                {field("title", "Project title", 140, 2)}
                {field("summary", "Short description", 160, 3)}
            </> : field("caption", article ? "Article text" : "Caption", article ? 15000 : 500, article ? 12 : 6))}
            {draft && <MentionHint text={caption} />}
            {error && <p role="alert">{error}</p>}
            <footer>
                <button type="button" disabled={busy} onClick={close}>Cancel</button>
                <button type="submit" disabled={busy || !draft || Object.values(draft).some(value => !value.trim())}>
                    {busy ? "Saving…" : "Save changes"}
                </button>
            </footer>
        </form>
    </dialog>;
}
