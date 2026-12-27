import { Suggestions } from "../ChatElemets/Directory";
import { debounceClick } from "../../utils/debounceFun.js";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, Check, ChevronDown, Code2, Compass, FileText, Flame, Funnel, Image, LayoutGrid, List, Search, TrendingUp, X } from "lucide-react";
import axios from "axios";
import ExploreFeed from "./Virtualizer/VirtuosoContainer";
import { formatCount } from "../../utils/formatCount";
import "./explore.css";

const types = [
    ["all", "All", LayoutGrid], ["project", "Projects", Code2],
    ["moment", "Moments", Image], ["article", "Articles", FileText],
];
const sorts = [["trending", "Trending"], ["latest", "Latest"]];
const ranges = [["week", "This Week"], ["day", "Today"], ["month", "This Month"], ["all", "All Time"]];

function Select({ label, icon: Icon, value, options, onChange }) {
    return <label className="ex-select">
        <Icon aria-hidden="true" size={17} />
        <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
            {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
        <ChevronDown className="ex-arrow" size={14} />
    </label>;
}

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
            <header className="ex-heading"><Compass aria-hidden="true" /><div>
                <h1>Explore</h1><p>Discover projects, moments, articles and more from the community.</p>
            </div>{type === "project" && <Link className="ml-auto shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm text-skin-text" to="/projects/new">+ Create project</Link>}</header>
            <div className="ex-tabs" role="group" aria-label="Content type">
                {types.map(([id, label, Icon]) => <button key={id} aria-pressed={type === id} onClick={() => change("type", id)}>
                    <Icon size={20} />{label}</button>)}
            </div>
            <div className="ex-toolbar">
                <label className="ex-search"><Search size={19} /><input type="search" aria-label="Search Explore posts"
                    maxLength={100} value={input} placeholder="Search in explore..." onChange={event => setInput(event.target.value)} /></label>
                <Select label="Sort posts" icon={TrendingUp} value={sort} options={sorts} onChange={value => change("sort", value)} />
                <div className="ex-view" role="group" aria-label="Post layout">{[[false, LayoutGrid, "Grid"], [true, List, "List"]].map(([value, Icon, label]) =>
                    <button key={label} aria-label={label + " view"} aria-pressed={list === value} onClick={() => setList(value)}><Icon size={20} /></button>
                )}</div>
                <button className="ex-mobile-filter" aria-expanded={filtersOpen} aria-controls="ex-filters" onClick={() => setFiltersOpen(true)}><Funnel size={17} /> Filters</button>
            </div>
            {tag && <button className="ex-selected-tag" onClick={() => change("tag", "")} aria-label={"Remove tag " + tag}>#{tag} <X size={14} /></button>}
            {scroller && <ExploreFeed key={JSON.stringify([type, sort, range, tag, q])} {...{ scroller, list, type, sort, range, tag, q }}
                onTag={name => change("tag", name)} onReset={() => { setInput(""); setParams({}, { replace: true }); }} />}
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
                {trendStatus === "loading" && <p role="status">Loading trends…</p>}
                {trendStatus === "error" && <button onClick={debounceClick("explore:trends", () => setAttempt(n => n + 1))}>Retry loading trends</button>}
                {trendStatus === "ready" && !trends.length && <p>No tagged posts this week.</p>}
                <ol>{trends.slice(0, 3).map(({ tag_name, posts }, i) => <li key={tag_name}><button onClick={() => {
                    change("tag", tag_name); setFiltersOpen(false);
                }}><span className="ex-rank">{i + 1}</span><span>#{tag_name}<small>{formatCount(posts)} {Number(posts) === 1 ? "post" : "posts"}</small></span></button></li>)}</ol>
            </section>
        </aside>
    </div>;
}
