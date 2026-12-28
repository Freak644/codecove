import mysql from "mysql2/promise";
import { withTransaction } from "../../Controllers/withTransaction.js";

const batch = 500;
// Filter in a single set query. A queued event never carries email, caption or comment text.
const eligible = `
    FROM notification_jobs j
    JOIN users a ON a.user_id=j.actor_id AND a.acStatus=1
    JOIN users r ON r.user_id=j.recipient_id AND r.acStatus=1
    LEFT JOIN roles v ON v.user_id=a.user_id AND v.role_name='verified'
    LEFT JOIN posts p ON p.post_id=j.entity_id AND j.kind<>'Follow'
    WHERE j.actor_id<>j.recipient_id
    AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE user_id=a.user_id AND blocked_id=r.user_id)
    AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE user_id=r.user_id AND blocked_id=a.user_id)
    AND ((j.kind='Follow' AND EXISTS (SELECT 1 FROM follows WHERE follower_id=a.user_id AND following_id=r.user_id))
      OR (p.status IN ('published','publiced') AND (
        (j.kind='Mention' AND p.user_id=a.user_id)
        OR (j.kind='Like' AND p.user_id=r.user_id AND EXISTS
            (SELECT 1 FROM likes WHERE post_id=p.post_id AND user_id=a.user_id))
        OR (j.kind='Comment' AND p.user_id=r.user_id AND EXISTS
            (SELECT 1 FROM comments WHERE post_id=p.post_id AND user_id=a.user_id AND isBlocked=0))
      )))`;

export function groupEvents(events) {
    const grouped = new Map();
    for (const event of events) {
        const key = JSON.stringify([event.recipient_id, event.kind, event.entity_id, event.window_hour]);
        const count = (grouped.get(key)?.count || 0) + 1;
        grouped.set(key, { ...event, count });
    }
    return [...grouped.values()];
}

// Claim, coalesce and acknowledge in one transaction. An interrupted worker rolls back its claims.
export async function processActivity(pool) {
    return withTransaction(pool, async db => {
        const [claimed] = await db.query(`SELECT CAST(id AS CHAR) AS job FROM notification_jobs
            WHERE stage='pending' ORDER BY id LIMIT ${batch} FOR UPDATE SKIP LOCKED`);
        if (!claimed.length) return 0;
        const ids = claimed.map(row => row.job);
        const [events] = await db.query(`SELECT CAST(j.id AS CHAR) AS job, j.recipient_id, j.actor_id,
            j.kind, j.entity_id, j.window_hour, p.post_moment,
            (v.user_id IS NOT NULL AND j.kind IN ('Comment','Follow')) AS emailEligible
            ${eligible} AND j.id IN (?) ORDER BY j.id`, [ids]);
        const groups = groupEvents(events);
        if (groups.length) {
            const values = groups.map(e => [e.recipient_id, e.actor_id, e.kind, e.entity_id,
                e.kind === "Follow" ? "user" : e.post_moment === "project" ? "project" : "post",
                e.window_hour, e.count, e.job, mysql.raw("UTC_TIMESTAMP(3)")]);
            await db.query(`INSERT INTO notification
                (recipient_id,actor_id,type,entity_id,entity_type,window_hour,activity_count,revision,push_due)
                VALUES ? AS incoming ON DUPLICATE KEY UPDATE
                actor_id=IF(incoming.revision>notification.revision,incoming.actor_id,notification.actor_id),
                revision=GREATEST(notification.revision,incoming.revision),
                activity_count=notification.activity_count+incoming.activity_count,
                push_due=COALESCE(notification.push_due, GREATEST(UTC_TIMESTAMP(3),
                    COALESCE(TIMESTAMPADD(SECOND, IF(notification.activity_count>10,60,3), last_push),UTC_TIMESTAMP(3)))),
                created_at=CURRENT_TIMESTAMP, is_read=0`, [values]);
        }
        const mail = events.filter(e => e.emailEligible).map(e => e.job);
        await db.query("UPDATE notification_jobs SET stage='done' WHERE id IN (?)", [ids]);
        if (mail.length) await db.query("UPDATE notification_jobs SET stage='email' WHERE id IN (?)", [mail]);
        return ids.length;
    });
}

// Keep the SQL intent until BullMQ accepts it. Stable job IDs cover retries after a lost acknowledgment.
export async function dispatchMail(pool, queue) {
    const [jobs] = await pool.query("SELECT CAST(id AS CHAR) AS job FROM notification_jobs WHERE stage='email' ORDER BY id LIMIT 50");
    if (!jobs.length) return;
    await Promise.all(jobs.map(({ job }) => queue.add("activity", { tempLate: "activity", jobId: job },
        { jobId: "activity-" + job })));
    await pool.query("UPDATE notification_jobs SET stage='done' WHERE stage='email' AND id IN (?)", [jobs.map(j => j.job)]);
}

export async function activityMail(pool, id) {
    const [[row]] = await pool.execute(`SELECT r.email, a.username, j.kind, p.post_moment
        ${eligible} AND j.id=? AND v.user_id IS NOT NULL AND j.kind IN ('Comment','Follow')`, [id]);
    if (!row) return null;
    const action = row.kind === "Follow" ? "started following you" :
        "commented on your " + (row.post_moment === "project" ? "project" : "post");
    return { mail: row.email, subject: "Verified account activity on EchoNexy", tempLate: "activity",
        infoObj: { username: row.username, action } };
}

export async function dispatchPush(pool, publish) {
    const [rows] = await pool.query(`SELECT recipient_id, CAST(notification_id AS CHAR) AS id,
        CAST(revision AS CHAR) AS version FROM notification WHERE push_due<=UTC_TIMESTAMP(3)
        ORDER BY push_due LIMIT 500`);
    if (!rows.length) return;
    await publish([...new Set(rows.map(r => r.recipient_id))]);
    // An update during publish must keep its pending wakeup.
    await pool.query(`UPDATE notification SET push_due=NULL,last_push=UTC_TIMESTAMP(3)
        WHERE (notification_id,revision) IN (?)`, [rows.map(row => [row.id, row.version])]);
}
