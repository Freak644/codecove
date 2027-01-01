import Badges from "../../components/safety/Badges";
import {ReportButton} from "../../components/safety/Reports";
import ReadyImage from "../../components/loading/ReadyImage";
import { Rows } from "../../components/loading/Shapes";
import { Caption } from "../DashboardLayout/showCaption";
import { avatarSrc } from "../../utils/avatar.js";
import { debounceClick } from "../../utils/debounceFun.js";
import { PostActionButton } from "../DashboardLayout/miniCom/PostActions";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Activity, BookOpen, ChevronRight, Code2, Ellipsis, Folder, MessageCircle, Plus, Terminal } from "lucide-react";
import RepositoryReadme from "./RepositoryReadme";
import { encodePath, readmeFile } from "./repositoryPaths";
import axios from "axios";
import { usePostWatch } from "../../hooks/usePostWatch";
import { useCurrentPost } from "../DashboardLayout/maximizeThings/useCurrentPost";
import CommentEl from "../DashboardLayout/maximizeThings/commentContainer";
import { ProjectActionRow, shareProject, useProjectVote } from "./ProjectActions";
import ProjectGallery from "./ProjectGallery";
import ProjectSidebar from "./ProjectSidebar";
import ProjectDownload from "./ProjectDownload";
import "./projectOverview.css";
import ProjectFiles from "./ProjectFiles";
import { editorUrl, repositoryInfo } from "./github";

