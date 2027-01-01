import { useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { CalendarDays, Plus } from "lucide-react";
import ReadyImage from "../../components/loading/ReadyImage";
import { eventId } from "../../../../server/shared/events";
import { coverPath, date, useEventData } from "./eventTools";
import { Loading, EventType } from "./Common";
import EventForm from "./EventForm";
import EventDetails from "./EventDetails";
import "@fontsource-variable/outfit";
import "./events.css";

function Cards({ view }) {
    const [pages, setPages] = useState([]);
    const after = pages.at(-1)?.next || "";
    const result = useEventData("/?view=" + view + "&after=" + encodeURIComponent(after));
    const items = [...pages, result.data].flatMap((page) => page?.items || []);
    return (
        <>
            <div className="ev-cards">
                {items.map((item) => (
                    <Link key={item.event_id} to={"/Events/" + item.event_id} className="ev-card">
                        {item.has_cover ? (
                            <ReadyImage className="ev-cover" loading="lazy" src={coverPath(item)} alt="" />
                        ) : (
                            <div className="ev-cover">
                                <CalendarDays />
                            </div>
                        )}
                        <div>
                            <span className="ev-inline">
                                <EventType kind={item.kind} />
                            </span>
                            <h2>{item.title || "Untitled draft"}</h2>
                            <p>
                                {item.starts
                                    ? date(item.starts, item.zone, {
                                          dateStyle: "medium",
                                          timeStyle: "short",
                                      }) +
                                      " · " +
                                      item.zone
                                    : "Date to be set"}
                            </p>
                            <small>
                                {item.format} · @{item.username}
                            </small>
                        </div>
                    </Link>
                ))}
            </div>
            {!result.data ? (
                <Loading state={result} />
            ) : !items.length ? (
                <p className="ev-empty">
                    {view === "drafts"
                        ? "No saved drafts."
                        : view === "bookmarks"
                          ? "No bookmarked events."
                          : "No upcoming events yet."}
                </p>
            ) : (
                result.data.next && (
                    <button className="ev-btn" onClick={() => setPages([...pages, result.data])}>
                        Load more
                    </button>
                )
            )}
        </>
    );
}

function EventIndex() {
    const host = useEventData("/host");
    const [params] = useSearchParams();
    const view = ["bookmarks", "drafts"].includes(params.get("view")) ? params.get("view") : "upcoming";
    return (
        <>
            <div className="ev-row">
                <h1>Events</h1>
                {host.data?.verified ? (
                    <Link className="ev-btn ev-primary" to="/Events/new">
                        <Plus />
                        Create event
                    </Link>
                ) : host.data ? (
                    <small>Only verified accounts can host events.</small>
                ) : (
                    host.error && <Loading state={host} />
                )}
            </div>
            <nav className="ev-tabs" aria-label="Event lists">
                {["upcoming", "bookmarks", "drafts"].map((tab) => (
                    <Link key={tab} aria-current={tab === view ? "page" : undefined} to={"?view=" + tab}>
                        {tab}
                    </Link>
                ))}
            </nav>
            <Cards key={view} view={view} />
        </>
    );
}

function OpenEvent({ id }) {
    const creating = id === "new";
    const event = useEventData(creating ? "" : "/" + id);
    const host = useEventData(creating || event.data?.published === 0 ? "/host" : "");
    if (!creating && event.data?.published) return <EventDetails event={event.data} />;
    const pending = !creating && !event.data ? event : !host.data ? host : null;
    if (pending)
        return (
            <>
                <Link to="/Events">← All events</Link>
                <Loading state={pending} />
            </>
        );
    return <EventForm host={host.data} draft={event.data} />;
}

export default function Events() {
    const { id } = useParams();
    const location = useLocation();
    return (
        <main className="ev-page text-skin-text bg-skin-bg my-scroll-visible">
            <div className="ev-wrap">
                {!id ? (
                    <EventIndex />
                ) : id === "new" || eventId.test(id) ? (
                    <OpenEvent key={location.key} id={id} />
                ) : (
                    <Link to="/Events">Event unavailable. Back to Events</Link>
                )}
            </div>
        </main>
    );
}
