import { Rows } from "../../components/loading/Shapes";
import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import { BookOpen, FileCode2, Folder, FolderOpen, ChevronRight, ArrowUp } from "lucide-react";
import axios from "axios";
import { githubDirectory, githubText } from "./github";
import { directoryEntries, encodePath, parentFolder, readmeFile, rootFolder } from "./repositoryPaths";
import SourcePicker, { ZipExample } from "./SourcePicker";
import { importFiles } from "./importFiles";
import DraftTree from "./DraftTree";
import ProjectCode from "./ProjectCode";
import RepositoryReadme from "./RepositoryReadme";

const message = e => e.response?.data?.err || e.message;
async function readFile(project, entry, signal) {
    if (entry.file) {
        const bytes = new Uint8Array(await entry.file.arrayBuffer());
        if (!bytes.includes(0)) try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) }; } catch { }
        return { text: null };
    }
    if (project.github_repo) return {
        text: entry.size <= 2 * 1024 * 1024 && entry.type === "file" ?
            await githubText(project.github_repo, entry.path, signal) : null
    };
    return (await axios.get("/myServer/projects/" + project.post_id + "/file", { params: { path: entry.path }, signal })).data;
}
function useFile(project, file, retry = 0) {
    const [result, setResult] = useState({});
    const { post_id, github_repo } = project;
    const { path, size, type, version, file: blob } = file || {};
    useEffect(() => {
        if (!path) return;
        const controller = new AbortController();
        setResult({});
        readFile({ post_id, github_repo }, { path, size, type, file: blob }, controller.signal)
            .then(data => { if (!controller.signal.aborted) setResult(data); })
            .catch(e => { if (!controller.signal.aborted) setResult({ error: message(e) }); });
        return () => controller.abort();
    }, [post_id, github_repo, path, size, type, version, blob, retry]);
    return result;
}
function FolderReadme({ project, entry, branch, navigate, fallback, fallbackPath }) {
    const loaded = useFile(project, fallback ? null : entry);
    const text = loaded.text ?? fallback;
    return text ? <RepositoryReadme {...{ project, branch, navigate, text }} path={entry?.path || fallbackPath || "README.md"} /> : null;
}
function FileViewer({ project, file, branch, onSaved, navigate, dirty }) {
    const [retry, setRetry] = useState(0);
    const loaded = useFile(project, file, retry);
    const [draft, setDraft] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
    const [raw, setRaw] = useState(false);
    useEffect(() => {
        dirty.current = draft !== null && draft !== loaded.text;
        const leave = event => { if (dirty.current) { event.preventDefault(); event.returnValue = ""; } };
        window.addEventListener("beforeunload", leave);
        return () => { dirty.current = false; window.removeEventListener("beforeunload", leave); };
    }, [draft, loaded.text, dirty]);
    const repo = project.github_repo;
    const isMarkdown = /\.md$/i.test(file.path);
    const endpoint = "/myServer/projects/" + project.post_id + "/file";
    async function save(replacement) {
        if (replacement?.size > 2 * 1024 * 1024) { setError("Each source file must fit within 2 MiB."); return; }
        setError(""); setBusy(true);
        try {
            let payload = { path: file.path, version: loaded.version, text: draft };
            if (replacement) {
                payload = new FormData();
                payload.set("path", file.path); payload.set("version", loaded.version); payload.set("source", replacement);
            }
            await axios.put(endpoint, payload);
            setDraft(null); setRetry(n => n + 1); onSaved();
        } catch (e) { setError(message(e)); } finally { setBusy(false); }
    }
    return <section className="pj-file">
        {(error || loaded.error) && <p role="alert">{error || loaded.error} <button type="button" onClick={debounceClick("project:reload:" + project.post_id + ":" + file.path, () => { setDraft(null); setError(""); setRetry(n => n + 1); })}>Reload file</button></p>}
        {loaded.text === undefined && !loaded.error && <Rows count={3} label="Loading file"/>}
        {loaded.text !== undefined && <><div className="pj-toolbar">
            {isMarkdown && <button type="button" onClick={() => setRaw(!raw)}>{raw ? "Preview Markdown" : "View source"}</button>}
            {repo && <a href={branch ? "https://github.com/" + repo + "/edit/" + encodeURIComponent(branch) + "/" + encodePath(file.path) : file.url} target="_blank" rel="noreferrer">{branch ? "Edit on GitHub" : "Open on GitHub"}</a>}
            {!repo && project.post_id && <a href={endpoint + "?" + new URLSearchParams({ path: file.path, download: "1" })}>Download file</a>}
            {project.canEdit && !repo && (draft === null ? <>
                {loaded.text !== null && <button type="button" onClick={() => setDraft(loaded.text)}>Edit file</button>}
                <label className="pj-pick">Replace file<input type="file" disabled={busy} onChange={e => { const f = e.target.files[0]; e.target.value = ""; if (f) save(f); }} /></label></> :
                <><button type="button" disabled={busy} onClick={debounceClick("project:file:" + project.post_id + ":" + file.path, () => save())}>Save changes</button><button type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button></>)}
        </div>
            {draft !== null ? <textarea className="pj-code my-scroll-visible" aria-label={"Edit " + file.path} spellCheck={false} value={draft} onChange={e => setDraft(e.target.value)} /> :
                loaded.text === null ? <p>Binary file · text preview unavailable.</p> : isMarkdown && !raw ?
                    <RepositoryReadme project={project} branch={branch} path={file.path} text={loaded.text} navigate={navigate} /> : <ProjectCode path={file.path} text={loaded.text} />}
        </>}
    </section>;
}

