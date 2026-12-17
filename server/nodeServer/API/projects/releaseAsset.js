import { nanoid } from "nanoid";
import { isZip, problem, textField } from "./files.js";

export const RELEASE_BYTES = 20_000_000;

export const RELEASE_LIMIT_MESSAGE = "Release files over 20 MB require an external download. Paste an HTTPS link.";

export function parseRelease(body, file) {
    const version = textField(body.releaseVersion || "", 80, "release version", false);
    const notes = textField(body.releaseNotes || "", 500, "release notes", false);
    const link = textField(body.releaseUrl || "", 2048, "release URL", false);
    if (!version && !notes && !file && !link) return null;
    if (!version || Boolean(file) === Boolean(link)) throw problem(400, "Enter a release version and choose one file or external link.");
    let url = null;
    if (link) {
        if (!/^https:\/\/[^/]/i.test(link) || /[\s\\]/.test(link)) throw problem(400, "Use an HTTPS download link.");
        try { url = new URL(link); } catch { throw problem(400, "Invalid release URL."); }
        if (url.protocol !== "https:" || url.username || url.password) throw problem(400, "Use an HTTPS download link.");
    }
    if (file && file.size > RELEASE_BYTES) throw problem(413, RELEASE_LIMIT_MESSAGE);
    if (file && !file.size) throw problem(400, "Choose a non-empty release file.");
    if (file && isZip(file.originalname, file.buffer)) throw problem(400, "Use an external download link for ZIP releases.");
    const name = file?.originalname || null;
    if (name && (name.length > 255 || /[\\/\x00-\x1f\x7f]/.test(name))) throw problem(400, "Invalid release filename.");
    return { id: nanoid(), version, notes, url: url?.href || null, name, size: file?.size || null };
}

