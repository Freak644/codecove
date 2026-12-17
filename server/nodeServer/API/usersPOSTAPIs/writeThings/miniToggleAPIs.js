import { withTransaction } from "../../../Controllers/withTransaction.js";
import { database } from "../../../Controllers/myConnectionFile.js";

export async function miniToggleDy(req, res) {
    const { setting, post_id } = req.body;
    if (setting !== "likeCount" && setting !== "canComment") {
        return res.status(400).json({ err: "Only star counts and comments can be toggled." });
    }

    const [result] = await database.execute(
        `UPDATE posts SET ${setting} = NOT ${setting} WHERE post_id = ? AND user_id = ?`,
        [post_id, req.authData.user_id]
    );
    if (!result.affectedRows) return res.status(404).json({ err: "Post unavailable." });
    res.json({ pass: "Updated." });
}

export async function CommentPinned(req, res) {
    const { commentID } = req.query;
    if (!/^[\w-]{1,36}$/.test(commentID ?? "")) return res.status(400).json({ err: "Invalid comment ID." });
    const pinned = await withTransaction(database, async connection => {
        const [[row]] = await connection.execute(
            `SELECT c.isPinned FROM comments c JOIN posts p ON p.post_id = c.post_id
             WHERE c.commentID = ? AND c.isBlocked = 0 AND p.user_id = ? FOR UPDATE`,
            [commentID, req.authData.user_id]);
        if (!row) return null;
        const isPinned = !row.isPinned;
        await connection.execute("UPDATE comments SET isPinned = ? WHERE commentID = ?", [isPinned, commentID]);
        return isPinned;
    });
    if (pinned === null) return res.status(404).json({ err: "Comment unavailable." });
    res.json({ pass: "Updated.", isPinned: pinned });
}
