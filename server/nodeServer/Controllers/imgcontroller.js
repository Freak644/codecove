import { getAvatarPath } from "../utils/getImagePath.js";
import { getTheCache } from "./src/services/finalImageCache.js";

export async function getAvatar(req, res) {
    const userId = req.params.id;
    const { size, v } = req.query;
    if (!/^[\w-]{1,36}$/.test(userId) ||
        (size !== undefined && (typeof size !== "string" || !/^[1-9]\d{0,3}$/.test(size)))) {
        return res.status(400).json({ err: "Invalid avatar request." });
    }

    try {
        const { filePath } = getAvatarPath(userId);
        const image = await getTheCache(filePath, Number(size ?? 80));
        // Only a URL for this exact revision can be cached without revalidation.
        res.set("Cache-Control", v === image.version ? "public, max-age=31536000, immutable" : "public, no-cache");
        res.set("ETag", `"${image.version}-${image.size}"`);
        return res.type("image/webp").send(image.data);
    } catch (error) {
        res.set("Cache-Control", "no-store");
        if (error.code === "ENOENT") return res.status(404).json({ err: "Image not found." });
        return res.status(503).json({ err: "Avatar temporarily unavailable." });
    }
}
