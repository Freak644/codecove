import { mentions, mentionLimit, mentionError } from "../../../shared/mentions.js";

// The outbox insert commits or rolls back with its originating social action.
// One actor per object and UTC hour, including retries, repeat comments and re-likes.
export async function queueActivity(db, kind, actor, recipient, entity, now = Date.now()) {
    if (!recipient || recipient === actor) return;
    try {
        await db.execute(`INSERT INTO notification_jobs
            (kind, actor_id, recipient_id, entity_id, window_hour) VALUES (?,?,?,?,?)`,
            [kind, actor, recipient, entity, Math.floor(now / 3600000)]);
    } catch (error) {
        if (error.code !== "ER_DUP_ENTRY") throw error;
    }
}

export async function syncMentions(db, author, post, text, previous = "") {
    const current = mentions(text);
    if (current.length > mentionLimit) throw new Error(mentionError);
    const old = mentions(previous);
    const changed = [...current.filter(h => !old.includes(h)), ...old.filter(h => !current.includes(h))];
    if (!changed.length) return;
    const [users] = await db.execute(
        `SELECT user_id, username FROM users WHERE acStatus=1 AND username IN (${changed.map(() => "?").join(",")})`,
        changed);
    for (const user of users) {
        if (current.includes(user.username.toLowerCase())) {
            await queueActivity(db, "Mention", author, user.user_id, post);
        } else {
            const args = [post, user.user_id];
            await db.execute("DELETE FROM notification_jobs WHERE kind='Mention' AND entity_id=? AND recipient_id=?", args);
            await db.execute("DELETE FROM notification WHERE type='Mention' AND entity_id=? AND recipient_id=?", args);
        }
    }
}
