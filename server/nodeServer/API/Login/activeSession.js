import jwt from "jsonwebtoken";
import { database } from "../../Controllers/myConnectionFile.js";
import { Decrypt } from "../../utils/Encryption.js";

export async function activeSession(cookie) {
    if (typeof cookie !== "string" || !cookie) return null;
    let claims;
    try {
        claims = jwt.verify(await Decrypt(cookie), process.env.jwt_sec, { algorithms: ["HS256"] });
    } catch {
        return null;
    }
    const { user_id, session_id, exp } = claims;
    if (typeof user_id !== "string" || !user_id || typeof session_id !== "string" || !session_id || !Number.isFinite(exp)) return null;
    const [rows] = await database.execute(
        "SELECT revoked FROM user_sessions WHERE user_id = ? AND session_id = ?", [user_id, session_id]
    );
    return rows.length && Number(rows[0].revoked) === 0 ? claims : null;
}
