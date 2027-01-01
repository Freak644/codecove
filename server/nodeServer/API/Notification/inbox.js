export const filters = new Map([
    ["", ""], ["posts", " AND n.type IN ('Like','Comment')"],
    ["mentions", " AND n.type='Mention'"], ["follows", " AND n.type='Follow'"],
]);
const visible = `
    FROM notification n JOIN users a ON n.actor_id=a.user_id AND a.acStatus=1
    LEFT JOIN posts p ON p.post_id=n.entity_id AND n.entity_type<>'user'
    WHERE n.recipient_id=? AND n.revision>0
    AND (n.type='Account' OR n.entity_type='user' OR p.status IN ('published','publiced'))
    AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE user_id=a.user_id AND blocked_id=n.recipient_id)
    AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE user_id=n.recipient_id AND blocked_id=a.user_id)`;

export async function readActivity(db, uid, type, before) {
    const [[counts]] = await db.execute(`SELECT COUNT(*) AS unread,
        COALESCE(SUM(n.type='Mention'),0) AS mentions, CAST(COALESCE(MAX(n.revision),0) AS CHAR) AS through
        ${visible} AND n.is_read=0`, [uid]);
    const result = { unread: Number(counts.unread), mentions: Number(counts.mentions), through: counts.through };
    if (type === "summary") return result;
    const [rows] = await db.execute(`SELECT CAST(n.notification_id AS CHAR) AS id,
        CAST(n.revision AS CHAR) AS revision, n.type, n.entity_id AS entity, n.entity_type AS target,
        n.is_read AS isRead, n.activity_count AS total, UNIX_TIMESTAMP(n.created_at) * 1000 AS time,
        a.name, a.username, EXISTS(SELECT 1 FROM roles v WHERE v.user_id=a.user_id AND v.role_name='verified') AS verified
        ${visible} ${filters.get(type)} ${before ? " AND n.revision<?" : ""}
        ORDER BY n.revision DESC LIMIT 41`, before ? [uid, before] : [uid]);
    const items = rows.slice(0,40).map(row => ({ ...row, verified: !!row.verified, isRead: !!row.isRead,
        total: Number(row.total), time: Number(row.time) }));
    return { ...result, items, next: rows.length > 40 ? items.at(-1).revision : null };
}

export const cursor = value => typeof value === "string" && /^[1-9]\d{0,19}$/.test(value) &&
    BigInt(value) <= 18446744073709551615n;

export async function acknowledge(db, uid, { through, id }) {
    const [result] = await db.execute(`UPDATE notification SET is_read=1
        WHERE recipient_id=? AND is_read=0 AND revision>0 AND revision<=?${id ? " AND notification_id=?" : ""}`,
        id ? [uid, through, id] : [uid, through]);
    return result.affectedRows;
}

