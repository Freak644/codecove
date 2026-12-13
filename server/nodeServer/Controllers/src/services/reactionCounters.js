import { withTransaction } from "../../withTransaction.js";

const targets = {
    post: { table: "post_reaction_pending", parent: "posts", key: "post_id" },
    comment: { table: "comment_reaction_pending", parent: "comments", key: "commentID" },
};

export const batchSize = 1024;

// The caller holds the viewer lock and a shared target lock until commit.
export async function savePending(connection, kind, targetId, viewer, likes, dislikes) {
    const { table } = targets[kind];
    if (!likes && !dislikes) {
        await connection.execute(`DELETE FROM ${table} WHERE target_id = ? AND user_id = ?`, [targetId, viewer]);
        return;
    }
    await connection.execute(
        `INSERT INTO ${table} (target_id, user_id, like_delta, dislike_delta) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE like_delta = ?, dislike_delta = ?`,
        [targetId, viewer, likes, dislikes, likes, dislikes]);
}

export async function flushTarget(pool, kind, targetId) {
    const { table, parent, key } = targets[kind];
    return withTransaction(pool, async connection => {
        const [[target]] = await connection.execute(
            `SELECT ${key} FROM ${parent} WHERE ${key} = ? FOR UPDATE`, [targetId]);
        if (!target) return 0;

        // Writers take a shared lock on the same target before changing pending rows.
        const [rows] = await connection.query(
            `SELECT user_id, like_delta, dislike_delta FROM ${table}
             WHERE target_id = ? ORDER BY user_id LIMIT ?`, [targetId, batchSize]);
        if (!rows.length) return 0;
        let likes = 0;
        let dislikes = 0;
        for (const row of rows) {
            likes += row.like_delta;
            dislikes += row.dislike_delta;
        }
        if (likes || dislikes) {
            const set = "totalLike = GREATEST(0, COALESCE(totalLike, 0) + ?)";
            if (kind === "post") {
                await connection.execute(`UPDATE posts SET ${set},
                    totalDislike = GREATEST(0, COALESCE(totalDislike, 0) + ?) WHERE post_id = ?`,
                    [likes, dislikes, targetId]);
            } else {
                await connection.execute(`UPDATE comments SET ${set} WHERE commentID = ?`, [likes, targetId]);
            }
        }
        await connection.query(`DELETE FROM ${table} WHERE target_id = ? AND user_id IN (?)`,
            [targetId, rows.map(row => row.user_id)]);
        return rows.length;
    });
}

export async function oldestTargets(pool, kind) {
    const [rows] = await pool.query(
        `SELECT target_id FROM ${targets[kind].table} ORDER BY queued_at LIMIT ?`, [batchSize]);
    return { ids: new Set(rows.map(row => row.target_id)), full: rows.length === batchSize };
}
