import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import {
    ArrowRight,
    BadgeCheck,
    Camera,
    Check,
    Globe,
    ImagePlus,
    Link2,
    Plus,
    Trash2,
    X,
} from "lucide-react";
import { coverLimit, eventLink, formats, wallTime } from "../../../../server/shared/events";
import { api, coverPath, errorMessage } from "./eventTools";
import { EventType, Host } from "./Common";

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const zones = [...new Set([localZone, "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])])];

function initial(host, draft) {
    const zone = draft?.zone || localZone;
    return {
        kind: draft?.kind || (host.meetup === "allowed" ? "meetup" : "hackathon"),
        format: draft?.format || (host.meetup === "allowed" ? "In person" : "Online"),
        zone,
        title: draft?.title || "",
        description: draft?.description || "",
        link: draft?.link || "",
        starts: wallTime(draft?.starts, zone),
        ends: wallTime(draft?.ends, zone),
        schedule: draft?.schedule.map((s) => ({ ...s, at: wallTime(s.at, zone) })) || [],
        revision: draft?.revision || 0,
        keepCover: Boolean(draft?.has_cover),
    };
}

function Schedule({ items, change }) {
    return (
        <details className="ev-schedule" open={items.length > 0 || undefined}>
            <summary>Schedule · optional</summary>
            {items.map((item, i) => {
                const edit = (patch) => change(items.map((row, n) => (n === i ? { ...row, ...patch } : row)));
                return (
                    <div className="ev-slot" key={i}>
                        <input
                            aria-label={"Time " + (i + 1)}
                            type="datetime-local"
                            value={item.at}
                            onChange={(e) => edit({ at: e.target.value })}
                        />
                        <input
                            aria-label={"Session " + (i + 1)}
                            placeholder="Session title"
                            value={item.label}
                            maxLength={80}
                            onChange={(e) => edit({ label: e.target.value })}
                        />
                        <button
                            type="button"
                            aria-label="Remove session"
                            onClick={() => change(items.filter((_, n) => n !== i))}
                        >
                            <X />
                        </button>
                    </div>
                );
            })}
            {items.length < 12 && (
                <button
                    type="button"
                    className="ev-inline"
                    onClick={() => change([...items, { at: "", label: "" }])}
                >
                    <Plus />
                    Add session
                </button>
            )}
        </details>
    );
}

export default function EventForm({ host, draft }) {
    const navigate = useNavigate();
    const [id] = useState(() => draft?.event_id || crypto.randomUUID());
    const [data, set] = useState(() => initial(host, draft));
    const [file, select] = useState(null);
    const [url, preview] = useState("");
    const [busy, working] = useState("");
    const [error, warn] = useState("");
    const picker = useRef(null);
    const operation = useRef(null);
    useEffect(() => {
        if (!file) return;
        const src = URL.createObjectURL(file);
        preview(src);
        return () => URL.revokeObjectURL(src);
    }, [file]);
    useEffect(
        () => () => {
            operation.current?.abort();
        },
        [],
    );
    const patch = (fields) => set((old) => ({ ...old, ...fields }));
    const bind = (key) => ({ value: data[key], onChange: (e) => patch({ [key]: e.target.value }) });
    const meetup = data.kind === "meetup";
    const allowed = host.verified && (!meetup || host.meetup === "allowed");
    const cover = file ? url : data.keepCover ? coverPath(draft) : "";
    const reason = !host.verified
        ? "Only verified accounts can host events."
        : host.meetup === "staff"
          ? "Admins can host hackathons only."
          : host.meetup === "unavailable"
            ? "Meetup permissions unavailable. Please try again later."
            : "";

    async function save(action) {
        if (operation.current) return;
        const publish = action === "publish";
        const discard = action === "discard";
        if (discard && !window.confirm("Delete this draft and its cover?")) return;
        const link = data.link.trim();
        if (!discard && link && !eventLink(link, data.kind))
            return warn(meetup ? "Enter a Google Maps link." : "Enter a valid HTTPS registration link.");
        if (publish && !cover) return warn("Choose a cover image before publishing.");
        const controller = new AbortController();
        operation.current = controller;
        working(action);
        warn("");
        try {
            if (discard) await axios.delete(api + "/" + id + "/draft", { signal: controller.signal });
            else {
                const body = new FormData();
                body.set("event", JSON.stringify({ ...data, link, publish }));
                if (file) body.set("cover", file);
                await axios.put(api + "/" + id, body, { signal: controller.signal });
            }
            if (!controller.signal.aborted)
                navigate(publish ? "/Events/" + id : "/Events?view=drafts", { replace: true });
        } catch (err) {
            if (!controller.signal.aborted) warn(errorMessage(err));
        } finally {
            operation.current = null;
            if (!controller.signal.aborted) working("");
        }
    }

    return (
        <>
            <div className="ev-crumb">
                <Link to="/Events">Events</Link> / {draft ? "Edit draft" : "Create event"}
            </div>
            <div className="ev-row">
                <h1>{draft ? "Edit draft" : "Create event"}</h1>
                <span className="ev-inline ev-verified">
                    <BadgeCheck /> Verified hosts only
                </span>
            </div>
            {reason && (
                <p className="ev-note" role="status">
                    {reason}
                </p>
            )}
            {!!host.verified && (
                <form
                    className="ev-editor"
                    onSubmit={(e) => {
                        e.preventDefault();
                        save("publish");
                    }}
                >
                    <fieldset disabled={!!busy} className="ev-fields">
                        <div>
                            Event type
                            <div className="ev-pair ev-types">
                                {["meetup", "hackathon"].map((kind) => (
                                    <button
                                        type="button"
                                        key={kind}
                                        disabled={kind === "meetup" && host.meetup !== "allowed"}
                                        aria-pressed={kind === data.kind}
                                        onClick={() => {
                                            if (kind !== data.kind) {
                                                patch({
                                                    kind,
                                                    link: "",
                                                    format: kind === "meetup" ? "In person" : "Online",
                                                });
                                                warn("");
                                            }
                                        }}
                                    >
                                        <EventType kind={kind} />
                                        {kind === data.kind && <Check />}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <label>
                            Event title
                            <input
                                required
                                maxLength={100}
                                placeholder="Give your event a name"
                                {...bind("title")}
                            />
                        </label>
                        <label>
                            Description
                            <textarea
                                className="my-scroll-visible"
                                rows={4}
                                required
                                maxLength={2000}
                                placeholder="What can people expect?"
                                {...bind("description")}
                            />
                        </label>
                        <div className="ev-pair">
                            <label>
                                Starts
                                <input type="datetime-local" required {...bind("starts")} />
                            </label>
                            <label>
                                Ends
                                <input type="datetime-local" required {...bind("ends")} />
                            </label>
                        </div>
                        <div className="ev-pair">
                            <label>
                                Format
                                <span className="ev-icon">
                                    <Globe />
                                    <select {...bind("format")}>
                                        {formats.map((f) => (
                                            <option key={f}>{f}</option>
                                        ))}
                                    </select>
                                </span>
                            </label>
                            <label>
                                Time zone
                                <select {...bind("zone")}>
                                    {[...new Set([data.zone, ...zones])].map((z) => (
                                        <option key={z}>{z}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        <label>
                            {meetup ? "Location link" : "Registration link"}{" "}
                            <small>{meetup ? "Google Maps only · optional" : "Hackathons only"}</small>
                            <span className="ev-icon">
                                <Link2 />
                                <input
                                    type="url"
                                    maxLength={2048}
                                    required={!meetup}
                                    placeholder={
                                        meetup ? "https://maps.app.goo.gl/…" : "https://example.com/register"
                                    }
                                    {...bind("link")}
                                />
                            </span>
                        </label>
                        <Schedule items={data.schedule} change={(schedule) => patch({ schedule })} />
                    </fieldset>
                    <fieldset disabled={!!busy} className="ev-side">
                        <div className="ev-row">
                            <strong>Cover image</strong>
                            <small>1 image · 16:9</small>
                        </div>
                        <input
                            ref={picker}
                            hidden
                            aria-label="Upload cover image"
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => {
                                const image = e.target.files?.[0];
                                e.target.value = "";
                                if (!image) return;
                                if (
                                    image.size > coverLimit ||
                                    !["image/png", "image/jpeg", "image/webp"].includes(image.type)
                                )
                                    return warn("Choose a JPEG, PNG or WebP up to 5 MB.");
                                warn("");
                                select(image);
                            }}
                        />
                        <div className="ev-cover ev-picker">
                            {cover ? (
                                <>
                                    <img src={cover} alt="Event cover preview" />
                                    <div>
                                        <button
                                            type="button"
                                            className="ev-btn"
                                            onClick={() => picker.current.click()}
                                        >
                                            <Camera />
                                            Change
                                        </button>
                                        <button
                                            type="button"
                                            className="ev-btn"
                                            aria-label="Remove cover"
                                            onClick={() => {
                                                select(null);
                                                patch({ keepCover: false });
                                            }}
                                        >
                                            <Trash2 />
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <button type="button" onClick={() => picker.current.click()}>
                                    <ImagePlus />
                                    Choose a cover<small>JPEG, PNG or WebP · up to 5 MB</small>
                                </button>
                            )}
                        </div>
                        <h3>Hosted by</h3>
                        <Host host={host} />
                        {error && <p role="alert">{error}</p>}
                        <div className="ev-actions">
                            <button className="ev-btn ev-primary" disabled={!allowed}>
                                {busy === "publish" ? "Publishing…" : "Publish event"}
                                <ArrowRight />
                            </button>
                            <button
                                type="button"
                                className="ev-btn"
                                disabled={!allowed}
                                onClick={() => save("save")}
                            >
                                {busy === "save" ? "Saving…" : "Save draft"}
                            </button>
                        </div>
                    </fieldset>
                </form>
            )}
            {draft && (
                <button
                    type="button"
                    className="ev-inline ev-delete"
                    disabled={!!busy}
                    onClick={() => save("discard")}
                >
                    <Trash2 />
                    Delete draft
                </button>
            )}
        </>
    );
}
