import {ReportButton} from "../../components/safety/Reports";
import { debounceSubmit } from "../../utils/debounceFun.js";
import { useState } from "react";
import { Download, Layers, Link2, Upload } from "lucide-react";
import axios from "axios";
import { releaseLinkPrompt, zipContent } from "./archiveChecks";

export async function validateRelease(file) {
    if (!file?.name) return;
    const prompt = releaseLinkPrompt(file);
    if (prompt) throw new Error(prompt);
    if (!file.size) throw new Error("Choose a non-empty release file.");
    if (zipContent(new Uint8Array(await file.arrayBuffer()))) throw new Error("Use an external download link for ZIP releases.");
}
export function ReleaseFields({ release, required = false }) {
    const [mode, setMode] = useState(release?.url ? "url" : "file");
    const [prompt, setPrompt] = useState("");
    const [url, setUrl] = useState(release?.url || "");
    const [notes, setNotes] = useState(release?.notes || "");
    const [hasFile, setHasFile] = useState(false);
    const needsVersion = required || Boolean(notes.trim() || (mode === "file" ? hasFile : url.trim()));
    function selectFile(event) {
        const message = releaseLinkPrompt(event.target.files[0]);
        setHasFile(Boolean(event.target.files[0]) && !message);
        if (!message) return;
        event.target.value = "";
        setUrl("");
        setPrompt(message);
        setMode("url");
    }
    return <div className="pj-release-fields">
        <label className="pj-release-version-field">Version<input name="releaseVersion" required={needsVersion} maxLength={80} defaultValue={release?.version} placeholder="e.g. v1.0.0" /></label>
        <div className="pj-modes pj-release-mode">{[["file", Upload, "Upload file"], ["url", Link2, "External link"]].map(([value, Icon, label]) =>
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => { if (mode !== value) { setPrompt(""); setHasFile(false); setMode(value); } }}><Icon size={15} />{label}</button>)}</div>
        {mode === "file" ? <label className="pj-release-asset">Release file<input type="file" name="release" onChange={selectFile} required={required} /><small>Up to 20 MB. Paste a link for larger files or ZIPs.</small></label> :
            <label className="pj-release-asset">HTTPS download link
                {prompt && <small role="alert">{prompt}</small>}
                <input key="url" type="url" name="releaseUrl" required={required || Boolean(prompt)} autoFocus={Boolean(prompt)}
                    maxLength={2048} pattern="https://.+" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/releases/…" /></label>}
        <label className="pj-release-notes">Release notes <small>{notes.length} / 500</small><textarea className="my-scroll-visible" rows={2} placeholder="What’s new in this release?" name="releaseNotes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} /></label>
    </div>;
}
export function ProjectRelease({ project, onSaved }) {
    const release = project.release;
    const [edit, setEdit] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
    async function save(e) {
        const body = new FormData(e.currentTarget);
        body.set("previous", release?.id || "");
        setError(""); setBusy(true);
        try {
            await validateRelease(body.get("release"));
            await axios.put("/myServer/projects/" + project.post_id + "/release", body);
            onSaved(); setEdit(false);
        } catch (e) { setError(e.response?.data?.err || e.message); } finally { setBusy(false); }
    }
    return <section className="pd-card pj-release-card"><h2><Layers size={17} />Releases</h2>
        {release ? <><ReportButton kind="release" target={project.post_id}/><strong className="pd-release-version">{release.version}<small>Latest</small></strong>{release.notes && <p>{release.notes}</p>}
            <a className="pj-download" href={release.url || "/myServer/projects/" + project.post_id + "/release"}
                target={release.url ? "_blank" : undefined} rel={release.url ? "noreferrer" : undefined}><Download size={15} />{release.name || "Download release"}</a></> : <p>No release published yet.</p>}
        {project.canEdit && (edit ? <form onSubmit={debounceSubmit("project:release:" + project.post_id, save)}><fieldset disabled={busy}><ReleaseFields release={release} required />
            {error && <p role="alert">{error}</p>}<button type="submit">{busy ? "Saving…" : "Save release"}</button>
            <button type="button" onClick={() => setEdit(false)}>Cancel</button></fieldset></form> :
            <button type="button" className="pj-release-edit" onClick={() => { setEdit(true); setError(""); }}>{release ? "Replace release" : "Add release"}</button>)}
    </section>;
}
