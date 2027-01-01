import { randomUUID } from "node:crypto";
import redis from "../../Controllers/src/config/redis.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { getIO } from "../../myServer.js";
import { removeSessions } from "../Login/sessionStore.js";
import { nowSeconds } from "../Login/accessTokens.js";
import { authorized, checkCode } from "./verification.js";
import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";

export async function settings(req, res) {
    const {user_id, session_id} = req.authData;
    const [[user]] = await database.execute(
        `SELECT u.name,u.username,u.avatar,u.email,u.password IS NOT NULL AS hasPassword,
         EXISTS(SELECT 1 FROM user_2fa f WHERE f.user_id=u.user_id AND f.enabled=1) AS twoFactorEnabled,u.bio,d.location,d.website,
         c.audience,c.ghost,c.show_online,c.show_seen,c.name_color,c.bubble_color
         FROM users u LEFT JOIN profile_details d ON d.user_id=u.user_id
         LEFT JOIN chat_preferences c ON c.user_id=u.user_id WHERE u.user_id=?`, [user_id]);
    if (!user) return res.status(403).json({err:"Account unavailable."});
    if (req.query.view === "chat") {
        const {name,username,avatar,name_color,bubble_color} = user;
        return res.json({user:{name,username,avatar,name_color,bubble_color}});
    }
    const [devices] = await database.execute(
        `SELECT s.session_id,s.city,s.country,s.browser,s.os,s.device_type,s.created_at,c.expires_at<=? AS remembered
         FROM user_sessions s JOIN session_credentials c ON c.session_id=s.session_id
         LEFT JOIN totp_returns r ON r.session_id=s.session_id
         WHERE s.user_id=? AND s.revoked=0 AND (c.expires_at>? OR r.expires_at>?) ORDER BY s.created_at DESC`,
        [nowSeconds(),user_id,nowSeconds(),nowSeconds()]);
    const [blocked] = await database.execute(
        `SELECT u.username,u.avatar,u.name FROM chat_blocks b JOIN users u ON u.user_id=b.blocked_id
         WHERE b.user_id=? ORDER BY b.created_at DESC`, [user_id]);
    res.json({user:{...user,accountId:user_id}, blocked, devices: devices.map(d => ({...d,current:d.session_id === session_id}))});
}

export async function changeEmail(req,res) {
    const {newEmail,newCode} = req.body;
    if (!isSignupEmail(newEmail)) return res.status(400).json({err:signupEmailError});
    if (!await authorized(req,res)) return;
    if (!await checkCode(req,"new",newEmail,newCode)) return res.status(403).json({err:"Request a fresh code for the new email and try again."});
    const id = req.authData.user_id;
    try {
        await withTransaction(database, async db => {
            await db.execute("UPDATE users SET email=? WHERE user_id=?", [newEmail,id]);
            await db.execute("DELETE FROM validationToken WHERE user_id=?", [id]);
            await db.execute("DELETE FROM totp_returns WHERE user_id=?", [id]);
        });
    } catch (err) {
        if (err.code === "ER_DUP_ENTRY") return res.status(409).json({err:"That email is already in use."});
        throw err;
    }
    res.json({email:newEmail});
}

export async function endSession(req, res) {
    const {user_id, session_id} = req.authData;
    const target = req.body.session;
    if (!await authorized(req,res)) return;
    const [[device]] = await database.execute(
        "SELECT session_id FROM user_sessions WHERE user_id=? AND session_id=? AND revoked=0", [user_id,target]);
    if (!device || device.session_id === session_id) return res.status(400).json({err:"Choose another active session."});
    await removeSessions(user_id,[device.session_id]);
    await database.execute("UPDATE user_sessions SET revoked=1, revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND session_id=?", [user_id,target]);
    await database.execute("DELETE FROM totp_returns WHERE session_id=? AND user_id=?",[target,user_id]);
    getIO().in("session_"+device.session_id).disconnectSockets(true);
    res.json({ended:true});
}

const preferenceColumns = {
    audience: "audience",
    ghost: "ghost",
    online: "show_online",
    seen: "show_seen",
    nameColor: "name_color",
    bubbleColor: "bubble_color",
};

export async function preferences(req,res) {
    const {audience,nameColor,bubbleColor} = req.body;
    const fields = Object.keys(preferenceColumns).filter(key => Object.hasOwn(req.body, key));
    const colors = [nameColor,bubbleColor].filter(value => value !== undefined);
    if (!fields.length ||
        (audience !== undefined && !["everyone","requests","following","nobody"].includes(audience)) ||
        !colors.every(color => /^#[a-f0-9]{6}$/i.test(color))) {
        return res.status(400).json({err:"Check your chat settings."});
    }
    if (!await authorized(req,res)) return;
    // Privacy and style can be edited in separate tabs. Only write the changed columns.
    const columns = fields.map(key => preferenceColumns[key]);
    const values = fields.map(key => req.body[key]);
    await database.execute(
        `INSERT INTO chat_preferences (user_id,${columns.join(",")})
         VALUES (?,${columns.map(() => "?").join(",")})
         ON DUPLICATE KEY UPDATE ${columns.map(column => column + "=?").join(",")}`,
        [req.authData.user_id,...values,...values]);
    if (colors.length) {
        // The save is durable. A missed live update recovers on the next profile refresh.
        await redis.publish("chat:changed", "style:" + req.authData.user_id).catch(() => {});
    }
    res.json({saved:true});
}

export async function block(req,res) {
    const id = req.authData.user_id;
    if (!await authorized(req,res)) return;
    const [[target]] = await database.execute("SELECT user_id FROM users WHERE username=?", [req.body.username]);
    if (!target || target.user_id === id) return res.status(400).json({err:"Choose another valid username."});
    const invalidate = () => redis.multi().incr("chat:revision:" + id).incr("chat:revision:" + target.user_id).exec();
    await invalidate();
    await database.execute(req.body.blocked
        ? "INSERT IGNORE INTO chat_blocks (user_id,blocked_id) VALUES (?,?)"
        : "DELETE FROM chat_blocks WHERE user_id=? AND blocked_id=?", [id,target.user_id]);
    await invalidate();
    const changes = redis.multi();
    for (const uid of [id, target.user_id]) {
        changes.set("chat:inbox:" + uid, randomUUID(), {EX:86400});
        changes.publish("chat:changed", "inbox:" + uid);
    }
    await changes.exec();
    res.json({saved:true});
}