export default function ProjectFiles({ project, branch, onSaved, place, onNavigate, onRemove, readme, readmePath }) {
    const [draftPlace, setDraftPlace] = useState(rootFolder);
    const { kind, path } = place || draftPlace;
    const dirty = useRef(false);
    function navigate(target) {
        if (dirty.current && !window.confirm("Discard unsaved changes to this file?")) return;
        (onNavigate || setDraftPlace)(target);
    }
    function entryLink(target, children) {
        if (!project.post_id) return <button type="button" onClick={() => navigate(target)}>{children}</button>;
        const base = "/project/" + project.post_id;
        const href = target.path ? base + "/" + target.kind + "/" + encodePath(target.path) : base;
        return <a href={href} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            event.preventDefault();
            navigate(target);
        }}>{children}</a>;
    }
    const folder = kind === "blob" ? parentFolder(path) : path;
    const [uploading, setUploading] = useState(false), [uploadError, setUploadError] = useState("");
    async function addFiles(selection, root) {
        setUploading(true); setUploadError("");
        try {
            const incoming = await importFiles(selection, [], { root, folder });
            const form = new FormData();
            form.set("paths", JSON.stringify(incoming.map(f => f.path)));
            const versions = new Map(project.files.map(file => [file.path, file.version]));
            form.set("versions", JSON.stringify(incoming.map(file => versions.get(file.path) ?? null)));
            for (const item of incoming) form.append("source", item.file, item.file.name);
            await axios.post("/myServer/projects/" + project.post_id + "/files", form);
            onSaved();
        } catch (e) { setUploadError(message(e)); } finally { setUploading(false); }
    }
    const repo = project.github_repo;
    const [remote, setRemote] = useState(null), [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!repo) return;
        const controller = new AbortController();
        githubDirectory(repo, folder, controller.signal).then(rows => {
            if (!controller.signal.aborted) setRemote({ repo, folder, rows });
        }).catch(e => { if (!controller.signal.aborted) setRemote({ repo, folder, error: message(e) }); });
        return () => controller.abort();
    }, [repo, folder, retry]);
    const current = remote?.folder === folder && remote?.repo === repo ? remote : null;
    const entries = repo ? current?.rows : directoryEntries(project.files, folder);
    const selected = kind === "blob" && entries?.find(f => f.path === path);
    const folderDoc = entries?.find(e => e.name.toLowerCase() === "readme.md" && e.type === "file");
    const doc = !repo && !folder ? readmeFile(project.files) : repo && !folder && readme ? null : folderDoc;
    const parts = path ? path.split("/") : [];
    return <div className="pj-browser my-scroll-visible">
        {onRemove ? <>
            <DraftTree {...{ project, navigate, onRemove }} place={{ kind, path }} />
            {selected && <FileViewer key={path} {...{ project, branch, onSaved, navigate, dirty }} file={selected} />}
        </> : <section className="pj-tree-table"><div className="pj-tree-head"><nav className="pj-crumbs" aria-label="File path"><FolderOpen size={16} />
            {entryLink(rootFolder, repo?.split("/")[1] || project.title || "Project")}
            {parts.map((part, i) => <span key={i}><ChevronRight size={13} />{i === parts.length - 1 ? <strong>{part}</strong> :
                entryLink({ kind: "tree", path: parts.slice(0, i + 1).join("/") }, part)}</span>)}</nav>
            {project.canEdit && !repo && kind === "tree" && <details className="pj-add-source"><summary>Add files</summary><fieldset disabled={uploading}>
                <small>Files with matching paths will be replaced.</small><SourcePicker onChoose={addFiles} />{uploading && <p role="status">Adding files…</p>}
                {uploadError && <p role="alert">{uploadError}</p>}<ZipExample key={uploadError} open={Boolean(uploadError)} /></fieldset></details>}</div>
            {current?.error && <p role="alert">{current.error} <button type="button" onClick={debounceClick("project:folder:" + project.post_id + ":" + folder, () => { setRemote(null); setRetry(n => n + 1); })}>Retry</button></p>}
            {!entries && !current?.error && <Rows count={3} label="Loading files"/>}
            {entries && (kind === "blob" ? selected ? <FileViewer key={path} {...{ project, branch, onSaved, navigate, dirty }} file={selected} /> : <p>File unavailable.</p> :
                <>
                    <div className="pj-list-head"><span>Name</span><span className="pj-entry-type">Type</span><span>Size</span></div>
                    {folder && <button type="button" className="pj-parent" onClick={() => navigate({ kind: "tree", path: parentFolder(folder) })}><ArrowUp size={14} /> Parent folder</button>}
                    <ul className="pj-entries">{[...entries].sort((a, b) => Number(b.type === "dir") - Number(a.type === "dir") || a.name.localeCompare(b.name)).map(entry =>
                        <li key={entry.path}>{entryLink({ kind: entry.type === "dir" ? "tree" : "blob", path: entry.path }, <>
                            {entry.type === "dir" ? <Folder size={17} /> : /readme\.md$/i.test(entry.name) ? <BookOpen size={16} /> : <FileCode2 size={16} />}
                            {entry.name}{entry.type === "dir" && "/"}</>)}
                            <small className="pj-entry-type">{entry.type === "dir" ? "Directory" : entry.language || (entry.name.includes(".") ? entry.name.split(".").at(-1).toUpperCase() : "File")}</small>
                            {entry.type !== "dir" && <small>{Math.ceil((entry.size ?? entry.file?.size ?? 0) / 1024)} KiB</small>}
                        </li>)}</ul>
                    {!entries.length && <p className="pj-empty">No files in this folder.</p>}

                </>)}
        </section>}
        {entries && kind === "tree" && <FolderReadme key={doc?.path || folder} project={project} entry={doc} branch={branch} navigate={navigate} fallback={!folder && readme} fallbackPath={readmePath} />}
    </div>;
}
