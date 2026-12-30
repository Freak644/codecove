import { Rows } from "../../components/loading/Shapes";
import { Suggestions } from "../ChatElemets/Directory";
import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Check, Flame, Funnel, Search, X } from "lucide-react";
import axios from "axios";
import ExploreFeed from "./Virtualizer/VirtuosoContainer";
import { formatCount } from "../../utils/formatCount";
import "./explore.css";

import {Controls, ExploreSkeletonCards, Select, types, sorts, ranges} from "./skelton";
import {UnivuUserInfo} from "../../lib/basicUserinfo";

function TagFilters({ tag, setTag, trends }) {
    const [input, setInput] = useState("");
    const [matches, setMatches] = useState([]);
    const term = input.trim().replace(/^#/, "").toLowerCase();
    useEffect(() => {
        setMatches([]);
        if (term.length < 2) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const { data } = await axios.post("/myServer/readPost/getTags", { tagName: term }, { signal: controller.signal });
                if (!controller.signal.aborted) setMatches(data.tags);
            } catch { /* The typed tag can still be applied directly. */ }
        }, 260);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [term]);
    function choose(value) {
        setInput("");
        setTag(value === tag ? "" : value);
    }
    const names = term ? [...new Set([term, ...matches.map(t => t.tag_name)])] : trends.map(t => t.tag_name);
    return <div>
        <label className="ex-label" htmlFor="ex-tag">Tags</label>
        <form className="ex-search" onSubmit={event => { event.preventDefault(); if (term) choose(term); }}>
            <Search size={17} /><input id="ex-tag" value={input} maxLength={50} placeholder="Search tags..."
                onChange={event => setInput(event.target.value)} />
        </form>
        <div className="ex-tags">{[...new Set([tag, ...names].filter(Boolean))].map(name =>
            <button key={name} aria-pressed={name === tag} onClick={() => choose(name)}>#{name}</button>
        )}</div>
    </div>;
}

export default function BaseExplore() {
    const [params, setParams] = useSearchParams();
    const type = params.get("type") || "all";
    const sort = params.get("sort") || "trending";
    const range = params.get("range") || "all";
    const tag = params.get("tag") || "";
    const q = params.get("q") || "";
    const viewer = UnivuUserInfo(state => state.userInfo);
    const cache = useMemo(() => new Map(), [viewer.user_id]);
    useEffect(() => { cache.clear(); }, [cache, viewer]);
    const query = JSON.stringify([type,sort,range,tag,q]);
    const [input, setInput] = useState(q);
    const [list, setList] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [scroller, setScroller] = useState(null);
    const [trends, setTrends] = useState([]);
    const [trendStatus, setTrendStatus] = useState("loading");
    const [attempt, setAttempt] = useState(0);

    function change(key, value) {
        setParams(previous => {
            const next = new URLSearchParams(previous);
            if (value) next.set(key, value);
            else next.delete(key);
            return next;
        }, { replace: true });
    }
    useEffect(() => { setInput(q); }, [q]);
    useEffect(() => {
        if (input.trim() === q) return;
        const timer = setTimeout(() => change("q", input.trim()), 300);
        return () => clearTimeout(timer);
    }, [input, params]);
    useEffect(() => {
        const controller = new AbortController();
        setTrendStatus("loading");
        axios.get("/myServer/readPost/explore/trends", { signal: controller.signal }).then(({ data }) => {
            if (controller.signal.aborted) return;
            setTrends(data.tags);
            setTrendStatus("ready");
        }).catch(() => { if (!controller.signal.aborted) setTrendStatus("error"); });
        return () => controller.abort();
    }, [attempt]);
    useEffect(() => { scroller?.scrollTo(0, 0); }, [scroller, type, sort, range, tag, q]);

    return <div className="ex-page text-skin-text">
        <main className="ex-main my-scroll-visible" ref={setScroller}>
            <Controls {...{type,tag,sort,input,list,filtersOpen,change,setInput,setList,setFiltersOpen}}/>
            {scroller ? <ExploreFeed key={query} cache={cache} query={query} {...{ scroller, list, type, sort, range, tag, q }}
                onTag={name => change("tag", name)} onReset={() => { setInput(""); setParams({}, { replace: true }); }} /> : <ExploreSkeletonCards list={list}/>}
        </main>
        <aside id="ex-filters" aria-label="Explore filters and trends" className={'ex-aside my-scroll-visible' + (filtersOpen ? ' ex-open' : '')}>
            <section className="ex-panel">
                <h2><Funnel size={18} /> Filter Explore <button aria-label="Close filters" className="ex-close" onClick={() => setFiltersOpen(false)}><X size={20}/></button></h2>
                <fieldset><legend>Content Type</legend>{types.map(([id, label, Icon]) =>
                    <label key={id} className={'ex-type' + (type === id ? ' ex-active' : '')}>
                        <input type="radio" name="explore-type" checked={type === id} onChange={() => change("type", id)} />
                        <span className="ex-checkbox">{type === id && <Check size={12} />}</span><Icon size={16} />
                        {id === "all" ? "All Types" : id === "moment" ? "Moments (Images)" : label}
                    </label>)}</fieldset>
                <div><span className="ex-label">Sort By</span><Select label="Sort by" icon={Flame} value={sort} options={sorts} onChange={value => change("sort", value)} /></div>
                <div><span className="ex-label">Time Range</span><Select label="Time range" icon={CalendarDays} value={range} options={ranges} onChange={value => change("range", value)} /></div>
                <TagFilters tag={tag} setTag={name => change("tag", name)} trends={trends} />
                <button className="ex-show-results" onClick={() => {setFiltersOpen(false); scroller?.scrollTo(0, 0);}}>Show results</button>
            </section>
            <Suggestions/>
            <section className="ex-panel ex-trends"><h2><Flame size={19} /> Trending This Week</h2>
                {trendStatus === "loading" && <Rows count={3} label="Loading trends"/>}
                {trendStatus === "error" && <button onClick={debounceClick("explore:trends", () => setAttempt(n => n + 1))}>Retry loading trends</button>}
                {trendStatus === "ready" && !trends.length && <p>No tagged posts this week.</p>}
                <ol>{trends.slice(0, 3).map(({ tag_name, posts }, i) => <li key={tag_name}><button onClick={() => {
                    change("tag", tag_name); setFiltersOpen(false);
                }}><span className="ex-rank">{i + 1}</span><span>#{tag_name}<small>{formatCount(posts)} {Number(posts) === 1 ? "post" : "posts"}</small></span></button></li>)}</ol>
            </section>
        </aside>
    </div>;
}
