import { Link, useSearchParams } from "react-router-dom";
import { Lines, Row, Shape, Wait } from "../../components/loading/Shapes";
import {
    CalendarDays,
    Check,
    ChevronDown,
    Code2,
    Compass,
    FileText,
    Flame,
    Funnel,
    Image,
    LayoutGrid,
    List,
    Search,
    TrendingUp,
    X,
} from "lucide-react";
import "./explore.css";

export const types = [
    ["all", "All", LayoutGrid],
    ["project", "Projects", Code2],
    ["moment", "Moments", Image],
    ["article", "Articles", FileText],
];
export const sorts = [
    ["trending", "Trending"],
    ["latest", "Latest"],
];
export const ranges = [
    ["week", "This Week"],
    ["day", "Today"],
    ["month", "This Month"],
    ["all", "All Time"],
];

export function Select({ label, icon: Icon, value, options, onChange }) {
    return (
        <label className="ex-select">
            <Icon aria-hidden="true" size={17} />
            <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
                {options.map(([id, text]) => (
                    <option key={id} value={id}>
                        {text}
                    </option>
                ))}
            </select>
            <ChevronDown className="ex-arrow" size={14} />
        </label>
    );
}

export function Controls({
    type,
    tag,
    sort,
    input,
    list,
    filtersOpen,
    change,
    setInput,
    setList,
    setFiltersOpen,
}) {
    return (
        <>
            <header className="ex-heading">
                <Compass aria-hidden="true" />
                <div>
                    <h1>Explore</h1>
                    <p>Discover projects, moments, articles and more from the community.</p>
                </div>
                {type === "project" && (
                    <Link
                        className="ml-auto shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm text-skin-text"
                        to="/projects/new"
                    >
                        + Create project
                    </Link>
                )}
            </header>
            <div className="ex-tabs" role="group" aria-label="Content type">
                {types.map(([id, label, Icon]) => (
                    <button key={id} aria-pressed={type === id} onClick={() => change("type", id)}>
                        <Icon size={20} />
                        {label}
                    </button>
                ))}
            </div>
            <div className="ex-toolbar">
                <label className="ex-search">
                    <Search size={19} />
                    <input
                        type="search"
                        aria-label="Search Explore posts"
                        maxLength={100}
                        value={input}
                        placeholder="Search in explore..."
                        onChange={(event) => setInput(event.target.value)}
                    />
                </label>
                <Select
                    label="Sort posts"
                    icon={TrendingUp}
                    value={sort}
                    options={sorts}
                    onChange={(value) => change("sort", value)}
                />
                <div className="ex-view" role="group" aria-label="Post layout">
                    {[
                        [false, LayoutGrid, "Grid"],
                        [true, List, "List"],
                    ].map(([value, Icon, label]) => (
                        <button
                            key={label}
                            aria-label={label + " view"}
                            aria-pressed={list === value}
                            onClick={() => setList(value)}
                        >
                            <Icon size={20} />
                        </button>
                    ))}
                </div>
                <button
                    className="ex-mobile-filter"
                    aria-expanded={filtersOpen}
                    aria-controls="ex-filters"
                    onClick={() => setFiltersOpen(true)}
                >
                    <Funnel size={17} /> Filters
                </button>
            </div>
            {tag && (
                <button
                    className="ex-selected-tag"
                    onClick={() => change("tag", "")}
                    aria-label={"Remove tag " + tag}
                >
                    #{tag} <X size={14} />
                </button>
            )}
        </>
    );
}

export function ExploreSkeletonCards({ columns, list }) {
    const width = list ? 1 : columns;
    return (
        <Wait label="Loading Explore posts" className="ex-placeholder">
            {[0, 1, 2].map((n) => (
                <div
                    key={n}
                    className="ex-row"
                    style={width ? { gridTemplateColumns: "repeat(" + width + ", minmax(0,1fr))" } : undefined}
                >
                    {Array.from({ length: width || 3 }, (_, i) => (
                        <div className="ex-card" key={i} aria-hidden="true">
                            <div className="ex-byline">
                                <Row size={34} />
                            </div>
                            <Shape className="ex-preview" h="auto" />
                            <div className="ex-copy">
                                <Lines count={2} />
                                <div className="ex-tags">
                                    <Shape w="59%" />
                                </div>
                            </div>
                            <footer>
                                <Shape w="56%" />
                            </footer>
                        </div>
                    ))}
                </div>
            ))}
        </Wait>
    );
}

export default function ExplorSkel() {
    const [params] = useSearchParams();
    const type = params.get("type") || "all";
    const sort = params.get("sort") || "trending";
    const range = params.get("range") || "all";
    return (
        <div className="ex-page text-skin-text">
            <main className="ex-main my-scroll-visible">
                <div inert>
                    <Controls
                        {...{ type, sort }}
                        list={false}
                        input={params.get("q") || ""}
                        tag={params.get("tag")}
                        setInput={() => {}}
                    />
                </div>
                <ExploreSkeletonCards />
            </main>
            <aside inert className="ex-aside my-scroll-visible">
                <section className="ex-panel">
                    <h2>
                        <Funnel size={18} /> Filter Explore{" "}
                        <button aria-label="Close filters" className="ex-close" disabled>
                            <X size={20} />
                        </button>
                    </h2>
                    <fieldset>
                        <legend>Content Type</legend>
                        {types.map(([id, label, Icon]) => (
                            <label key={id} className={"ex-type" + (type === id ? " ex-active" : "")}>
                                <input type="radio" name="explore-type" checked={type === id} readOnly />
                                <span className="ex-checkbox">{type === id && <Check size={12} />}</span>
                                <Icon size={16} />
                                {id === "all" ? "All Types" : id === "moment" ? "Moments (Images)" : label}
                            </label>
                        ))}
                    </fieldset>
                    <div>
                        <span className="ex-label">Sort By</span>
                        <Select
                            label="Sort by"
                            icon={Flame}
                            value={sort}
                            options={sorts}
                            onChange={() => {}}
                        />
                    </div>
                    <div>
                        <span className="ex-label">Time Range</span>
                        <Select
                            label="Time range"
                            icon={CalendarDays}
                            value={range}
                            options={ranges}
                            onChange={() => {}}
                        />
                    </div>
                    <Lines />
                </section>
                <section className="ex-panel">
                    <h2>Discover groups</h2>
                    <Row />
                </section>
                <section className="ex-panel">
                    <h2>Trending This Week</h2>
                    <Lines />
                </section>
            </aside>
        </div>
    );
}
