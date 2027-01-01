import { randomUUID } from "node:crypto";
import { database } from "../../Controllers/myConnectionFile.js";
import redis from "../../Controllers/src/config/redis.js";

// One social lookup per directory operation. The browser never supplies profile IDs.
export async function chatDirectory(req, res) {
    const { user_id: uid, session_id: sid } = req.authData;
    const { q = "", after = "", recipient = "" } = req.query;
    if (![q, after, recipient].every((s) => typeof s === "string" && /^[a-z0-9_]{0,50}$/.test(s)))
        return res.status(400).json({ err: "Invalid handle" });
    const [[me]] = await database.execute(
        "SELECT user_id,username FROM users WHERE user_id=? AND acStatus=1",
        [uid],
    );
    if (!me) return res.sendStatus(403);
    const revision = await redis.get("chat:revision:" + uid);
    const [blocks] = await database.execute(
        "SELECT b.blocked_id AS id, u.username AS own FROM chat_blocks b JOIN users u ON u.user_id=b.blocked_id WHERE b.user_id=? UNION ALL SELECT user_id,NULL FROM chat_blocks WHERE blocked_id=? LIMIT 2001",
        [uid, uid],
    );
    if (blocks.length > 2000) return res.sendStatus(503);
    const [rows] =
        q || recipient
            ? await database.execute(
                  `SELECT u.user_id,u.username,u.name,u.avatar,
                  COALESCE(c.audience,'everyone')='requests' AS requires_request FROM users u
         LEFT JOIN chat_preferences c ON c.user_id=u.user_id
         WHERE u.acStatus=1 AND u.user_id<>? ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects hidden WHERE hidden.target=u.user_id AND hidden.scope='profile' AND hidden.effect='hide' AND hidden.active=1)" : ""} AND u.username > ? AND ${recipient ? "u.username=?" : "u.username LIKE ? ESCAPE '!'"}
         AND (COALESCE(c.audience,'everyone') IN ('everyone','requests') OR (c.audience='following' AND EXISTS
             (SELECT 1 FROM follows WHERE follower_id=u.user_id AND following_id=?)))
         AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE
             (user_id=? AND blocked_id=u.user_id) OR (user_id=u.user_id AND blocked_id=?))
         ORDER BY u.username LIMIT 41`,
                  [uid, after, recipient || q.replaceAll("_", "!_") + "%", uid, uid, uid],
              )
            : [[]];
    if (recipient && !rows.length)
        return res.status(403).json({ err: "This person is unavailable for messages." });
    const ticket = randomUUID();
    await redis.set(
        "chat:directory:" + sid + ":" + ticket,
        JSON.stringify({
            me, revision,
            blocked: blocks.map((b) => b.id),
            blocked_by_me: Object.fromEntries(blocks.filter(b=>b.own).map(b=>[b.id,b.own])),
            peer: recipient ? rows[0] : null,
            direct: Boolean(recipient && rows[0].requires_request === 0),
        }),
        { EX: 10 },
    );
    res.set("Cache-Control", "private, no-store").json({
        ticket,
        users: rows.slice(0, 40).map(({user_id,username,name,avatar}) => ({user_id,username,name,avatar})),
        next: rows[40] ? rows[39].username : null,
    });
}

// A single bounded join per inbox/room page. The grant is session-bound and single use.
export async function chatProfiles(req, res) {
    const { user_id: uid, session_id: sid } = req.authData;
    const ticket = req.get("X-Chat-Profiles");
    if (!/^[a-f0-9]{32}$/.test(ticket || "")) return res.sendStatus(400);
    const ids = JSON.parse(await redis.getDel("chat:profiles:" + sid + ":" + ticket));
    if (!Array.isArray(ids) || !ids.length || ids.length > 120) return res.sendStatus(403);
    const slots = ids.map(() => "?").join(",");
    const [users] = await database.execute(
        `SELECT u.user_id,u.username,u.name,u.avatar,c.name_color,c.bubble_color
         FROM users u LEFT JOIN chat_preferences c ON c.user_id=u.user_id
         WHERE u.acStatus=1 AND u.user_id IN (${slots})
         ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects e WHERE e.target=u.user_id AND e.scope='profile' AND e.effect='hide' AND e.active=1)" : ""}
         AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE
             (user_id=? AND blocked_id=u.user_id) OR (user_id=u.user_id AND blocked_id=?))`,
        [...ids, uid, uid],
    );
    res.set("Cache-Control", "private, no-store").json({users});
}
