import { postLevel, maxLevel, policyMessage } from "../../Controllers/src/services/audience.js";
import { indexLanguages } from "./languageIndex.js";
import { syncMentions } from "../Notification/events.js";
import { mentions, mentionLimit, mentionError } from "../../../shared/mentions.js";
import { contribute } from "../getUsers/userInfo/contributions.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { discard, manifest, problem } from "./files.js";

export const projectAccess = () => `p.safety_level <= ${maxLevel()} AND p.post_moment='project' AND pr.owner_id=p.user_id
    AND (p.status IN ('published','publiced') OR (p.user_id=? AND p.status<>'hidden'))`;

export async function checkProjectOwner(id, viewer) {
    const [[row]] = await database.execute(`SELECT pr.owner_id FROM projects pr JOIN posts p ON p.post_id=pr.post_id
        WHERE pr.post_id=? AND ${projectAccess()}`, [id, viewer]);
    if (!row) throw problem(404, "Project unavailable.");
    if (row.owner_id !== viewer) throw problem(403, "Only the project owner can make changes.");
}

const selectProject = () => `SELECT pr.*, p.user_id, p.status, u.username, p.created_at AS published_at,
    EXISTS(SELECT 1 FROM roles ur WHERE ur.user_id=u.user_id AND ur.role_name='verified') AS verified, p.moderationLevel, p.totalViews, p.totalComment,
    CASE WHEN p.likeCount THEN p.totalLike END AS totalLike,
    (SELECT COUNT(*) FROM projects f WHERE f.forked_from = p.post_id) AS forks
    FROM projects pr JOIN posts p ON p.post_id=pr.post_id JOIN users u ON u.user_id=p.user_id
    WHERE p.post_id=? AND ${projectAccess()}`;
export async function lookup(id, viewer, connection = database, lock = "") {
    const [[row]] = await connection.execute(selectProject() + lock, [id, viewer]);
    if (!row) throw problem(404, "Project unavailable.");
    row.files = manifest(row.files);
    return row;
}
function thumbnailURL(id) { return "/myServer/projects/" + id + "/thumbnail"; }
export async function insertProject(connection, id, viewer, project) {
    const caption = project.title + "\n" + project.summary;
    const level = postLevel(caption, null, project.readme);
    if (level > maxLevel()) throw problem(422, policyMessage);
    if (mentions(caption).length > mentionLimit) throw problem(400, mentionError);
    await connection.execute(`INSERT INTO posts (post_id,user_id,images_url,caption,moderationLevel,safety_level,post_moment)
        VALUES (?,?,?,?,?,?,'project')`, [id, viewer, JSON.stringify(project.has_thumbnail ? [thumbnailURL(id)] : []),
        project.title + "\n" + project.summary, project.moderationLevel || 0, level]);
    await connection.execute(`INSERT INTO projects
        (post_id,owner_id,storage_id,title,summary,readme,licence,github_repo,files,has_thumbnail,forked_from)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [id, viewer, project.storage_id, project.title, project.summary, project.readme, project.licence,
        project.github_repo, JSON.stringify(project.files), project.has_thumbnail, project.forked_from || null]);
    await indexLanguages(connection, id, project.files);
    if (!project.forked_from) await syncMentions(connection, viewer, id, caption);
    await contribute(connection, viewer, "project", id);
    await connection.execute("INSERT INTO project_contributors(post_id,user_id) VALUES (?,?)", [id, viewer]);
}
// Each attempt owns a separate directory. A lost commit response must never delete published files.
export async function cleanupAttempt(storageId) {
    const [[found]] = await database.execute("SELECT post_id FROM projects WHERE storage_id=? LIMIT 1", [storageId]);
    if (!found) await discard(storageId);
}
