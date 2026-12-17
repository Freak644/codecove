import { contribute } from "../../getUsers/userInfo/contributions.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { trackProgress } from "../progress.js";

export async function acceptSolution(req, res) {
    const { commentID } = req.body;
    const viewer = req.authData.user_id;
    const result = await withTransaction(database, async connection => {
        const [[row]] = await connection.execute(
            `SELECT p.post_id, p.user_id AS owner, p.post_moment, c.user_id AS author, c.isAccepted
             FROM comments c JOIN posts p ON c.post_id = p.post_id
             WHERE c.commentID = ? AND c.isBlocked = 0 AND p.status IN ('published','publiced')
             FOR UPDATE`, [commentID]);
        if (!row) return { status: 404, err: "Comment unavailable." };
        if (row.owner !== viewer || row.author === viewer ||
            !["bugs", "bug", "project"].includes(row.post_moment.toLowerCase())) {
            return { status: 403, err: "Only the owner of a Bugs moment or project can accept another user's solution." };
        }
        if (row.isAccepted) return { status: 409, err: "Solution already accepted." };
        try {
            await connection.execute("INSERT INTO achievement_solutions (user_id, post_id) VALUES (?, ?)",
                [row.author, row.post_id]);
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY") throw error;
            return { status: 409, err: "This contributor already has a solution on this post." };
        }
        await connection.execute("UPDATE comments SET isAccepted = 1 WHERE commentID = ?", [commentID]);
        await contribute(connection, row.author, "solution", row.post_id, row.post_id, commentID);
        await trackProgress(connection, row.author, { solved: 1 });
    });
    if (result) return res.status(result.status).json({ err: result.err });
    return res.json({ pass: "Solution accepted.", isAccepted: true });
}
