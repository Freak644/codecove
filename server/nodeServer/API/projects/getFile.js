import { fileTypeFromBuffer } from "file-type";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { asText, problem, validatePath } from "./files.js";
import { lookup } from "./repository.js";
import { readSource } from "./sourceTree.js";

export async function getFile(req, res) {
    const requested = validatePath(req.query.path);
    const { file, bytes } = await withTransaction(database, async connection => {
        const row = await lookup(req.params.id, req.authData.user_id, connection, " FOR SHARE");
        const file = row.files.find(f => f.path === requested);
        if (!file) throw problem(404, "File unavailable.");
        return { file, bytes: await readSource(row.storage_id, file) };
    });
    if (req.query.image === "1") {
        const type = await fileTypeFromBuffer(bytes).catch(() => null);
        if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type?.mime)) throw problem(415, "Unsupported README image.");
        return res.type(type.mime).set("X-Content-Type-Options", "nosniff").send(bytes);
    }
    if (req.query.download === "1") return res.attachment(file.path.split("/").at(-1)).type("application/octet-stream")
        .set("X-Content-Type-Options", "nosniff").send(bytes);
    res.json({ text: asText(bytes), version: file.version });
}
