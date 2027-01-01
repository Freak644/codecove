import axios from "axios";
import { useEffect, useState } from "react";

export const api = "/myServer/events";
export const coverPath = (event) => api + "/" + event.event_id + "/cover?v=" + event.revision;
export const errorMessage = (err) => err.response?.data?.err || "Couldn't reach Events. Please try again.";

export function useEventData(path) {
    const [state, set] = useState({});
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!path) return;
        const controller = new AbortController();
        axios
            .get(api + path, { signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) set({ path, data });
            })
            .catch((err) => {
                if (!controller.signal.aborted) set({ path, error: errorMessage(err) });
            });
        return () => controller.abort();
    }, [path, attempt]);
    return {
        ...(state.path === path ? state : {}),
        retry: () => {
            set({});
            retry((n) => n + 1);
        },
    };
}

export function date(
    ms,
    timeZone,
    options = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
) {
    return new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(ms);
}

export function calendar(event) {
    const escape = (value) => value.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
    const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//EchoNexy//Events//EN",
        "BEGIN:VEVENT",
        "UID:" + event.event_id + "@echonexy",
        "DTSTAMP:" + utc(Date.now()),
        "DTSTART:" + utc(event.starts),
        "DTEND:" + utc(event.ends),
        "SUMMARY:" + escape(event.title),
        "DESCRIPTION:" + escape(event.description),
        "LOCATION:" + escape((event.kind === "meetup" && event.link) || event.format),
        "URL:" + location.href.split(/[?#]/)[0],
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ];
    const encoder = new TextEncoder();
    const content = lines
        .map((line) => {
            let size = 0,
                result = "";
            for (const c of line) {
                const bytes = encoder.encode(c).length;
                if (size + bytes > 75) {
                    result += "\r\n ";
                    size = 1;
                }
                result += c;
                size += bytes;
            }
            return result;
        })
        .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
    a.download = "echonexy-event.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
