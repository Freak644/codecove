import bcrypt from "bcrypt";
import { nanoid } from "nanoid";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { sendChangePassMail } from "../../utils/sendChangeMail.js";
import { getIO } from "../../myServer.js";

// Login-alert links match the activity page's 48 hours. Recovery links last ten minutes.
const purpose = {
    recovery: "v.session_id = '' AND v.created_at >= NOW() - INTERVAL 10 MINUTE",
    loginAlert: "v.session_id <> '' AND v.created_at >= NOW() - INTERVAL 48 HOUR AND EXISTS (SELECT 1 FROM user_sessions s WHERE s.session_id = v.session_id AND s.user_id = v.user_id AND s.revoked = 0)",
};

export async function changePassword(req, res, kind, password, token) {
    if (typeof token !== "string" || token.length !== 32 || typeof password !== "string" || password.length < 6) {
        return res.status(400).json({ err: "Invalid password or token" });
    }
    if (kind === "recovery" && req.session.verifiedResetToken !== token) {
        return res.status(401).json({ err: "Verify the recovery request first" });
    }
    try {
        const lookup = `SELECT u.password, u.user_id, u.email, u.username FROM validationToken v
            JOIN users u ON u.user_id = v.user_id
            WHERE v.token_id = ? AND v.isUsed = 0 AND ${purpose[kind]}`;
        const [[user]] = await database.execute(lookup, [token]);
        if (!user?.password) return res.status(401).json({ err: "Invalid or expired token" });
        const credential = password + process.env.pepper_sec;
        if (await bcrypt.compare(credential, user.password)) {
            return res.status(400).json({ err: "Choose a different password" });
        }
        const hash = await bcrypt.hash(credential, 12);
        const recoveryId = nanoid(32);
        const changed = await withTransaction(database, async connection => {
            const [[current]] = await connection.execute(lookup + " FOR UPDATE", [token]);
            if (!current || current.password !== user.password) return false;
            await connection.execute("UPDATE users SET password = ? WHERE user_id = ?", [hash, user.user_id]);
            await connection.execute("DELETE FROM validationToken WHERE user_id = ?", [user.user_id]);
            await connection.execute("DELETE FROM user_sessions WHERE user_id = ?", [user.user_id]);
            await connection.execute(
                "INSERT INTO validationToken (token_id,user_id,session_id,username,email) VALUES (?,?,'',?,?)",
                [recoveryId, user.user_id, user.username, user.email]
            );
            return true;
        });
        if (!changed) return res.status(401).json({ err: "Invalid or expired token" });
        delete req.session.verifiedResetToken;
        getIO().in(`user_${user.user_id}`).disconnectSockets(true);
        try {
            await sendChangePassMail(req, user.email, recoveryId, user.username);
        } catch (error) {
            console.error("Password change notification failed", error.message);
        }
        return res.json({ pass: "Your password changed successfully" });
    } catch {
        return res.status(500).json({ err: "Server side error" });
    }
}
