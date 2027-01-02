import { maxLevel } from "../../Controllers/src/services/audience.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { getIO } from "../../myServer.js";
import { visiblePublicPost } from "../usersPOSTAPIs/postAccess.js";

// Keep the joins and ordering server-defined, even for paginated requests.
const feeds = new Map([
    ["saved", ["savePost a", "a.savePost_id"]],
    ["likes", ["likes a", "a.like_id"]],
    ["comments", ["comments a", "a.comment_sr", "AND a.isBlocked=0", "a.comment"]],
    ["likedComments", ["commentLikes a JOIN comments c ON c.commentID=a.commentID", "a.commentLikeID", "AND c.isBlocked=0", "c.comment"]],
    ["posts", ["posts a", "a.post_sr", "AND p.post_moment <> 'project'"]],
    ["projects", ["posts a", "a.post_sr", "AND p.post_moment='project'"]],
]);

export async function activity(req,res) {
    const feed = feeds.get(req.query.type);
    const before = Number(req.query.before || Number.MAX_SAFE_INTEGER);
    if (!feed || !Number.isSafeInteger(before) || before < 1) return res.status(400).json({err:"Invalid activity filter."});
    const [source,order,filter="",comment="NULL"] = feed;
    const [rows] = await database.execute(
        `SELECT ${order} AS position_id,p.post_id,p.post_moment,p.caption,pr.title,u.username,${comment} AS comment
         FROM ${source} JOIN posts p ON p.post_id=a.post_id
         JOIN users u ON u.user_id=p.user_id LEFT JOIN projects pr ON pr.post_id=p.post_id
         WHERE a.user_id=? AND ${order}<? AND ${visiblePublicPost()} ${filter}
            ${comment==="NULL" ? "" : "AND "+comment[0]+".safety_level <= "+maxLevel()}
         ORDER BY ${order} DESC LIMIT 21`, [req.authData.user_id,before]);
    res.json({items:rows.slice(0,20), next:rows.length>20 ? rows[19].position_id : null});
}

export async function chatRecipient(req,res) {
    const viewer = req.authData.user_id;
    const [[user]] = await database.execute(
        `SELECT u.user_id,u.username,u.name,u.avatar,c.ghost,c.show_online,c.show_seen,
            (SELECT MAX(last_seen_at) FROM user_sessions WHERE user_id=u.user_id) AS seen
         FROM users u LEFT JOIN chat_preferences c ON c.user_id=u.user_id
         WHERE u.username=? AND u.acStatus=1 AND u.user_id<>?
         AND (COALESCE(c.audience,'everyone') IN ('everyone','requests') OR (c.audience='following' AND EXISTS
             (SELECT 1 FROM follows WHERE follower_id=u.user_id AND following_id=?)))
         AND NOT EXISTS (SELECT 1 FROM chat_blocks WHERE
             (user_id=? AND blocked_id=u.user_id) OR (user_id=u.user_id AND blocked_id=?))`,
        [req.query.username || "",viewer,viewer,viewer,viewer]);
    if (!user) return res.status(403).json({err:"This person is unavailable for messages."});
    const {username,name,avatar} = user;
    const active = !user.ghost && Boolean(getIO().sockets.adapter.rooms.get("user_"+user.user_id)?.size);
    res.json({userInfo:{username,name,avatar,online:active && Boolean(user.show_online ?? true),
        seen:!user.ghost && user.show_seen && !active ? user.seen : null}});
}
