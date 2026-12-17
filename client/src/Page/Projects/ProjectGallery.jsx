import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, FileCode2, Terminal, X } from "lucide-react";
import axios from "axios";
import { Link } from "react-router-dom";
import { encodePath, readmeFile } from "./repositoryPaths";

export default function ProjectGallery({ project, post, readme }) {
    const photos = (post.images_url || []).filter(Boolean);
    const [slide, setSlide] = useState(0);
    const dialog = useRef(null);
    const base = "/project/" + project.post_id;
    const source = project.files.find(file => file.language && file.language !== "Markdown") || project.files[0];
    const [excerpt, setExcerpt] = useState(null);
    const previewPath = !photos[1] && source?.language && source.size <= 64 * 1024 ? source.path : null;
    useEffect(() => {
        if (!previewPath) return;
        const controller = new AbortController();
        axios.get("/myServer/projects/" + project.post_id + "/file", {
            params: { path: previewPath }, signal: controller.signal
        }).then(({ data }) => {
            if (!controller.signal.aborted && typeof data.text === "string") {
                const lines = data.text.split(/\r?\n/).filter(line => line.trim()).slice(0, 4);
                setExcerpt({ path: previewPath, version: source.version, text: lines.join("\n").slice(0, 400) });
            }
        }).catch(() => { });
        return () => controller.abort();
    }, [project.post_id, previewPath, source?.version]);
    const doc = readmeFile(project.files);
    const paths = project.files.slice(0, 4).map(file => file.path);
    const lines = (readme || project.summary).split(/\r?\n/).filter(Boolean).slice(0, 3);
    function open(index) {
        setSlide(index);
        dialog.current?.showModal();
    }
    useEffect(() => {
        const node = dialog.current;
        return () => node?.close?.();
    }, []);
    function photo(index, label) {
        return <button className="pd-shot" type="button" onClick={() => open(index)} aria-label={label}>
            <img src={photos[index]} alt={project.title + " preview " + (index + 1)} />
            {index === 2 && photos.length > 3 && <span>+{photos.length - 3}</span>}</button>;
    }
    return <div className="pd-gallery">
        {photos[0] ? photo(0, "Enlarge project cover") :
            <Link className="pd-feature-terminal" to={base + "?tab=files#project-files"}><div><span className="pd-dots">● ● ●</span><span>{project.github_repo || project.title}</span></div>
                <strong><Terminal size={22} />{project.title}</strong><code>{paths.join("\n") || project.summary}</code></Link>}
        {photos[1] ? photo(1, "Enlarge second preview") :
            <Link className="pd-tile pd-code-tile" to={source ? base + "/blob/" + encodePath(source.path) : base + "?tab=files#project-files"}>
                <span><FileCode2 size={13} />{source?.path || "Repository"}</span>
                <code>{excerpt?.path === previewPath && excerpt?.version === source?.version && excerpt?.text || paths.join("\n") || project.github_repo || project.title}</code></Link>}
        {photos[2] ? photo(2, "Enlarge gallery") :
            <Link className="pd-tile pd-doc-tile" to={base + "?tab=overview#project-files"}>
                <span><BookOpen size={13} />{doc?.path || "README"}</span><code>{lines.join("\n")}</code></Link>}
        <dialog ref={dialog} className="pd-lightbox my-scroll bg-skin-surface text-skin-text" onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
            <div><button type="button" aria-label="Close preview" onClick={() => dialog.current.close()}><X /></button>
                {photos.length > 1 && <><button aria-label="Previous preview" onClick={() => setSlide(n => (n + photos.length - 1) % photos.length)}><ChevronLeft /></button>
                    <button aria-label="Next preview" onClick={() => setSlide(n => (n + 1) % photos.length)}><ChevronRight /></button></>}</div>
            {photos[slide] && <img alt={project.title + " enlarged preview"} src={photos[slide]} />}
        </dialog>
    </div>;
}
