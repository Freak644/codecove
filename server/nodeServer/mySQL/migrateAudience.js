import { eventLevel, postLevel, safetyLevel } from "../Controllers/src/services/audience.js";

const json = (value) => (typeof value === "string" ? JSON.parse(value) : value);
const tables = [
    {
        table: "posts",
        key: "post_id",
        fields: "t.caption, d.title, d.description, a.content, pr.readme",
        joins: `LEFT JOIN article_documents d ON d.post_id=t.post_id
            LEFT JOIN article_content a ON a.post_id=t.post_id
            LEFT JOIN projects pr ON pr.post_id=t.post_id`,
        classify: (row) => postLevel(row.caption, { ...row, blocks: json(row.content) }, row.readme),
    },
    { table: "comments", key: "commentID", fields: "t.comment", classify: (row) => safetyLevel(row.comment) },
    {
        table: "events",
        key: "event_id",
        fields: "t.title,t.description,t.schedule",
        classify: (row) => eventLevel({ ...row, schedule: json(row.schedule) }),
    },
];

// Older installations are upgraded with writers paused. Null rows stay hidden until
// classified. Restarting a failed run skips rows already processed.
export async function migrateAudience(connection) {
    for (const { table, key, fields, joins = "", classify } of tables) {
        const [columns] = await connection.query(`SHOW COLUMNS FROM ${table} LIKE 'safety_level'`);
        if (!columns.length)
            await connection.query(`ALTER TABLE ${table} ADD COLUMN safety_level TINYINT UNSIGNED NULL`);
        else if (columns[0].Null === "NO") continue;
        let after = "";
        for (;;) {
            const [rows] = await connection.execute(
                `SELECT t.${key} id,${fields} FROM ${table} t ${joins}
                WHERE t.${key}>? AND t.safety_level IS NULL ORDER BY t.${key} LIMIT 100`,
                [after],
            );
            if (!rows.length) break;
            const batches = [[], [], []];
            for (const row of rows) batches[classify(row)].push(row.id);
            for (const [level, ids] of batches.entries()) {
                if (ids.length)
                    await connection.query(
                        `UPDATE ${table} SET safety_level=?${table === "events" ? ",updated_at=updated_at" : ""} WHERE safety_level IS NULL AND ${key} IN (?)`,
                        [level, ids],
                    );
            }
            after = rows.at(-1).id;
        }
        await connection.query(
            `ALTER TABLE ${table} MODIFY safety_level TINYINT UNSIGNED NOT NULL DEFAULT 0`,
        );
    }
}
