import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { ChevronDown, Info, Search, Share2, X } from "lucide-react";
import { projectLanguages } from "../../../../server/shared/projectLanguages";
import DeveloperCard from "./DeveloperCard";
import { Languages } from "./Languages";
import "@fontsource-variable/outfit";
import "./network.css";

function Results({ q, sort, languages }) {
    const [items, setItems] = useState([]);
    const [after, setAfter] = useState("");
    const [next, setNext] = useState(null);
    const [error, setError] = useState("");
    const [attempt, retry] = useState(0);
    const joined = languages.join(",");
    const loading = next === null || (after && next === after);
    useEffect(() => {
        const controller = new AbortController();
        async function fetchPage() {
            try {
                const { data } = await axios.get("/myServer/readUser/network", {
                    params: { q, sort, languages: joined, after },
                    signal: controller.signal,
                });
                if (controller.signal.aborted) return;
                setItems((previous) => {
                    const seen = new Set(previous.map((item) => item.username));
                    return [...previous, ...data.items.filter((item) => !seen.has(item.username))];
                });
                setNext(data.next || "");
            } catch (err) {
                if (!controller.signal.aborted)
                    setError(
                        err.response?.data?.err ||
                            "Couldn't load developers. Check your connection and retry.",
                    );
            }
        }
        const timer = setTimeout(fetchPage, q && !after ? 250 : 0);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [q, sort, joined, after, attempt]);

    return (
        <>
            <div className="net-grid" aria-busy={!!loading && !error}>
                {items.map((item) => (
                    <DeveloperCard developer={item} selected={languages} key={item.username} />
                ))}
                {!error &&
                    loading &&
                    Array.from({ length: items.length ? 3 : 6 }, (_, i) => (
                        <div key={i} className="net-skeleton" aria-hidden="true" />
                    ))}
            </div>
            <div className="net-status" role="status">
                {error ? (
                    <>
                        {error}{" "}
                        <button
                            onClick={() => {
                                setError("");
                                retry((n) => n + 1);
                            }}
                        >
                            Retry
                        </button>
                    </>
                ) : loading ? (
                    <span className="sr-only">Loading developers…</span>
                ) : !items.length ? (
                    q || languages.length ? (
                        "No developers match this search and language selection."
                    ) : (
                        "Developers will appear here when they publish a project."
                    )
                ) : (
                    next && <button onClick={() => setAfter(next)}>Load more developers</button>
                )}
            </div>
        </>
    );
}

export default function Network() {
    const [params, setParams] = useSearchParams();
    const input = useRef(null);
    const [q, setQuery] = useState(() => (params.get("q") || "").slice(0, 60));
    const sort = params.get("sort") === "recent" ? "recent" : "recommended";
    const languages = [
        ...new Set(
            (params.get("languages") || "").split(",").filter((name) => projectLanguages.includes(name)),
        ),
    ];
    // Keep the input synchronous during rapid typing. Router transitions can
    // commit later, after another keystroke has already arrived.
    useEffect(() => {
        if (q === (params.get("q") || "")) return;
        const timer = setTimeout(() => {
            const next = new URLSearchParams(params);
            if (q) next.set("q", q);
            else next.delete("q");
            setParams(next, { replace: true, preventScrollReset: true });
        }, 250);
        return () => clearTimeout(timer);
    }, [q, params, setParams]);
    function update(key, value) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true, preventScrollReset: true });
    }
    useEffect(() => {
        function shortcut(e) {
            if (
                e.key !== "/" ||
                e.ctrlKey ||
                e.metaKey ||
                e.altKey ||
                e.defaultPrevented ||
                e.target.closest("input,select,textarea,[contenteditable=true]") ||
                document.querySelector("dialog[open]")
            )
                return;
            e.preventDefault();
            input.current.focus();
        }
        document.addEventListener("keydown", shortcut);
        return () => document.removeEventListener("keydown", shortcut);
    }, []);
    return (
        <main className="net-page text-skin-text bg-skin-bg my-scroll-visible">
            <div className="net-wrap">
                <header>
                    <Share2 aria-hidden="true" />
                    <div>
                        <h1>Network</h1>
                        <p>Discover developers through their public projects.</p>
                    </div>
                </header>
                <div className="net-controls">
                    <label>
                        <Search size={21} />
                        <input
                            type="search"
                            aria-label="Search by name or @username"
                            placeholder="Search by name or @username"
                            value={q}
                            onChange={(e) => setQuery(e.target.value)}
                            ref={input}
                            maxLength={60}
                            aria-keyshortcuts="/"
                        />
                        {q ? (
                            <button
                                aria-label="Clear search"
                                onClick={() => {
                                    setQuery("");
                                    input.current.focus();
                                }}
                            >
                                <X size={18} />
                            </button>
                        ) : (
                            <kbd>/</kbd>
                        )}
                    </label>
                    <label>
                        <select
                            aria-label="Sort developers"
                            value={sort}
                            onChange={(e) => update("sort", e.target.value)}
                        >
                            <option value="recommended">Recommended</option>
                            <option value="recent">Latest projects</option>
                        </select>
                        <ChevronDown size={19} />
                    </label>
                </div>
                <Languages selected={languages} onChange={(next) => update("languages", next.join(","))} />
                <p className="net-info">
                    <Info size={16} />
                    {languages.length
                        ? "Showing developers who use every selected language in their public projects."
                        : "Languages are detected automatically from public projects."}
                </p>
                <Results
                    key={JSON.stringify([q, sort, languages])}
                    q={q.trim()}
                    sort={sort}
                    languages={languages}
                />
            </div>
        </main>
    );
}
