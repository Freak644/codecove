import { createHash, randomUUID } from "node:crypto";
import { nanoid } from "nanoid";

export const tokenDigest = token => createHash("sha256").update(token).digest("hex");

// Recovery links use a separate 32-character secret. Only its digest goes in MySQL.
export async function createRecoveryToken(connection, { user_id, username, email }) {
    const token = nanoid(32);
    await connection.execute(
        `INSERT INTO validationToken (token_id,user_id,session_id,username,email,token_hash,expires_at)
         VALUES (?,?,'',?,?,?,DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 10 MINUTE))`,
        [randomUUID(), user_id, username, email, tokenDigest(token)]
    );
    return token;
}
