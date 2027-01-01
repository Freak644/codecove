import { eventLink, formats, instant } from "../../../shared/events.js";
import sharp from "sharp";

export class EventError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

function check(ok, message = "Invalid event data.") {
    if (!ok) throw new EventError(message);
}

function shape(value, keys) {
    check(
        value &&
            typeof value === "object" &&
            !Array.isArray(value) &&
            Object.keys(value).length === keys.length &&
            keys.every((key) => Object.hasOwn(value, key)),
    );
}

function text(value, max) {
    check(
        typeof value === "string" &&
            value.isWellFormed() &&
            [...value].length <= max &&
            !/[\p{Bidi_Control}\p{Cc}]/u.test(value.replace(/[\r\n\t]/g, "")),
    );
    return value.trim();
}

export function validateEvent(data, now = Date.now()) {
    shape(data, [
        "kind",
        "title",
        "description",
        "format",
        "zone",
        "starts",
        "ends",
        "link",
        "schedule",
        "publish",
        "revision",
        "keepCover",
    ]);
    const { kind, format, publish, revision, keepCover } = data;
    check(["meetup", "hackathon"].includes(kind) && formats.includes(format));
    check(
        typeof publish === "boolean" &&
            typeof keepCover === "boolean" &&
            Number.isSafeInteger(revision) &&
            revision >= 0 &&
            revision < 4294967295,
    );
    const title = text(data.title, 100);
    const description = text(data.description, 2000);
    const zone = text(data.zone, 80);
    check(zone === "UTC" || /^[A-Za-z_]+\/[\w+/-]+$/.test(zone), "Choose a time zone.");
    try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
    } catch {
        throw new EventError("Unknown time zone.");
    }
    function date(value) {
        const local = text(value, 16);
        try {
            return instant(local, zone);
        } catch (err) {
            throw new EventError(err.message);
        }
    }
    const starts = date(data.starts),
        ends = date(data.ends);
    check(!starts || !ends || ends > starts, "The event must end after it starts.");
    const raw = text(data.link, 2048);
    const link = eventLink(raw, kind)?.href || "";
    check(
        !raw || link,
        kind === "meetup" ? "Use a Google Maps location link." : "Use an HTTPS registration link.",
    );
    if (publish) {
        check(title && description && starts && ends, "Complete the title, description and dates.");
        check(starts > now, "The event must start in the future.");
        check(link || kind === "meetup", "Enter a registration link.");
    }
    check(Array.isArray(data.schedule) && data.schedule.length <= 12);
    let previous = starts;
    const schedule = data.schedule.map((item) => {
        shape(item, ["at", "label"]);
        const at = date(item.at),
            label = text(item.label, 80);
        check(
            at && label && (!previous || at >= previous) && (!ends || at <= ends),
            "Complete the schedule in time order within the event.",
        );
        previous = at;
        return { at, label };
    });
    for (const part of [title, description, ...schedule.map((item) => item.label)]) {
        // These fields are rendered as plain text. Keep framework names such as Node.js usable.
        const plain = part.normalize("NFKC").replace(/[\u200b-\u200d]/g, "");
        check(
            !/(?:[a-z]+:\/\/|www\.|\b[\w-]+\.(?!js\b)[a-z]{2,}\b)/i.test(plain),
            "Put links in the dedicated link field only.",
        );
    }
    return {
        kind,
        title,
        description,
        zone,
        format,
        starts,
        ends,
        link,
        schedule,
        publish,
        revision,
        keepCover,
    };
}

export async function cleanCover(buffer) {
    try {
        const image = sharp(buffer, { limitInputPixels: 24000000, failOn: "warning" });
        const meta = await image.metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format) || meta.pages > 1) throw Error();
        return await image.rotate().resize(1440, 810, { fit: "cover" }).webp({ quality: 84 }).toBuffer();
    } catch {
        throw new EventError("Use a valid, still JPEG, PNG or WebP cover up to 24 megapixels.");
    }
}
