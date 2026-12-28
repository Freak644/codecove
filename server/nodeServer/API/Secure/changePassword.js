import { hashPassword, matchesPassword, newPasswordError } from "./passwords.js";
import { createRecoveryToken, tokenDigest } from "./recoveryTokens.js";
import { removeSessions } from "../Login/sessionStore.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { sendChangePassMail } from "../../utils/sendChangeMail.js";
import { getIO } from "../../myServer.js";

// Login-alert links match the activity page's 48 hours. Recovery links last ten minutes.
const purpose = {
    recovery: "v.session_id = ''",
    loginAlert: "v.session_id <> '' AND EXISTS (SELECT 1 FROM user_sessions s WHERE s.session_id = v.session_id AND s.user_id = v.user_id AND s.revoked = 0)",
};

export async function changePassword(req, res, kind, password, token) {
    if (typeof token !== "string" || !(kind === "recovery" ? /^[\w-]{32}$/ : /^[\w-]{43}$/).test(token) || typeof password !== "string") {
        return res.status(400).json({ err: "Invalid password or token" });
    }
    const digest = tokenDigest(token);
    if (kind === "recovery" && req.session.verifiedResetHash !== digest) {
        return res.status(401).json({ err: "Verify the recovery request first" });
    }
    try {
        const lookup = `SELECT u.password, u.user_id, u.email, u.username FROM validationToken v
            JOIN users u ON u.user_id = v.user_id
            WHERE v.token_hash = ? AND v.isUsed = 0 AND v.expires_at > CURRENT_TIMESTAMP AND ${purpose[kind]}`;
        const [[user]] = await database.execute(lookup, [digest]);
        if (!user?.password) return res.status(401).json({ err: "Invalid or expired token" });
        const problem = newPasswordError(password, user);
        if (problem) return res.status(400).json({ err: problem });
        if (await matchesPassword(password, user.password)) {
            return res.status(400).json({ err: "Choose a different password" });
        }
        const hash = await hashPassword(password);
        const recoveryToken = await withTransaction(database, async connection => {
            const [[current]] = await connection.execute(lookup + " FOR UPDATE", [digest]);
            if (!current || current.password !== user.password) return false;
            await connection.execute("UPDATE users SET password = ? WHERE user_id = ?", [hash, user.user_id]);
            await connection.execute("DELETE FROM validationToken WHERE user_id = ?", [user.user_id]);
            const [sessions] = await connection.execute("SELECT session_id FROM user_sessions WHERE user_id = ? FOR UPDATE", [user.user_id]);
            await removeSessions(user.user_id, sessions.map(row => row.session_id));
            await connection.execute("DELETE FROM user_sessions WHERE user_id = ?", [user.user_id]);
            return createRecoveryToken(connection, user);
        });
        if (!recoveryToken) return res.status(401).json({ err: "Invalid or expired token" });
        delete req.session.verifiedResetHash;
        getIO().in(`user_${user.user_id}`).disconnectSockets(true);
        try {
            await sendChangePassMail(req, user.email, recoveryToken, user.username);
        } catch (error) {
            console.error("Password change notification failed", error.code || error.name);
        }
        return res.json({ pass: "Your password changed successfully" });
    } catch {
        return res.status(500).json({ err: "Server side error" });
    }
}
