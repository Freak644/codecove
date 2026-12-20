import { fileTypeFromBuffer } from "file-type";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { asText, problem, validatePath } from "./files.js";
import { lookup } from "./repository.js";
import { readSource } from "./sourceTree.js";
import { mediaCurrent, mediaTag } from "../../Controllers/src/middleware/media.js";

export async function getFile(req, res) {
    const requested = validatePath(req.query.path);
    const { file, bytes, tag } = await withTransaction(database, async connection => {
        const row = await lookup(req.params.id, req.authData.user_id, connection, " FOR SHARE");
        const file = row.files.find(f => f.path === requested);
        if (!file) throw problem(404, "File unavailable.");
        const mode = req.query.image === "1" ? "image" : req.query.download === "1" ? "download" : "text";
        const tag = mediaTag("source", row.storage_id, file.path, file.version, mode);
        if (req.get("If-None-Match") === tag) return { tag };
        return { file, tag, bytes: await readSource(row.storage_id, file) };
    });
    if (mediaCurrent(req, res, tag)) return;
    if (req.query.image === "1") {
        const type = await fileTypeFromBuffer(bytes).catch(() => null);
        if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type?.mime)) throw problem(415, "Unsupported README image.");
        return res.type(type.mime).set("X-Content-Type-Options", "nosniff").send(bytes);
    }
    if (req.query.download === "1") return res.attachment(file.path.split("/").at(-1)).type("application/octet-stream")
        .set("X-Content-Type-Options", "nosniff").send(bytes);
    res.json({ text: asText(bytes), version: file.version });
}
