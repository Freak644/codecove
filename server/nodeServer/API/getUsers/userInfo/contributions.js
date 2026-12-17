// Use the caller's transaction. The source ID is never supplied by a profile client.
export function contribute(connection, user, kind, post, source = post, comment = null) {
    return connection.execute(
        "INSERT INTO profile_contributions (user_id, kind, source_id, post_id, comment_id) VALUES (?,?,?,?,?)",
        [user, kind, source, post, comment]);
}

const DAY = 86400;
export async function calendar(connection, user, now = Date.now()) {
    const today = Math.floor(now / 1000 / DAY);
    const start = today - 364;
    // Filter at read time so moderation and deactivation take effect immediately.
    const [rows] = await connection.execute(
        `SELECT FLOOR(UNIX_TIMESTAMP(e.occurred_at)/86400) AS day_number, e.kind, COUNT(*) AS amount
         FROM profile_contributions e
         JOIN posts p ON p.post_id=e.post_id JOIN users u ON u.user_id=p.user_id
         LEFT JOIN comments c ON c.commentID=e.comment_id
         WHERE e.user_id=? AND e.occurred_at>=FROM_UNIXTIME(?) AND e.occurred_at<FROM_UNIXTIME(?)
           AND u.acStatus=1 AND p.status IN ('published','publiced')
           AND (e.comment_id IS NULL OR c.isBlocked=0)
         GROUP BY day_number,e.kind ORDER BY day_number`,
        [user, start * DAY, (today + 1) * DAY]);
    const days = {};
    let total = 0;
    for (const row of rows) {
        const day = days[row.day_number] ??= {};
        day[row.kind] = Number(row.amount);
        total += day[row.kind];
    }
    return { start, today, total, days };
}
