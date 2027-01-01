import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Bookmark, CalendarPlus, Clock, Globe, MapPin, Share2 } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";
import { eventLink } from "../../../../server/shared/events";
import ReadyImage from "../../components/loading/ReadyImage";
import { api, calendar, coverPath, date, errorMessage } from "./eventTools";
import { EventType, Host } from "./Common";

function Registration({ event }) {
    const { kind, starts, ends, zone, format } = event;
    const [ended, finish] = useState(() => Date.now() >= ends);
    useEffect(() => {
        if (ended) return;
        let timer;
        function check() {
            const left = ends - Date.now();
            if (left <= 0) finish(true);
            else timer = setTimeout(check, Math.min(left, 2147483647));
        }
        check();
        return () => clearTimeout(timer);
    }, [ended, ends]);
    const url = eventLink(event.link, kind);
    const meetup = kind === "meetup";
    const day = (ms) => date(ms, zone, { month: "short", day: "numeric", year: "numeric" });
    const offset = (ms) =>
        new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
            .formatToParts(ms)
            .find((part) => part.type === "timeZoneName").value;
    const from = offset(starts),
        to = offset(ends);
    const time = (ms) => date(ms, zone, { hour: "numeric", minute: "2-digit" }).replace(":00 ", " ");
    const range = new Intl.DateTimeFormat("en-US", { timeZone: zone, dateStyle: "long" }).formatRange(
        starts,
        ends,
    );
    return (
        <section className="ev-info">
            <strong className="ev-status" data-ended={ended}>
                {ended ? "Event ended" : meetup ? "Meetup scheduled" : "Registration open"}
            </strong>
            <div className="ev-date">
                <div>
                    <b>{date(starts, zone, { month: "short" })}</b>
                    {date(starts, zone, { day: "numeric" })}
                </div>
                <div>
                    <h2>{range}</h2>
                    <p>
                        {time(starts)} to {time(ends)}
                        {day(ends) !== day(starts) &&
                            " on " + date(ends, zone, { month: "short", day: "numeric" })}
                    </p>
                    <small>
                        {zone.replaceAll("_", " ")} ({from}
                        {from !== to && " → " + to})
                    </small>
                </div>
            </div>
            <div className="ev-inline">
                {format === "Online" ? <Globe /> : <MapPin />}
                {format} event
            </div>
            {url && (!ended || meetup) && (
                <div className="ev-register">
                    <a
                        className="ev-btn ev-primary"
                        href={url.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        referrerPolicy="no-referrer"
                    >
                        {meetup ? "View on Google Maps" : "Register on " + url.hostname}
                        <ArrowUpRight />
                    </a>
                    <small>{meetup ? "Google Maps" : "Registration"} opens in a new tab</small>
                </div>
            )}
            <button className="ev-inline" onClick={() => calendar(event)}>
                <CalendarPlus />
                Add to calendar
            </button>
        </section>
    );
}

export default function EventDetails({ event }) {
    const [saved, change] = useState(Boolean(event.bookmarked));
    const [busy, setBusy] = useState(false);
    const { starts, ends, zone } = event;
    const duration = (ends - starts) / 60000;
    const schedule = event.schedule.length
        ? event.schedule
        : [
              { at: starts, label: "Event starts" },
              { at: ends, label: "Event ends" },
          ];
    async function bookmark() {
        setBusy(true);
        try {
            await axios({ method: saved ? "delete" : "put", url: api + "/" + event.event_id + "/bookmark" });
            change(!saved);
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            setBusy(false);
        }
    }
    async function share() {
        const url = location.origin + "/Events/" + event.event_id;
        try {
            if (navigator.share) await navigator.share({ title: event.title, url });
            else {
                await navigator.clipboard.writeText(url);
                toast.success("Event link copied.");
            }
        } catch (err) {
            if (err.name !== "AbortError") toast.error("Couldn't share. Copy the link from the address bar.");
        }
    }
    return (
        <>
            <div className="ev-row ev-tools">
                <Link to="/Events" className="ev-inline">
                    <ArrowLeft />
                    All events
                </Link>
                <button
                    className="ev-btn"
                    aria-pressed={saved}
                    aria-label="Bookmark event"
                    disabled={busy}
                    onClick={bookmark}
                >
                    <Bookmark fill={saved ? "currentColor" : "none"} />
                    <span>{saved ? "Bookmarked" : "Bookmark"}</span>
                </button>
                <button className="ev-btn" aria-label="Share event" onClick={share}>
                    <Share2 />
                    <span>Share</span>
                </button>
            </div>
            <div className="ev-detail">
                <div className="ev-cover">
                    <ReadyImage className="ev-cover" src={coverPath(event)} alt={event.title} retry />
                </div>
                <Registration event={event} />
                <article>
                    <div className="ev-inline ev-meta">
                        <EventType kind={event.kind} />
                        <Clock />
                        {duration >= 60
                            ? Math.floor(duration / 60) + (duration < 120 ? " hour " : " hours ")
                            : ""}
                        {duration % 60 ? (duration % 60) + " min" : ""}
                    </div>
                    <h1>{event.title}</h1>
                    <p>{event.description}</p>
                    <Host host={event} profile />
                </article>
                <section className="ev-timeline">
                    <h2>Schedule</h2>
                    <ol>
                        {schedule.map(({ at, label }, i) => (
                            <li key={i}>
                                <time dateTime={new Date(at).toISOString()}>{date(at, zone)}</time>
                                <strong>{label}</strong>
                            </li>
                        ))}
                    </ol>
                </section>
            </div>
        </>
    );
}
