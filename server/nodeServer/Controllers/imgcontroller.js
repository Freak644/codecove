import {database} from "./myConnectionFile.js";
import { getAvatarPath } from "../utils/getImagePath.js";
import { avatarSize, getTheCache, revision } from "./src/services/finalImageCache.js";
import { mediaCurrent, mediaTag } from "./src/middleware/media.js";

// Only for the login activity and merge flows, after verifying their respective
// credentials. A signed-out user gets one small preview, never general access.
export async function accountPreview(avatar) {
    const match = /^\/myServer\/avatar\/([\w-]{1,36})(?:\?.*)?$/.exec(avatar);
    if (!match) return avatar;
    try {
        const { data } = await getTheCache(getAvatarPath(match[1]).filePath, 80);
        return "data:image/webp;base64," + data.toString("base64");
    } catch {
        return "";
    }
}

export async function getAvatar(req, res) {
    const userId = req.params.id;
    const { size } = req.query;
    if (!/^[\w-]{1,36}$/.test(userId) ||
        (size !== undefined && (typeof size !== "string" || !/^[1-9]\d{0,3}$/.test(size)))) {
        return res.status(400).json({ err: "Invalid avatar request." });
    }

    try {
        if(process.env.SAFETY_SOCKET && (await database.execute("SELECT 1 FROM account_effects WHERE target=? AND scope='profile' AND effect='hide' AND active=1 LIMIT 1",[userId]))[0].length)return res.sendStatus(404);
        const { filePath } = getAvatarPath(userId);
        const pixels = avatarSize(Number(size ?? 80));
        const tag = version => mediaTag("avatar", userId, pixels, version);
        if (req.get("If-None-Match") && mediaCurrent(req, res, tag(await revision(filePath)))) return;
        const image = await getTheCache(filePath, pixels);
        if (mediaCurrent(req, res, tag(image.version))) return;
        return res.type("image/webp").send(image.data);
    } catch (error) {
        res.set("Cache-Control", "no-store");
        if (error.code === "ENOENT") return res.status(404).json({ err: "Image not found." });
        return res.status(503).json({ err: "Avatar temporarily unavailable." });
    }
}
