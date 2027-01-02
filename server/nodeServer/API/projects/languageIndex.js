import { projectLanguages } from "../../../shared/projectLanguages.js";
import { fileLanguage, manifest } from "./files.js";

const supported = new Set(projectLanguages);

// Always derive badges from the server manifest, never a project caption or a
// submitted language field. Called inside the transaction that writes the tree.
function totals(id, files) {
    const sizes = new Map();
    for (const file of manifest(files) || []) {
        if (typeof file?.path !== "string" || !Number.isSafeInteger(file.size) || file.size <= 0) continue;
        const name = fileLanguage(file.path);
        if (supported.has(name)) sizes.set(name, (sizes.get(name) || 0) + file.size);
    }
    return [...sizes].map(([name, bytes]) => [id, name, bytes]);
}

async function replace(connection, ids, rows) {
    await connection.query("DELETE FROM project_languages WHERE post_id IN (?)", [ids]);
    if (rows.length)
        await connection.query("INSERT INTO project_languages (post_id, language, bytes) VALUES ?", [rows]);
}

export function indexLanguages(connection, id, files) {
    return replace(connection, [id], totals(id, files));
}

// Lock just one batch of manifests at a time so a concurrent edit cannot
// be overwritten by an older snapshot. Safe to rerun after interruption.
export async function backfillLanguages(connection) {
    let after = "";
    for (;;) {
        await connection.beginTransaction();
        try {
            const [projects] = await connection.execute(
                "SELECT post_id,files FROM projects WHERE post_id>? ORDER BY post_id LIMIT 100 FOR UPDATE",
                [after],
            );
            if (projects.length) {
                const rows = projects.flatMap((project) => totals(project.post_id, project.files));
                await replace(
                    connection,
                    projects.map((p) => p.post_id),
                    rows,
                );
                after = projects.at(-1).post_id;
            }
            await connection.commit();
            if (projects.length < 100) return;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    }
}
