import { nanoid } from "nanoid";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { cloneFile, createDirectory, problem } from "./files.js";
import { cleanupAttempt, insertProject, lookup } from "./repository.js";
import { writeTree } from "./sourceTree.js";

export async function forkProject(req, res) {
    const viewer = req.authData.user_id, source = req.params.id;
    const id = nanoid(), storageId = nanoid();
    let created = false;
    try {
        const forkId = await withTransaction(database, async c => {
            const row = await lookup(source, viewer, c, " FOR UPDATE");
            if (!["public", "1"].includes(row.visibility) || !["published", "publiced"].includes(row.status)) throw problem(403, "Only public projects can be forked.");
            const [[existing]] = await c.execute("SELECT post_id FROM projects WHERE forked_from=? AND owner_id=?", [source, viewer]);
            if (existing) return existing.post_id;
            if (row.github_repo) throw problem(400, "Fork this repository on GitHub.");
            await createDirectory(storageId); created = true;
            const files = await writeTree(storageId, row.files, new Map(), row.storage_id);
            if (row.has_thumbnail) await cloneFile(row.storage_id, storageId, "thumbnail.webp");
            await insertProject(c, id, viewer, { ...row, files, storage_id: storageId, forked_from: source });
            await c.execute(`INSERT INTO project_contributors(post_id,user_id)
                SELECT ?,user_id FROM project_contributors WHERE post_id=? AND user_id<>?`, [id, source, viewer]);
            return id;
        });
        res.json({ post_id: forkId });
    } catch (error) { if (created) await cleanupAttempt(storageId); throw error; }
}
