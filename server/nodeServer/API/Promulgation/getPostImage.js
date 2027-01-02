import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { database } from "../../Controllers/myConnectionFile.js";
import { mediaCurrent, mediaTag } from "../../Controllers/src/middleware/media.js";
import { visiblePublicPost } from "../usersPOSTAPIs/postAccess.js";
import { cloudinary } from "./cloudinary.js";
import { legacyImage, mediaPrefix } from "./mediaUrls.js";

const formats = new Set(["image/webp", "image/jpeg", "image/png", "image/gif", "image/avif"]);

export async function getPostImage(req, res) {
    const { id, attempt, index } = req.params;
    const validId = /^(?:[\w-]{21}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(id);
    if (!validId || !/^(?:legacy|[\w-]{21})$/.test(attempt) || !/^[0-4]$/.test(index)) {
        return res.status(400).json({ err: "Invalid post image." });
    }
    const [[row]] = await database.execute(
        "SELECT p.images_url FROM posts p JOIN users u ON u.user_id=p.user_id WHERE p.post_id=? AND " + visiblePublicPost(),
        [id]);
    const images = typeof row?.images_url === "string" ? JSON.parse(row.images_url) : row?.images_url;
    const stored = images?.[index];
    const publicId = "posts/" + id + "/" + attempt + "/" + index;
    const legacy = attempt === "legacy";
    if (legacy ? !legacyImage(stored) : stored !== mediaPrefix + publicId) {
        return res.status(404).json({ err: "Image unavailable." });
    }
    if (mediaCurrent(req, res, mediaTag("post", id, stored))) return;

    // Signed provider URLs stay inside the origin. Never forward cookies or redirects.
    try {
        const url = legacy ? stored : cloudinary.url(publicId + ".webp", {
            type: "authenticated", secure: true, sign_url: true,
        });
        const signal = AbortSignal.timeout(12000);
        const image = await fetch(url, { redirect: "error", signal });
        const type = image.headers.get("content-type")?.split(";")[0];
        if (image.status !== 200 || !formats.has(type) || !image.body) {
            console.warn("Post media upstream rejected", {
                legacy, status:image.status, supported:formats.has(type), body:Boolean(image.body),
            });
            await image.body?.cancel();
            return res.status(502).json({ err: "Image temporarily unavailable." });
        }
        res.type(type);
        await pipeline(Readable.fromWeb(image.body), res, { signal });
    } catch (error) {
        if (!res.destroyed) console.warn("Post media upstream failure", {
            legacy, timeout:error.name === "TimeoutError", streaming:res.headersSent,
        });
        if (!res.headersSent && !res.destroyed) res.status(502).json({ err: "Image temporarily unavailable." });
        else res.destroy();
    }
}
