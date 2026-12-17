// All callers are inside the transaction which produced the qualifying event.
// The upsert locks one progress row, so simultaneous approvals/stars see each other.
export async function trackProgress(connection, user, { solved = 0, launches = 0, lessons = 0, stars = 0 }) {
    const [result] = await connection.execute(
        `INSERT INTO achievement_progress (user_id, solved, launches, lessons, best_stars)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE solved = solved + ?, launches = launches + ?,
             lessons = lessons + ?, best_stars = GREATEST(best_stars, ?)`,
        [user, solved, launches, lessons, stars, solved, launches, lessons, stars]);
    if (result.affectedRows === 0) return;

    await connection.execute(
        `INSERT INTO user_achievements (user_id, achievement_id, conditions, achieved_at)
         SELECT p.user_id, a.achievement_id, a.conditions, CURRENT_TIMESTAMP
         FROM achievement_progress p CROSS JOIN achievements a
         WHERE p.user_id = ? AND a.achievement_id LIKE 'v1-%'
            AND p.solved >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.solved') AS UNSIGNED), 0)
            AND p.launches >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.launches') AS UNSIGNED), 0)
            AND p.lessons >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.lessons') AS UNSIGNED), 0)
            AND p.best_stars >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.best_stars') AS UNSIGNED), 0)
         ON DUPLICATE KEY UPDATE achieved_at = COALESCE(user_achievements.achieved_at, CURRENT_TIMESTAMP)`, [user]);
}
