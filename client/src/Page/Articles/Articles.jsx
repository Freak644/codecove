import { useContentInvalidation } from "../../hooks/useContentInvalidation";
import { ThumbnailLink } from "../../components/loading/ReadyImage";
import { ArticleRows, ArticleSide, tabs } from "../../components/loading/ArticleWait";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { univPostStore } from "../../lib/basicUserinfo";
import { Bookmark, Clock, Feather, SlidersHorizontal, X } from "lucide-react";
import { toast } from "react-toastify";
import axios from "axios";
import { setFollowing } from "../../lib/follow";
import { Author, Actions } from "./ArticleMeta";
import "./articles.css";
import "./feed.css";


function Writer({person, followed}) {
    const [busy, setBusy] = useState(false);
    return <div className="ar-person">
        <Author post={person} subtitle={Number(person.follower_count).toLocaleString()+" followers"}/>
        <button disabled={busy} className="ar-outline" onClick={async () => {
            setBusy(true);
            try {
                await setFollowing(person.user_id, true);
                followed(person.user_id);
            } catch (error) {
                toast.error(error.message);
            } finally {
                setBusy(false);
            }
        }}>Follow</button>
    </div>;
}

function Feed({tab, tag, filter}) {
    const location = useLocation();
    const [data, setData] = useState({items:[]});
    useContentInvalidation(id => {
        setData(old => {
            const keep = item => item.post_id !== id;
            const saved = old.side?.saved || [];
            if (old.items.every(keep) && saved.every(keep)) return old;
            return { ...old, items: old.items.filter(keep),
                side: old.side && { ...old.side, saved: saved.filter(keep) } };
        });
    });
    const [filters, showFilters] = useState(false);
    const [request, load] = useState({cursor:""});
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        const {cursor} = request;
        setBusy(true);
        setError("");
        axios.get("/myServer/readPost/articles", {
            params:{tab,tag,cursor}, signal:controller.signal,
        }).then(({data: page}) => {
            if (controller.signal.aborted) return;
            setData(old => {
                const seen = new Set(old.items.map(item => item.post_id));
                return {side:page.side || old.side, next:page.next,
                    items:[...old.items, ...page.items.filter(item => !seen.has(item.post_id))]};
            });
        }).catch(e => {
            if (!controller.signal.aborted) setError(e.response?.data?.err || "Could not load articles.");
        }).finally(() => {
            if (!controller.signal.aborted) setBusy(false);
        });
        return () => controller.abort();
    }, [tab, tag, request]);

    const update = useCallback((post, change) => {
        setData(old => {
            let {items,side} = old;
            items = items.map(item => item.post_id === post.post_id ? {...item,...change} : item);
            if ("isSaved" in change) {
                const saved = side.saved.filter(item => item.post_id !== post.post_id);
                if (change.isSaved) saved.unshift(post);
                if (tab === "saved") items = items.filter(item => item.isSaved);
                side = {...side, saved:saved.slice(0,3)};
            }
            return {...old, items, side};
        });
    }, [tab]);
    // The feed stays mounted while the book is open. Reflect reader actions in place.
    useEffect(() => univPostStore.subscribe((state, previous) => {
        for (const item of data.items) {
            const post = state.postsById[item.post_id];
            const before = previous.postsById[item.post_id];
            if (!post || post === before) continue;
            const change = {};
            for (const key of ["isLiked", "totalLike", "totalComment", "isSaved"]) {
                if (post[key] !== undefined && post[key] !== item[key]) change[key] = post[key];
            }
            if (Object.keys(change).length) update(item,change);
        }
    }), [data.items, update]);
    const topics = data.side?.topics || [];
    const topic = topics.find(item => String(item.tag_id) === tag) ||
        data.items.flatMap(item => item.tags).find(item => String(item.tag_id) === tag);
    const chips = <div className="ar-tags">{topics.map(t => <button key={t.tag_id}
        aria-pressed={tag === String(t.tag_id)} onClick={() => filter(tab, tag === String(t.tag_id) ? "" : t.tag_id)}>
        {t.tag_name}</button>)}</div>;
    return <main className="ar-page my-scroll-visible text-skin-text bg-skin-bg">
        <div className="ar-grid">
            <section className="ar-list">
                <div className="ar-bar">
                    <h1><Feather/> Articles</h1>
                    <Link className="ar-primary" to="/Articles/new"><Feather/> Write article</Link>
                </div>
                <nav aria-label="Article feed" className="ar-tabs">
                    {Object.entries(tabs).map(([id,name]) => <button key={id} aria-pressed={id===tab}
                        onClick={() => filter(id,tag)}>{name}</button>)}
                    <button aria-label="Filter articles" aria-expanded={filters}
                        onClick={() => showFilters(!filters)}><SlidersHorizontal/></button>
                </nav>
                {filters && <div className="ar-filters">{chips}
                    <button onClick={() => filter("saved","")}><Bookmark/> Reading list</button></div>}
                {(tag || tab === "saved") && <button className="ar-clear" onClick={() => filter("personal","")}>
                    {tab === "saved" ? "Reading list" : topic?.tag_name || "Topic"} <X/></button>}
                {data.items.map(post => {
                    const href = "/Articles/"+post.post_id;
                    return <article className="ar-card" key={post.post_id}>
                        <div>
                            <Author post={post}/>
                            <Link to={href} state={{background:location}}><h2>{post.title}</h2><p>{post.description}</p></Link>
                            <div className="ar-tags">
                                {post.tags.map(t => <button key={t.tag_id} onClick={() => filter(tab,t.tag_id)}>{t.tag_name}</button>)}
                                <small><Clock/>{post.minutes} min read</small>
                            </div>
                            <Actions post={post} onChange={update}/>
                        </div>
                        {post.cover && <ThumbnailLink to={href} state={{background:location}} tabIndex={-1} aria-label={post.title} className="ar-thumbnail" src={post.cover}/>}
                    </article>;
                })}
                {busy ? <ArticleRows count={data.items.length ? 1 : 3}/> :
                    error ? <p className="ar-notice" role="alert">{error} <button onClick={() => load({...request})}>Retry</button></p> :
                    !data.items.length ? <p className="ar-notice">{tab==="saved" ? "Save an article to read it here." :
                        tab==="following" ? "No articles from writers you follow yet." : "No articles here yet."}</p> :
                    data.next && <button className="ar-more ar-outline" onClick={() => load({cursor:data.next})}>Load more</button>}
            </section>
            {busy && !data.side && <ArticleSide/>}
            {data.side && <aside className="ar-side">
                {topics.length>0 && <section><h2>Popular topics</h2>{chips}</section>}
                <section><h2><button onClick={() => filter("saved","")}>Reading list</button></h2>
                    {data.side.saved.length ? data.side.saved.map(item =>
                        <Link className="ar-book" key={item.post_id} state={{background:location}} to={"/Articles/"+item.post_id}>
                            <Bookmark/><span>{item.title}<small>by {item.ownerName || item.username} · {item.minutes} min read</small></span>
                        </Link>) : <small>Bookmark articles to read later.</small>}
                </section>
                {data.side.writers.length>0 && <section><h2>Writers to follow</h2>
                    {data.side.writers.map(person => <Writer key={person.user_id} person={person}
                        followed={id => setData(old => ({...old, side:{...old.side,
                            writers:old.side.writers.filter(writer => writer.user_id !== id)}}))}/>)}
                </section>}
            </aside>}
        </div>
    </main>;
}

export default function Articles() {
    const [params, set] = useSearchParams();
    const tab = params.get("tab") || "personal";
    const tag = params.get("tag") || "";
    function filter(next, topic) {
        const query = {};
        if (next !== "personal") query.tab = next;
        if (topic) query.tag = String(topic);
        set(query);
    }
    return <Feed key={tab+":"+tag} tab={tab} tag={tag} filter={filter}/>;
}
