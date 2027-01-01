import { contribute } from "../getUsers/userInfo/contributions.js";
import { mkdir, open } from "node:fs/promises";
import { parseRelease } from "./releaseAsset.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { assetPath, directory, manifest, problem, removeVersion, store } from "./files.js";
import { lookup } from "./repository.js";
import { mediaCurrent, mediaTag } from "../../Controllers/src/middleware/media.js";

const key = release => "release-" + release.id;

export async function getRelease(connection, postId) {
    if (process.env.SAFETY_SOCKET) {
        const [[hidden]]=await connection.execute("SELECT 1 FROM account_effects WHERE target=? AND scope='release' AND effect='hide' AND active=1 LIMIT 1",[postId]);
        if (hidden) return null;
    }
    const [[row]] = await connection.execute("SELECT asset FROM project_releases WHERE post_id=?", [postId]);
    return row ? manifest(row.asset) : null;
}
export async function saveRelease(connection, postId, release) {
    await connection.execute("INSERT INTO project_releases(post_id,asset) VALUES (?,?) ON DUPLICATE KEY UPDATE asset=?",
        [postId, JSON.stringify(release), JSON.stringify(release)]);
}
export async function storeRelease(storageId, release, file) {
    if (!file) return;
    await mkdir(directory(storageId), { recursive: true, mode: 0o700 });
    await store(storageId, key(release), file.buffer);
}

export async function updateRelease(req, res) {
    const file = req.files.release?.[0];
    const release = parseRelease(req.body, file);
    if (!release) throw problem(400, "Choose a release to publish.");
    const id = req.params.id;
    let storageId, old, committed = false;
    try {
        await withTransaction(database, async connection => {
            const project = await lookup(id, req.authData.user_id, connection, " FOR UPDATE");
            if (project.owner_id !== req.authData.user_id) throw problem(403, "Only the project owner can update a release.");
            if (process.env.SAFETY_SOCKET && (await connection.execute("SELECT 1 FROM account_effects WHERE target=? AND scope='release' AND effect='hide' AND active=1 LIMIT 1 FOR SHARE",[id]))[0].length) throw problem(403,"Release is unavailable.");
            old = await getRelease(connection, id);
            if ((old?.id || "") !== (req.body.previous || "")) throw problem(409, "The release changed. Refresh before replacing it.");
            storageId = project.storage_id;
            await storeRelease(storageId, release, file);
            await saveRelease(connection, id, release);
            await contribute(connection, project.owner_id, "release", project.post_id, release.id);
            await connection.execute("UPDATE projects SET updated_at=CURRENT_TIMESTAMP(3) WHERE post_id=?", [id]);
        });
        committed = true;
    } finally {
        const unused = committed ? old : release;
        if (storageId && unused?.name) {
            // Verify the pointer after an uncertain commit before removing either file.
            await withTransaction(database, async connection => {
                await connection.execute("SELECT post_id FROM projects WHERE post_id=? FOR UPDATE", [id]);
                if ((await getRelease(connection, id))?.id !== unused.id) await removeVersion(storageId, key(unused));
            });
        }
    }
    res.json({ release });
}

export async function downloadRelease(req, res) {
    const { handle, release, tag } = await withTransaction(database, async connection => {
        const project = await lookup(req.params.id, req.authData.user_id, connection, " FOR SHARE");
        const release = await getRelease(connection, project.post_id);
        if (!release?.name) throw problem(404, "Release file unavailable.");
        const tag = mediaTag("release", project.storage_id, release.id);
        if (req.get("If-None-Match") === tag) return { tag };
        return { handle: await open(assetPath(project.storage_id, key(release)), "r"), release, tag };
    });
    if (mediaCurrent(req, res, tag)) return;
    const stream = handle.createReadStream();
    res.attachment(release.name).type("application/octet-stream").set("X-Content-Type-Options", "nosniff")
        .set("Content-Length", String(release.size));
    res.once("close", () => stream.destroy());
    stream.on("error", error => res.destroy(error)).pipe(res);
}
