import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Star, ArrowUpRight, Code2, Eye, GitFork, Info, Layers3, Users } from "lucide-react";
import axios from "axios";
import { ProjectRelease } from "./ReleaseFields";
import { githubContributors } from "./github";
import { formatCount } from "../../utils/formatCount";

const technologies = { react: "React", vue: "Vue", vite: "Vite", next: "Next.js", express: "Express", typescript: "TypeScript", svelte: "Svelte", axios: "Axios", tailwindcss: "Tailwind CSS", commander: "Commander", chalk: "Chalk", inquirer: "Inquirer", webpack: "webpack", astro: "Astro", nuxt: "Nuxt", electron: "Electron" };
const badges = {
    JavaScript: ["JS", "#eac63d"], TypeScript: ["TS", "#3397dc"], Python: ["Py", "#5d9ecc"],
    CSS: ["#", "#a06be1"], HTML: ["<>", "#e78952"], Markdown: ["M↓", "#8a97aa"],
    Rust: ["Rs", "#db9162"], Shell: [">_", "#7bae60"], Bash: [">_", "#7bae60"],
    "Node.js": ["N", "#78b65a"], React: ["⚛", "#6bc9e6"], Vite: ["ϟ", "#c99cfb"],
    Vue: ["V", "#69cda1"], "Next.js": ["N", "#c9cfda"], JSON: ["{}", "#d4ba71"]
};
function TechBadge({ name }) {
    const [label, color] = badges[name] || [name.slice(0, 2), "#aa83c9"];
    return <i className="pd-tech-badge" aria-hidden="true" style={{ "--lang": color }}>{label}</i>;
}
export function fileSize(bytes) {
    if (bytes == null) return "—";
    if (bytes < 1024) return bytes + " B";
    return bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KiB" : (bytes / 1048576).toFixed(1) + " MiB";
}
function useStack(project) {
    const manifest = project.files.find(f => f.path === "package.json" && f.size < 128 * 1024);
    const [packages, setPackages] = useState([]);
    useEffect(() => {
        if (!manifest) return;
        const controller = new AbortController();
        axios.get("/myServer/projects/" + project.post_id + "/file", { params: { path: "package.json" }, signal: controller.signal }).then(({ data }) => {
            const pkg = JSON.parse(data.text);
            const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(name => Object.hasOwn(technologies, name));
            if (!controller.signal.aborted) setPackages(names.map(name => technologies[name]));
        }).catch(() => { });
        return () => controller.abort();
    }, [project.post_id, manifest?.version]);
    return manifest ? ["Node.js", ...packages] : [];
}
export default function ProjectSidebar({ project, post, remote, onSaved, vote }) {
    const repo = project.github_repo, pkg = useStack(project);
    const languages = repo ? remote?.languages || {} : project.files.reduce((all, file) => {
        if (file.language) all[file.language] = (all[file.language] || 0) + file.size;
        return all;
    }, {});
    const sorted = Object.entries(languages).sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((sum, [, bytes]) => sum + bytes, 0);
    const stack = [...new Set([...pkg, ...(remote?.info.topics || []), ...sorted.map(([name]) => name).filter(name => !["Markdown", "JSON", "YAML"].includes(name))])];
    const [morePeople, setMorePeople] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
    const people = morePeople || remote?.contributors;
    const users = repo ? (people?.rows || []) : project.contributors;
    async function more() {
        setBusy(true); setError("");
        try { const next = await githubContributors(repo, people.next); setMorePeople({ rows: [...people.rows, ...next.rows], next: next.next }); }
        catch (e) { setError(e.message); } finally { setBusy(false); }
    }
    const size = repo ? (remote ? remote.info.size * 1024 : null) : project.files.reduce((sum, f) => sum + f.size, 0);
    return <aside className="pd-sidebar">
        <section className="pd-card"><h2><Info />Project Overview</h2><p>{project.summary}</p>
            <div className="pd-statline"><span title="Star"><Star />{post.totalLike == null ? "—" : formatCount(post.totalLike)}</span><span title="Forks"><GitFork />{formatCount(remote?.info.forks_count ?? project.forks ?? 0)}</span><span title="Watches"><Eye />{formatCount(post.totalViews || 0)}</span></div>
            <div className="pd-overview-buttons">{repo ? <a className="pd-primary" href={"https://github.com/" + repo} target="_blank" rel="noreferrer">View on GitHub <ArrowUpRight size={16} /></a> :
                <Link className="pd-primary" to={"/project/" + project.post_id + "?tab=files#project-files"}>Browse source <Code2 size={16} /></Link>}
                <button aria-label="Star from overview" aria-pressed={Boolean(post.isLiked)} disabled={vote.busy} onClick={vote.click}><Star size={16} />Star</button></div>
        </section>
        <section className="pd-card"><h2><Code2 />Languages <small>{fileSize(size)}</small></h2>
            {sorted.length ? <ul className="pd-languages">{sorted.map(([name, bytes]) => {
                const pct = total ? bytes * 100 / total : 0;
                return <li key={name}><TechBadge name={name} /><span>{name}</span>
                    <div role="meter" aria-label={name} aria-valuenow={Math.round(pct)} aria-valuemin="0" aria-valuemax="100"><b style={{ width: pct + "%" }} /></div><small>{pct.toFixed(1)}%</small></li>;
            })}</ul> : <p>No language data available.</p>}
        </section>
        <section className="pd-card"><h2><Layers3 />Tech Stack</h2><div className="pd-chips">{stack.map(name => <span key={name}><TechBadge name={name} />{name}</span>)}</div>
            <dl className="pd-meta"><div><dt>Licence</dt><dd>{project.licence || remote?.info.license?.name || "Unspecified"}</dd></div>
                <div><dt>Main language</dt><dd>{remote?.info.language || sorted.find(([lang]) => !["Markdown", "JSON", "YAML"].includes(lang))?.[0] || sorted[0]?.[0] || "—"}</dd></div>
                <div><dt>Updated</dt><dd>{new Date(remote?.info.pushed_at || project.updated_at).toLocaleDateString()}</dd></div></dl>
        </section>
        <ProjectRelease project={project} onSaved={onSaved} />
        <section className="pd-card"><h2><Users />Contributors ({users.length}{people?.next ? "+" : ""})</h2>
            <div className="pd-people">{users.map(person => {
                const name = person.login || person.username, photo = person.avatar_url || person.avatar;
                const face = photo ? <img src={photo} alt="" /> : name.slice(0, 2).toUpperCase();
                return repo ? <a key={name} aria-label={name} title={name} href={person.html_url} target="_blank" rel="noreferrer">{face}</a> :
                    <Link key={name} aria-label={name} title={name} to={"/Lab/" + name}>{face}</Link>;
            })}
                {people?.next && <button onClick={debounceClick("project:contributors:" + project.post_id, more)} disabled={busy} aria-label="Load more contributors">+</button>}</div>
            {error && <p role="alert">{error}</p>}
        </section>
    </aside>;
}
