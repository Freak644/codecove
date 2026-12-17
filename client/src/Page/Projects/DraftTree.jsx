import { ChevronRight, FileCode2, Folder, FolderOpen, X } from "lucide-react";
import { directoryEntries, parentFolder, rootFolder } from "./repositoryPaths";

export default function DraftTree({ project, place, navigate, onRemove }) {
    const active = place.kind === "blob" ? parentFolder(place.path) : place.path;
    function branches(folder) {
        const entries = directoryEntries(project.files, folder).sort((a, b) =>
            Number(b.type === "dir") - Number(a.type === "dir") || a.name.localeCompare(b.name));
        return <ul className={folder ? undefined : "my-scroll-visible"}>{entries.map(entry => <li key={entry.path}>
            {entry.type === "dir" ? <details open>
                <summary><ChevronRight size={14} /><Folder size={17} />{entry.name}/</summary>
                {branches(entry.path)}
            </details> : <div>
                <button type="button" title={entry.path} aria-pressed={place.path === entry.path}
                    onClick={() => navigate({ kind: "blob", path: entry.path })}><FileCode2 size={16} />{entry.name}</button>
                <button type="button" aria-label={"Remove " + entry.path} onClick={() => onRemove(entry.path)}><X size={15} /></button>
            </div>}
        </li>)}</ul>;
    }
    const folders = new Set();
    for (const file of project.files) {
        for (let dir = parentFolder(file.path); dir; dir = parentFolder(dir)) folders.add(dir);
    }
    return <section className="pj-draft-tree" aria-label="Selected project files">
        <button type="button" className="pj-draft-root" onClick={() => navigate(rootFolder)}>
            <FolderOpen size={18} />{project.title}/ <small>{project.files.length} {project.files.length === 1 ? "file" : "files"}</small>
        </button>
        {branches("")}
        <label>Add files to
            <select value={active} onChange={e => navigate({ kind: "tree", path: e.target.value })}>
                <option value="">/</option>
                {[...folders].sort().map(path => <option key={path} value={path}>/{path}/</option>)}
            </select>
        </label>
    </section>;
}
