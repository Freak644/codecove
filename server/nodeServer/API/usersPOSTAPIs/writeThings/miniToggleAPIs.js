import { withTransaction } from "../../../Controllers/withTransaction.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";

export const miniToggleDy = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;

    let {setting,post_id} = rkv.body || {};
    let validationArray = ["likeCount","canComment","visibility"];
    try {
        if (!setting.trim() || !post_id.trim()) return rspo.status(400).send({err:"Something went wrong ()"})
        if (!validationArray.includes(setting)) return rspo.status(400).send({err:"Invalid Toggle key"});
        let [row] = await database.query(`SELECT ${setting} FROM posts WHERE post_id = ? AND user_id = ?`,[post_id,user_id]);
        if (row.length === 0) return rspo.status(401).send({err:"Something went wrong "});
        const value = setting === "visibility"
            ? "CASE WHEN visibility IN ('public','1') THEN 'private' ELSE 'public' END"
            : `NOT ${setting}`;
        await database.query(`UPDATE posts SET ${setting} = ${value} WHERE post_id = ? AND user_id=?`,[post_id,user_id])
        rspo.status(200).send({pass:"Update! succesfully"})
    } catch (error) {
        rspo.status(500).send({err:"server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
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
