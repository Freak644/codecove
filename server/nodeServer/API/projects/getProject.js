import { database } from "../../Controllers/myConnectionFile.js";
import { load, problem } from "./files.js";
import { mediaCurrent, mediaTag } from "../../Controllers/src/middleware/media.js";
import { getRelease } from "./releases.js";
import { lookup, projectAccess } from "./repository.js";
import { issueWatchReceipt } from "./watchReceipt.js";

export async function getProject(req, res) {
    const viewer = req.authData.user_id, row = await lookup(req.params.id, viewer);
    const [contributors] = await database.execute(`SELECT u.username, u.avatar FROM project_contributors c JOIN users u ON c.user_id=u.user_id
        WHERE c.post_id=? ORDER BY u.username`, [row.post_id]);
    const { storage_id, status, ...project } = row;
    project.files = project.files.map(({ tree, ...file }) => file);
    res.json({ ...project, release: await getRelease(database, row.post_id), watchReceipt: issueWatchReceipt(req.authData, row.post_id), canEdit: row.owner_id === viewer, contributors });
}

export async function getThumbnail(req, res) {
    const viewer = req.authData.user_id;
    const [[row]] = await database.execute(`SELECT pr.storage_id FROM projects pr JOIN posts p ON p.post_id=pr.post_id
        WHERE pr.post_id=? AND pr.has_thumbnail=1 AND ${projectAccess()}`, [req.params.id, viewer]);
    if (!row) throw problem(404, "Thumbnail unavailable.");
    if (mediaCurrent(req, res, mediaTag("thumbnail", row.storage_id))) return;
    res.type("webp").send(await load(row.storage_id, "thumbnail.webp"));
}
