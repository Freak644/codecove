import { updateSources } from "./addSources.js";
import { fileInfo, FILE_BYTES, problem, validateFile } from "./files.js";

export async function updateFile(req, res) {
    const replacing = req.is("multipart/form-data");
    const { path, text, version } = req.body || {};
    if (typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version)) throw problem(400, "Invalid file version.");
    if (!replacing && (typeof text !== "string" || text.includes("\0") || Buffer.byteLength(text) > FILE_BYTES)) throw problem(400, "Invalid text file.");
    const bytes = replacing ? req.files.source?.[0]?.buffer : Buffer.from(text);
    if (!bytes) throw problem(400, "Choose a replacement file.");
    validateFile(path, bytes);
    const updated = fileInfo(path, bytes);
    await updateSources(req, [updated], [version], [bytes], { replace: true, textOnly: !replacing });
    res.json({ version: updated.version });
}
