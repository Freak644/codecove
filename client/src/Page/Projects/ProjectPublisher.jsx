import { mentions, mentionLimit, mentionError } from "../../../../server/shared/mentions";
import MentionHint from "../Promulgation/MentionHint";
import { debounceClick, debounceSubmit } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Code2, FolderOpen, Github, ImagePlus, Layers, Send, Eye, ChevronDown, X } from "lucide-react";
import axios from "axios";
import { interactionRequestId } from "../../utils/interactionRequestId";
import { usePostStore } from "../../lib/basicUserinfo";
import { githubReadme, publicRepoUrl } from "./github";
import { importFiles } from "./importFiles";
import { parentFolder, rootFolder } from "./repositoryPaths";
import ProjectFiles from "./ProjectFiles";
import { ReleaseFields, validateRelease } from "./ReleaseFields";
import SourcePicker, { ZipExample } from "./SourcePicker";
import "./projects.css";

export default function ProjectPublisher({ previewDialog, onExit, exitLabel = "Change post type" }) {
    const navigate = useNavigate(), moderationLevel = usePostStore(s => s.postOBJ.moderationLevel);
    const [mode, setMode] = useState("files"), [files, setFiles] = useState([]), [place, setPlace] = useState(rootFolder);
    const [repoUrl, setRepoUrl] = useState(""), [repo, setRepo] = useState(""), [title, setTitle] = useState("");
    const [thumb, setThumb] = useState(null), [preview, setPreview] = useState(""), [summary, setSummary] = useState("");
    const [busy, setBusy] = useState(""), [error, setError] = useState(""), [importError, setImportError] = useState("");
    const [remoteDoc, setRemoteDoc] = useState(null);
    const attempt = useRef(null), structure = useRef(null);
    useEffect(() => {
        if (!thumb) { setPreview(""); return; }
        const url = URL.createObjectURL(thumb); setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [thumb]);
    useEffect(() => {
        if (previewDialog?.current?.open && place.kind === "blob") {
            structure.current?.querySelector(".pj-file")?.scrollIntoView({ block: "start" });
        }
    }, [place, previewDialog]);

    const folder = place.kind === "blob" ? parentFolder(place.path) : place.path;
    async function choose(selection, root) {
        setBusy("Opening files…"); setImportError("");
        try {
            const next = await importFiles(selection, files, { root, folder });
            setFiles(next);
            if (structure.current) {
                structure.current.open = true;
                structure.current.querySelectorAll(".pj-draft-tree details").forEach(node => { node.open = true; });
            }
            setError("");
            setPlace({ kind: "tree", path: folder }); attempt.current = null;
        } catch (e) { setImportError(e.message); } finally { setBusy(""); }
    }
    function removeFile(path) {
        const next = files.filter(file => file.path !== path);
        setFiles(next);
        if (place.path === path || (folder && !next.some(file => file.path.startsWith(folder + "/")))) setPlace(rootFolder);
        attempt.current = null;
    }
    function chooseThumb(file) {
        if (file && (file.size > 5_000_000 || !["image/png", "image/jpeg", "image/webp"].includes(file.type))) {
            setError("Choose a PNG, JPEG or WebP cover up to 5 MB."); return;
        }
        setError(""); setThumb(file || null); attempt.current = null;
    }
    async function previewRepo() {
        setBusy("Opening repository…"); setError("");
        try {
            const slug = new URL(await publicRepoUrl(repoUrl)).pathname.slice(1);
            setRemoteDoc(await githubReadme(slug));
            setRepo(slug);
            setPlace(rootFolder);
            showStructure();
        }
        catch (e) { setError(e.message); } finally { setBusy(""); }
    }
    async function publish(e) {
        if (busy) return;
        if (mentions(title + "\n" + summary).length > mentionLimit) return setError(mentionError);
        const form = new FormData(e.currentTarget);
        if (mode === "files" && !files.length) { setError("Choose the source files for your project."); return; }
        form.set("paths", JSON.stringify(mode === "files" ? files.map(f => f.path) : []));
        form.set("moderationLevel", moderationLevel || 0);
        if (mode === "files") for (const f of files) form.append("source", f.file, f.file.name);
        if (thumb) form.set("thumbnail", thumb);
        if (!form.get("release")?.name) form.delete("release");
        attempt.current ??= interactionRequestId(); setError(""); setBusy("Publishing…");
        try {
            await validateRelease(form.get("release"));
            if (mode === "github") form.set("repo", await publicRepoUrl(repoUrl));
            const { data } = await axios.post("/myServer/projects", form, { headers: { "Idempotency-Key": attempt.current } });
            navigate("/project/" + data.post_id, { replace: true });
        } catch (e) { setError(e.response?.data?.err || e.message); } finally { setBusy(""); }
    }
    function showStructure() {
        if (!structure.current) return;
        structure.current.open = true;
        if (previewDialog?.current) {
            previewDialog.current.showModal();
            structure.current.scrollIntoView({ block: "start" });
        }
    }

    const github = mode === "github";
    const panel = <aside className="pj-preview-panel">
        <header className="pj-preview-heading">
            <h2 id="pj-preview-title"><Eye size={21} />{previewDialog ? "Project preview" : "Preview"}</h2>
            {previewDialog && <button type="button" aria-label="Close preview" onClick={() => previewDialog.current.close()}>
                <X size={21} />
            </button>}
        </header>
        <div className="pj-preview-art">
            {preview ? <img alt="Selected project cover" src={preview} /> : <div className="pj-landscape" aria-hidden="true"><i /><b /></div>}
            <span><Code2 size={23} /></span>
        </div>
        {(title || summary) && <div className="pj-preview-copy">
            {title && <h3>{title}</h3>}
            {summary && <p>{summary}</p>}
        </div>}
        <details open ref={structure} className="pj-structure" inert={Boolean(busy)}>
            <summary><FolderOpen size={20} /> Project Structure <ChevronDown size={16} /></summary>
            {(github ? Boolean(repo) : files.length > 0) ? <ProjectFiles
                project={{ title: title || "Project", github_repo: github ? repo : null, files: github ? [] : files }}
                readme={github ? remoteDoc?.text : null} readmePath={github ? remoteDoc?.path : undefined}
                place={place} onNavigate={setPlace} onRemove={github ? undefined : removeFile} /> :
                <div className="pj-preview-empty">
                    <strong><FolderOpen size={16} />{title || "Project"}/</strong>
                    <p>{github ? "Enter a repository URL and select Preview repository to browse its files." : "Add files or a folder to preview your source and README."}</p>
                </div>}
        </details>
    </aside>;

    return <form className="pj-publisher text-skin-text my-scroll" onSubmit={debounceSubmit("project:publish", publish)} onChange={() => { attempt.current = null; }}>
        <fieldset disabled={Boolean(busy)} className="pj-create-grid">
            <section className="pj-editor-panel">
                <label>Project Title *<input required name="title" maxLength={140} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. EchoNexy CLI" /></label>
                <label>Short Description *<textarea className="my-scroll-visible" required name="summary" rows={3} maxLength={160} value={summary} onChange={e => setSummary(e.target.value)} placeholder="A brief summary of your project…" />
                    <MentionHint text={title + "\n" + summary} />
                    <small className="pj-counter">{summary.length} / 160</small></label>
                <div className="pj-field-group"><label>Project Cover <small>(Optional)</small>
                    <span className="pj-cover-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); chooseThumb(e.dataTransfer.files[0]); }}>
                        <ImagePlus size={30} /><span>{thumb ? thumb.name : <>Drag & drop an image here, or <em>click to browse</em></>}</span>
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => chooseThumb(e.target.files[0])} />
                    </span></label><small className="pj-cover-hint">Recommended 1280 × 720 (16∶9) · JPG, PNG or WebP · Max 5 MB</small>
                </div>
                <section className="pj-source"><h2><Code2 size={18} /> Project source</h2>
                    <div className="pj-modes">{[[false, "Upload files", FolderOpen], [true, "Link GitHub", Github]].map(([isRepo, label, Icon]) =>
                        <button type="button" key={label} aria-pressed={github === isRepo} onClick={() => { setMode(isRepo ? "github" : "files"); setPlace(rootFolder); setError(""); attempt.current = null; }}><Icon size={15} />{label}</button>)}</div>
                    {github ? <><label>Public repository<input type="url" required value={repoUrl} onChange={e => { setRepoUrl(e.target.value); setRepo(""); }} placeholder="https://github.com/owner/repository" /></label>
                        <button type="button" onClick={debounceClick("project:preview", previewRepo)}>Preview repository</button></> : <><SourcePicker onChoose={choose} />
                        {previewDialog && files.length > 0 && <button type="button" className="pj-view-tree" onClick={showStructure}>
                            <FolderOpen size={16} /> View project structure
                        </button>}
                        <small>Adding to /{folder} · {files.length} / 100 files · 2 MiB per file · 20 MiB including cover</small>
                        {importError && <p role="alert">{importError}</p>}<ZipExample key={importError} open={Boolean(importError)} /></>}
                    <label>Licence<input name="licence" maxLength={100} placeholder={github ? "Use repository licence" : "e.g. MIT"} /></label>
                </section>
                <details open className="pj-release-box"><summary><Layers size={18} /> Release <small>(Optional)</small><ChevronDown size={15} /></summary><ReleaseFields /></details>
                {error && <p role="alert">{error}</p>}
                <footer className="pj-create-footer"><button type="button" onClick={onExit}>{exitLabel}</button><button className="pj-primary" type="submit"><Send size={16} />{busy || "Publish Project"}</button></footer>
            </section>
            {!previewDialog && panel}
        </fieldset>
        {previewDialog && <dialog className="pj-preview-dialog my-scroll text-skin-text" ref={previewDialog}
            aria-labelledby="pj-preview-title" onClick={event => {
                if (event.target === event.currentTarget) event.currentTarget.close();
            }}>{panel}</dialog>}
    </form>;
}
