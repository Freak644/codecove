import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { removeSessions } from "./sessionStore.js";

// Internal account lifecycle operation. A SQL-only status update cannot revoke Redis access.
export async function disableAccount(userId) {
    await withTransaction(database, async db => {
        await db.execute("UPDATE users SET acStatus=0 WHERE user_id=?", [userId]);
        await db.execute("DELETE FROM totp_returns WHERE user_id=?", [userId]);
        const [rows] = await db.execute(
            "SELECT session_id FROM user_sessions WHERE user_id=? AND revoked=0 FOR UPDATE", [userId]);
        await removeSessions(userId, rows.map(row => row.session_id));
        await db.execute(
            "UPDATE user_sessions SET revoked=1, revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked=0", [userId]);
    });
}
