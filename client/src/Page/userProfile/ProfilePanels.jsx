import ReadyImage from "../../components/loading/ReadyImage";
import { Rows } from "../../components/loading/Shapes";
import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, ArrowUpRight, CodeXml, FileText, Image, Monitor, Pin, Star, X } from "lucide-react";
import { useCollection } from "../Achievements/useCollection";
import { designs } from "../Achievements/catalog";
import { formatCount } from "../../utils/formatCount";
import { languagesByShare, rankedBadges, request, save } from "./profileData";
import ContributionCalendar from "./ContributionCalendar";

const colors = { JavaScript:"#ffe55d", TypeScript:"#649bff", Python:"#5da8ff", Rust:"#ff8178",
    CSS:"#ba82ff", HTML:"#ff9265", Go:"#56d9e9", Other:"#919bae" };
function color(name) {
    return colors[name] || "hsl(" + (name.charCodeAt(0)*29 + name.length*17)%360 + " 74% 69%)";
}

function Languages({ languages }) {
    const shares = languagesByShare(languages);
    return <section className="lab-card lab-languages">
        <h2>Top languages</h2>
        {shares.length ? <>
            <div className="lab-bar" aria-hidden="true">{shares.map(row =>
                <i key={row.name} style={{ backgroundColor:color(row.name), flex: row.bytes }}/>)}</div>
            {shares.map(row => <div className="lab-language" key={row.name}>
                <i style={{ backgroundColor:color(row.name) }}/>{row.name}
                <span>{row.percent || "<1"}%</span>
            </div>)}
        </> : <p className="lab-empty">No project source files to analyze yet.</p>}
    </section>;
}

function Achievements({ username, own }) {
    const { data, error, retry } = useCollection(username);
    const earned = rankedBadges(data?.badges || []);
    const to = own ? "/Achievements" : "/Achievements/" + encodeURIComponent(username);
    return <section className="lab-card lab-awards">
        <h2><Link to={to}>Achievements <ArrowRight size={16}/></Link></h2>
        {error ? <button onClick={debounceClick("achievements:retry:" + username, retry)}>Retry loading achievements</button> :
            !data ? <Rows label="Loading achievements" count={1}/> : earned.length ?
                <Link to={to} className="lab-badges">{earned.slice(0,3).map(badge =>
                    <span key={badge.code} title={badge.description}>
                        <ReadyImage src={badge.badge_url} alt=""/>{designs[badge.code].name}
                    </span>)}</Link> :
                <p className="lab-empty">No achievements earned yet.</p>}
    </section>;
}

function Projects({ overview, own, open }) {
    return <section className="lab-card lab-projects">
        <header><h2>{overview.pinned ? "Pinned projects" : "Latest projects"}</h2>
            {own && <button onClick={open} className="lab-link"><Pin size={15}/> Manage pins</button>}
        </header>
        {overview.projects.length ? <div className="lab-project-grid">
            {overview.projects.map(project => <Link to={"/project/" + project.id} key={project.id}>
                <h3><Monitor size={19}/><span>{project.title}</span><ArrowUpRight size={17}/></h3>
                <p>{project.summary}</p>
                <div>{project.language && <><i style={{ backgroundColor:color(project.language) }}/>{project.language}{project.stars != null && <b/>}</>}
                    {project.stars != null && <><Star size={16}/> {formatCount(project.stars)}</>}</div>
            </Link>)}
        </div> : <p className="lab-empty">{own ? <Link className="lab-link" to="/projects/new"><CodeXml size={18}/> Publish your first project</Link> : "No projects yet."}</p>}
    </section>;
}

function PostCard({ post, article, close }) {
    const location = useLocation();
    const [failed, setFailed] = useState(null);
    const Icon = article ? FileText : Image;
    const title = post.title || (article ? "Article" : "Moment");
    return <Link className={article ? "lab-article" : "lab-moment"} to={(article ? "/Articles/" : "/post/") + post.id}
        onClick={event => { if (!event.ctrlKey && !event.metaKey) close?.(); }} state={{ background:location }} aria-label={title} title={title}>
        <span className="lab-cover">{post.cover && failed !== post.cover ?
            <ReadyImage src={post.cover} alt="" loading="lazy" onError={() => setFailed(post.cover)}/> : <Icon size={28}/>}</span>
        {article && (
            <span>
                <strong className="lab-post-title">{title}</strong>
                <small><FileText size={15}/> {post.minutes} min read</small>
            </span>
        )}
        {!article && (!post.cover || failed === post.cover) && <span className="lab-post-title">{title}</span>}
    </Link>;
}

