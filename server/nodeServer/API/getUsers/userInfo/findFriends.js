import { randomUUID } from "node:crypto";
import { database } from "../../../Controllers/myConnectionFile.js";

export async function FindFriends(req, res) {
    const viewer = req.authData.user_id;
    const pivot = randomUUID();
    // UUIDv4 account IDs let us start at a random point in the primary index
    // and wrap once, without sorting the entire user table.
    async function sample(wrap, limit) {
        const [rows] = await database.query(`
            SELECT /*+ MAX_EXECUTION_TIME(1500) */ u.user_id, u.username, u.avatar,
                u.follower_count, u.following_count, u.bio,
                EXISTS (SELECT 1 FROM follows WHERE follower_id=? AND following_id=u.user_id) AS isFollowing
            FROM users u
            WHERE u.user_id ${wrap ? "<" : ">="} ? AND u.user_id <> ? AND u.acStatus=1 ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects hidden WHERE hidden.target=u.user_id AND hidden.scope='profile' AND hidden.effect='hide' AND hidden.active=1)" : ""}
            ORDER BY u.user_id LIMIT ?`, [viewer, pivot, viewer, limit]);
        return rows;
    }
    const usersRow = await sample(false, 20);
    if (usersRow.length < 20) usersRow.push(...await sample(true, 20 - usersRow.length));
    res.json({ usersRow });
}
