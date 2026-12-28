import { mentions, mentionLimit, mentionError } from "../../../shared/mentions.js";
import { trackProgress } from "../Achievement/progress.js";
import { writeTree } from "./sourceTree.js";
import { parseRelease } from "./releaseAsset.js";
import { saveRelease, storeRelease } from "./releases.js";
import sharp from "sharp";
import { nanoid } from "nanoid";
import { createHash } from "node:crypto";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { isZip, asText, createDirectory, fileInfo, FILE_BYTES, MAX_FILES, problem, preferredReadme, repoSlug, store, textField, TOTAL_BYTES, validateFile, validateTree } from "./files.js";
import { cleanupAttempt, insertProject } from "./repository.js";

export async function publishProject(req, res) {
    const body = req.body, viewer = req.authData.user_id;
    const key = textField(req.get("Idempotency-Key"), 80, "publish request ID");
    const id = createHash("sha256").update(JSON.stringify(["project", viewer, key])).digest("base64url").slice(0, 21);
    const [[published]] = await database.execute("SELECT post_id FROM projects WHERE post_id=? AND owner_id=?", [id, viewer]);
    if (published) return res.json({ post_id: id });
    const title = textField(body.title, 140, "project title"), summary = textField(body.summary, 160, "description");
    if (mentions(title + "\n" + summary).length > mentionLimit) throw problem(400, mentionError);
    const repo = repoSlug(body.repo), licence = textField(body.licence || "", 100, "licence", false);
    let readme = textField(body.readme || "", 128 * 1024, "README", false);
    if (!/^[0-4]$/.test(body.moderationLevel ?? "0")) throw problem(400, "Invalid moderation level.");
    const moderationLevel = Number(body.moderationLevel ?? 0);
    let paths;
    try { paths = JSON.parse(body.paths || "[]"); } catch { throw problem(400, "Invalid file manifest."); }
    const sources = req.files.source || [], thumb = req.files.thumbnail?.[0];
    if (!Array.isArray(paths) || paths.length !== sources.length || (repo ? sources.length > 0 : !sources.length))
        throw problem(400, "Choose uploaded files or one GitHub repository.");
    const releaseFile = req.files.release?.[0];
    const release = parseRelease(body, releaseFile);
    const files = sources.map((file, i) => { validateFile(paths[i], file.buffer); return fileInfo(paths[i], file.buffer); });
    if (files.reduce((sum, f) => sum + f.size, thumb?.size || 0) > TOTAL_BYTES) throw problem(413, "Project exceeds 20 MiB.");
    const rootReadme = files.indexOf(preferredReadme(files));
    if (!repo && rootReadme >= 0 && !readme) readme = textField(asText(sources[rootReadme].buffer), FILE_BYTES, "README", false);

    if (!repo && readme) {
        const bytes = Buffer.from(readme);
        validateFile("README.md", bytes);
        if (rootReadme >= 0) { sources[rootReadme].buffer = bytes; files[rootReadme] = fileInfo(files[rootReadme].path, bytes); }
        else { sources.push({ buffer: bytes }); files.push(fileInfo("README.md", bytes)); }
    }
    if (files.length > MAX_FILES || files.reduce((n, f) => n + f.size, thumb?.size || 0) > TOTAL_BYTES) throw problem(413, "Project exceeds the file count or size limit.");
    validateTree(files);
    let cover;
    if (thumb) {
        if (thumb.size > 5_000_000) throw problem(413, "Choose a cover up to 5 MB.");
        if (isZip(thumb.originalname, thumb.buffer)) throw problem(400, "Choose an image for the cover.");
        try {
            const image = sharp(thumb.buffer, { limitInputPixels: 16 * 1024 * 1024 });
            if (!["jpeg", "png", "webp"].includes((await image.metadata()).format)) throw new Error();
            cover = await image.rotate().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
        } catch { throw problem(400, "Choose a valid PNG, JPEG, or WebP thumbnail."); }
    }
    const storageId = nanoid();
    if (files.length || cover || releaseFile) await createDirectory(storageId);
    try {
        const saved = await writeTree(storageId, files, new Map(files.map((file, i) => [file.path, sources[i].buffer])));
        if (cover) await store(storageId, "thumbnail.webp", cover);
        await storeRelease(storageId, release, releaseFile);
        await withTransaction(database, async c => {
            await insertProject(c, id, viewer, {
                storage_id: storageId, title, summary, licence, readme,
                moderationLevel, github_repo: repo, files: saved, has_thumbnail: Boolean(cover)
            });
            if (release) await saveRelease(c, id, release);
            await trackProgress(c, viewer, { launches: 1 });
        });
    } catch (error) {
        await cleanupAttempt(storageId);
        if (error.code === "ER_DUP_ENTRY" && (await database.execute("SELECT post_id FROM projects WHERE post_id=? AND owner_id=?", [id, viewer]))[0].length) return res.json({ post_id: id });
        throw error;
    }
    res.status(201).json({ post_id: id });
}
