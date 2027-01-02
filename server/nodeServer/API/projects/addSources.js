import { postLevel, maxLevel, policyMessage } from "../../Controllers/src/services/audience.js";
import { indexLanguages } from "./languageIndex.js";
import { contribute } from "../getUsers/userInfo/contributions.js";
import { readSource, removeOldSources, writeTree } from "./sourceTree.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { lookup } from "./repository.js";
import { asText, fileInfo, FILE_BYTES, manifest, MAX_FILES, preferredReadme, problem, textField, TOTAL_BYTES, validateFile, validateTree } from "./files.js";

export async function addSources(req, res) {
    const sources = req.files.source || [];
    let paths, versions;
    try {
        paths = JSON.parse(req.body.paths);
        versions = req.body.versions ? JSON.parse(req.body.versions) : sources.map(() => null);
    } catch { throw problem(400, "Invalid file manifest."); }
    if (!sources.length || !Array.isArray(paths) || paths.length !== sources.length ||
        !Array.isArray(versions) || versions.length !== sources.length) throw problem(400, "Choose files to add.");
    if (versions.some(value => value !== null && (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)))) {
        throw problem(400, "Invalid file version.");
    }
    const files = sources.map((source, i) => {
        validateFile(paths[i], source.buffer);
        return fileInfo(paths[i], source.buffer);
    });
    validateTree(files);
    await updateSources(req, files, versions, sources.map(source => source.buffer));
    res.status(201).json({ saved: files.length });
}

export async function updateSources(req, files, versions, buffers, { replace = false, textOnly = false } = {}) {
    const id = req.params.id, viewer = req.authData.user_id;
    const changes = new Map(files.map((file, i) => [file.path, buffers[i]]));
    let storageId, previous, saved, committed = false;
    try {
        await withTransaction(database, async connection => {
            const project = await lookup(id, viewer, connection, " FOR UPDATE");
            if (project.owner_id !== viewer || project.github_repo) throw problem(403, "Only the owner can edit uploaded source files.");
            storageId = project.storage_id;
            previous = project.files;
            const tree = new Map(previous.map(file => [file.path, file]));
            for (const [i, file] of files.entries()) {
                const prior = tree.get(file.path);
                if (replace && !prior) throw problem(404, "File unavailable.");
                if ((prior?.version ?? null) !== versions[i]) throw problem(409, "The source changed. Refresh before saving.");
                if (textOnly && asText(await readSource(storageId, prior)) === null) throw problem(400, "Only text files can be edited.");
                tree.set(file.path, file);
            }
            const merged = [...tree.values()];
            if (merged.length > MAX_FILES || merged.reduce((sum, f) => sum + f.size, 0) > TOTAL_BYTES) throw problem(413, "Project exceeds the source limits.");
            const doc = preferredReadme(merged);
            let readme = project.readme;
            if (doc && changes.has(doc.path)) readme = textField(asText(changes.get(doc.path)), FILE_BYTES, "README", false);
            else if (!doc && preferredReadme(previous)) readme = "";
            if (readme !== project.readme) {
                const level = postLevel(project.title + "\n" + project.summary, null, readme);
                if (level > maxLevel()) throw problem(422, policyMessage);
                await connection.execute("UPDATE posts SET safety_level=? WHERE post_id=?", [level,id]);
            }
            saved = await writeTree(storageId, merged, changes);
            if (files.some((file, i) => file.version !== versions[i])) {
                await contribute(connection, viewer, "edit", project.post_id, saved[0].tree);
            }
            await connection.execute("UPDATE projects SET files=?,readme=?,updated_at=CURRENT_TIMESTAMP(3) WHERE post_id=?",
                [JSON.stringify(saved), readme, project.post_id]);
            await indexLanguages(connection, project.post_id, saved);
        });
        committed = true;
    } finally {
        // A failed commit acknowledgement can still mean the new tree is live.
        if (saved) await withTransaction(database, async connection => {
            const [[row]] = await connection.execute("SELECT files FROM projects WHERE post_id=? AND storage_id=? FOR UPDATE", [id, storageId]);
            if (row) await removeOldSources(storageId, committed ? previous : saved, manifest(row.files));
        }).catch(error => console.error("Project source cleanup", error.code || error.name));
    }
}