function PostSection({ title, items, open, article = false }) {
    return <section className="lab-card lab-section">
        <header><h2>{title}</h2>{items.length > 0 &&
            <button className="lab-link" onClick={open} aria-label={"View all " + title.toLowerCase()}>View all <ArrowRight size={16}/></button>}</header>
        {items.length ? <div className={article ? "lab-articles" : "lab-moments"}>
            {items.map(post => <PostCard key={post.id} post={post} article={article}/>)}
        </div> : <p className="lab-empty">No {title.toLowerCase()} yet.</p>}
    </section>;
}

function Library({ type, username, overview, close, reload }) {
    const dialog = useRef(null);
    const [selected, setSelected] = useState(() => overview.projects.filter(p => p.slot).map(p => p.id));
    const [page, setPage] = useState({ items:[] });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const loading = useRef(null);
    const project = type === "project";
    const title = project ? "Pin up to two projects" : type === "article" ? "Articles" : "Moments";

    async function load(before) {
        loading.current?.abort();
        const controller = new AbortController();
        loading.current = controller;
        setBusy(true); setError("");
        try {
            const query = new URLSearchParams({ username, type });
            if (before) query.set("before", before);
            const next = await request("readUser/profileOverview?" + query, { signal: controller.signal });
            if (!controller.signal.aborted) setPage(prev => ({ items:[...prev.items,...next.items], next:next.next }));
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message);
        } finally {
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    useEffect(() => {
        const panel = dialog.current;
        panel.showModal();
        load();
        return () => { loading.current?.abort(); panel.close(); };
    }, []);

    async function submit() {
        setBusy(true);
        try {
            await save("profilePins", "PUT", { posts: selected });
            reload(); close();
        } catch (err) { setError(err.message); setBusy(false); }
    }
    return <dialog ref={dialog} className="lab-dialog text-skin-text" onCancel={close} aria-label={title}
        onClick={e => { if (e.target === e.currentTarget) close(); }}>
        <div><header><h2>{title}</h2><button aria-label="Close" onClick={close}><X/></button></header>
            <div className={"my-scroll-visible lab-library " + (type === "moment" ? "lab-moments" : "lab-articles")}>
                {page.items.map(post => project ?
                    <label key={post.id}><input type="checkbox" checked={selected.includes(post.id)}
                        disabled={selected.length >= 2 && !selected.includes(post.id)}
                        onChange={e => setSelected(e.target.checked ? [...selected,post.id] : selected.filter(id => id !== post.id))}/>
                        {post.title}</label> : <PostCard close={close} post={post} key={post.id} article={type === "article"}/>)}
                {!busy && !error && !page.items.length && <p>Nothing published yet.</p>}
            </div>
            {busy && <Rows label="Loading posts" count={2}/>}
            {error && <p role="alert">{error}</p>}
            {!busy && (page.next || (error && !page.items.length)) &&
                <button className="lab-link" onClick={debounceClick("profile:load:" + username + ":" + type, () => load(page.next))}>Load more</button>}
            {project && <footer><button onClick={() => setSelected([])}>Clear pins</button>
                <button className="lab-action" disabled={busy} onClick={debounceClick("profile:pins", submit)}>Save pins</button></footer>}
        </div>
    </dialog>;
}

export default function ProfilePanels({ overview, username, own, reload }) {
    const [library, open] = useState(null);
    return <>
        <div className="lab-row"><ContributionCalendar activity={overview.activity}/><Languages languages={overview.languages}/></div>
        <div className="lab-row"><Projects overview={overview} own={own} open={() => open("project")}/>
            <Achievements username={username} own={own}/></div>
        <div className="lab-row lab-posts">
            <PostSection title="Articles" items={overview.articles.items} article open={() => open("article")}/>
            <PostSection title="Moments" items={overview.moments.items} open={() => open("moment")}/>
        </div>
        {library && <Library type={library} overview={overview} username={username} close={() => open(null)} reload={reload}/>}
    </>;
}