const tabs = [["files", "Files", Folder], ["overview", "README", BookOpen], ["activity", "Activity", Activity]];
function ProjectActivity({ project, remote }) {
    const events = [["Project updated", remote?.info.pushed_at || project.updated_at], ["Project published", project.published_at]];
    return <section className="pd-activity"><h2>Project activity</h2><ul>{events.filter(([, date]) => date).map(([label, date]) =>
        <li key={label}><Activity size={16} /><span>{label}</span><time dateTime={date}>{new Date(date).toLocaleString()}</time></li>)}</ul></section>;
}
function ProjectDetail({ id, trackWatches }) {
    const { post, error: postError, retry: retryPost } = useCurrentPost(id);
    const menu = useRef(null);
    const [project, setProject] = useState(null);
    const [remote, setRemote] = useState(null);
    const [error, setError] = useState("");
    const [remoteError, setRemoteError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const [remoteAttempt, setRemoteAttempt] = useState(0);
    const [search] = useSearchParams();
    const { hash } = useLocation();
    const navigate = useNavigate();
    const rest = useParams()["*"] || "";
    const [kind, ...parts] = rest.split("/");
    const place = { kind: kind === "blob" ? "blob" : "tree", path: parts.join("/") };
    const tab = rest ? "files" : search.get("tab") || "files";
    const go = ({ kind, path }) => navigate("/project/" + id + (path ? "/" + kind + "/" + encodePath(path) : ""));
    const readme = project?.readme || remote?.readme;
    const repo = project?.github_repo;
    const watchRef = usePostWatch(project && post && trackWatches ? id : null, "detail", 10000, project?.watchReceipt);
    useEffect(() => {
        const controller = new AbortController();
        setError("");
        axios.get("/myServer/projects/" + id, { signal: controller.signal }).then(({ data }) => {
            if (!controller.signal.aborted) setProject(previous => ({ ...data, watchReceipt: previous?.watchReceipt || data.watchReceipt }));
        }).catch(cause => { if (!controller.signal.aborted) setError(cause.response?.data?.err || cause.message); });
        return () => controller.abort();
    }, [id, attempt]);
    useEffect(() => {
        if (!repo) return;
        const controller = new AbortController();
        setRemoteError("");
        repositoryInfo(repo, controller.signal)
            .then(data => { if (!controller.signal.aborted) setRemote(data); })
            .catch(cause => { if (!controller.signal.aborted) setRemoteError(cause.message); });
        return () => controller.abort();
    }, [repo, remoteAttempt]);

    const refresh = () => setAttempt(n => n + 1);
    const vote = useProjectVote(id, post?.isLiked);
    const detail = project && post ? { ...post, ...project, totalLike: post.totalLike, totalViews: post.totalViews, totalComment: post.totalComment } : null;
    const labels = (post?.tags || []).map(tag => ({ name: tag.tag_name, tag: true }));
    if (!labels.length && project) {
        const names = remote?.info.topics?.length ? remote.info.topics : project.files.map(file => file.language).filter(Boolean);
        for (const name of [...new Set(names)].slice(0, 4)) labels.push({ name });
    }
    const ready = Boolean(detail);
    const base = "/project/" + id;
    const showTab = name => navigate(base + (name === "files" ? "" : "?tab=" + name));
    useEffect(() => {
        if (!ready || (!rest && hash !== "#project-files")) return;
        document.getElementById("project-files")?.scrollIntoView?.({ block: "start" });
    }, [ready, tab, search, rest, hash]);
    return <main ref={watchRef} className="pj-page pd-page my-scroll text-skin-text">
        <div className="pd-wrap"><nav className="pj-breadcrumb" aria-label="Breadcrumb"><Terminal size={16} /><Link to="/Explore">Explore</Link><ChevronRight size={13} />
            <Link to="/Explore?type=project">Projects</Link><ChevronRight size={13} /><span>{project?.title || "Project"}</span>
            <Link className="pd-create" to="/projects/new"><Plus size={15} />Create project</Link></nav>
            {(error || postError) && <p role="alert">{error || postError} <button onClick={debounceClick("project:retry:" + id, () => { refresh(); retryPost(); })}>Retry</button></p>}
            {(!project || !post) && !error && !postError && <Rows count={3} label="Loading project"/>}
            {detail && <div className="pd-layout"><article className="pd-main">
                <header className="pd-post"><div className="pd-byline">
                    <ReportButton kind="project" target={id}/><Link className="pd-author" to={"/Lab/" + project.username} state={{ sourcePostId: id, surface: "detail" }}>
                        <span className="pd-avatar">{post.avatar ? <ReadyImage src={avatarSrc(post.avatar)} alt="" /> : project.username.slice(0, 2)}</span>
                        <span><strong>{post.ownerName || project.username}<Badges username={project.username} verified={project.verified}/></strong>
                            <small>@{project.username}{project.published_at && <> · <time dateTime={project.published_at}>{new Date(project.published_at).toLocaleDateString()}</time></>}</small></span>
                    </Link><span className="pd-type"><Code2 size={14} />Project</span>
                    <details ref={menu} className="pd-menu"><summary aria-label="Project options"><Ellipsis size={18} /></summary>
                        <div><button onClick={() => shareProject(id)}>Share project</button>{repo && <a href={editorUrl(repo)} target="_blank" rel="noreferrer">Open GitHub editor</a>}
                            <Link to="/projects/new">Create project</Link>
                            <PostActionButton post={detail} onEdit={refresh} closeMenu={() => { menu.current.open = false; }} />
                        </div></details></div>
                    <h1>{project.title}</h1><Caption markdown={project.summary} className="pd-summary" collapsedLines={null} />
                    {labels.length > 0 && <div className="pd-tags">{labels.map(({ name, tag }) => tag ?
                        <Link key={name} to={"/Explore?tag=" + encodeURIComponent(name)}>#{name}</Link> : <span key={name}>#{name}</span>)}</div>}
                    {project.forked_from && <Link className="pd-fork-origin" to={"/project/" + project.forked_from}>View original project</Link>}
                    <ProjectGallery project={project} post={post} readme={readme} />
                    <ProjectActionRow post={detail} vote={vote} detail />
                </header>
                {remoteError && <p role="alert">{remoteError} <button onClick={debounceClick("project:github:" + id, () => setRemoteAttempt(n => n + 1))}>Retry GitHub</button></p>}
                <section className="pd-repository" id="project-files"><nav className="pd-tabs" aria-label="Project sections">
                    {tabs.map(([name, label, Icon]) => <button key={name} aria-pressed={tab === name} onClick={() => showTab(name)}><Icon size={15} />{label}</button>)}
                    {tab === "comments" && <button aria-pressed="true"><MessageCircle size={15} />Comments</button>}
                    <ProjectDownload project={project} />
                </nav>
                    {tab === "files" ? <ProjectFiles project={project} branch={remote?.info.default_branch} onSaved={refresh} place={place} onNavigate={go} readme={readme} readmePath={remote?.readmePath} /> :
                        tab === "activity" ? <ProjectActivity project={project} remote={remote} /> :
                            tab === "comments" ? <div className="pj-comments"><CommentEl pID={id} /></div> :
                                readme ? <RepositoryReadme project={project} branch={remote?.info.default_branch} navigate={go}
                                    path={readmeFile(project.files)?.path || remote?.readmePath || "README.md"} text={readme} /> : <p className="pj-empty">No README available.</p>}
                </section></article><ProjectSidebar project={project} post={detail} remote={remote} onSaved={refresh} vote={vote} /></div>}
        </div></main>;
}
export default function ProjectPage({ trackWatches = true }) {
    const { id } = useParams();
    return <ProjectDetail key={id} id={id} trackWatches={trackWatches} />;
}
