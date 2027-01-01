import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Bookmark, Feather, Maximize, Moon, Share2, SlidersHorizontal } from "lucide-react";
import { Lines, Row, Shape, Wait } from "./Shapes";
import "../../Page/Articles/articles.css";
import "../../Page/Articles/feed.css";
import "../../Page/Articles/reader.css";
import "../../Page/Articles/book.css";

export const tabs = { personal: "For you", following: "Following", latest: "Latest", top: "Top" };

export function ArticleRows({ count = 3 }) {
    return (
        <Wait label="Loading articles">
            {Array.from({ length: count }, (_, i) => (
                <div className="ar-card" key={i} aria-hidden="true">
                    <div className="grid gap-4">
                        <Row />
                        <Shape w="92%" h="1.6rem" />
                        <Lines count={2} />
                        <Shape w="54%" h="1.3rem" />
                        <Shape w="38%" />
                    </div>
                    <Shape className="ar-thumbnail" />
                </div>
            ))}
        </Wait>
    );
}

export function ArticleSide() {
    return (
        <aside className="ar-side" aria-hidden="true">
            <section>
                <h2>Popular topics</h2>
                <Lines />
            </section>
            <section>
                <h2>Reading list</h2>
                <Lines count={5} />
            </section>
            <section>
                <h2>Writers to follow</h2>
                <Row />
                <br />
                <Row />
            </section>
        </aside>
    );
}

export function ArticleListWait() {
    const [params] = useSearchParams();
    return (
        <main className="ar-page my-scroll-visible text-skin-text bg-skin-bg">
            <div className="ar-grid">
                <section className="ar-list">
                    <div className="ar-bar">
                        <h1>
                            <Feather /> Articles
                        </h1>
                        <Link className="ar-primary" to="/Articles/new">
                            <Feather /> Write article
                        </Link>
                    </div>
                    <nav className="ar-tabs" aria-label="Article feed">
                        {Object.entries(tabs).map(([id, name]) => (
                            <button key={id} disabled aria-pressed={(params.get("tab") || "personal") === id}>
                                {name}
                            </button>
                        ))}
                        <button disabled aria-label="Filter articles">
                            <SlidersHorizontal />
                        </button>
                    </nav>
                    <ArticleRows />
                </section>
                <ArticleSide />
            </div>
        </main>
    );
}

export function ReaderToolsWait() {
    return (
        <div className="bk-tools" aria-hidden="true">
            <button disabled>Aa</button>
            {[Moon, Bookmark, Share2, Maximize].map((Icon, i) => (
                <button key={i} disabled>
                    <Icon />
                </button>
            ))}
        </div>
    );
}

export function BookWait() {
    return (
        <>
            <Wait label="Opening article" className="bk-view wait-book">
                <div className="bk-cover" style={{ "--scale": 10 }}>
                    <div className="bk-surface">
                        {["left", "right"].map((side) => (
                            <div key={side} className="bk-sheet" data-side={side}>
                                <div className="bk-running">
                                    <Shape w="36%" />
                                </div>
                                <div className="bk-text my-scroll-visible">
                                    {side === "left" && (
                                        <>
                                            <Shape h="3em" />
                                            <br />
                                            <Row />
                                            <br />
                                            <Shape h="9em" />
                                            <br />
                                        </>
                                    )}
                                    <Lines count={side === "left" ? 5 : 19} />
                                </div>
                                <div className="bk-number" />
                            </div>
                        ))}
                    </div>
                </div>
            </Wait>
            <div className="bk-nav" aria-hidden="true">
                <Shape w="30%" />
            </div>
        </>
    );
}

export function ReaderWait() {
    return (
        <main className="ar-page ar-reader my-scroll-visible">
            <div className="bk-layout">
                <div className="bk-toolbar">
                    <Link to="/Articles">
                        <ArrowLeft /> Back to articles
                    </Link>
                    <ReaderToolsWait />
                </div>
                <BookWait />
            </div>
        </main>
    );
}
