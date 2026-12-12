import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";

export async function likeComment(req, res) {
    const { commentID, post_id: postId, active } = req.body ?? {};
    const viewer = req.authData.user_id;
    if (typeof postId !== "string" || !postId.trim() || postId.length > 36 ||
        typeof commentID !== "string" || !commentID.trim() || commentID.length > 36 ||
        (active !== undefined && typeof active !== "boolean")) {
        return res.status(400).json({ err: "Invalid comment reaction" });
    }
    try {
        const result = await withTransaction(database, async connection => {
            const [[comment]] = await connection.execute(
                `SELECT totalLike FROM comments
                 WHERE commentID = ? AND post_id = ? AND isBlocked = 0 FOR UPDATE`, [commentID, postId]);
            if (!comment) return null;
            const [[state]] = await connection.execute(
                `SELECT EXISTS (SELECT 1 FROM commentLikes WHERE commentID = ? AND user_id = ?) AS liked
                 FROM posts p WHERE p.post_id = ? AND ${visibleToViewer}`, [commentID, viewer, postId, viewer, viewer]);
            if (!state) return null;
            const wasLiked = Boolean(state.liked);
            const isLiked = active ?? !wasLiked;
            let totalLike = Number(comment.totalLike);
            if (isLiked !== wasLiked) {
                if (isLiked) {
                    await connection.execute("INSERT INTO commentLikes (commentID, post_id, user_id) VALUES (?, ?, ?)",
                        [commentID, postId, viewer]);
                } else {
                    await connection.execute("DELETE FROM commentLikes WHERE commentID = ? AND user_id = ?", [commentID, viewer]);
                }
                totalLike = Math.max(0, totalLike + (isLiked ? 1 : -1));
                await connection.execute("UPDATE comments SET totalLike = ? WHERE commentID = ?", [totalLike, commentID]);
            }
            return { isLiked, totalLike };
        });
        if (!result) return res.status(404).json({ err: "Comment unavailable" });
        return res.json({ pass: "Ok", ...result });
    } catch (error) {
        console.error("Comment reaction", error.code ?? error.name);
        return res.status(500).json({ err: "Could not update comment reaction" });
    }
}

export const savePost = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {pst_id: post_id} = rkv.body || {};
    try {
        if (!post_id || post_id.length !== 21) return rspo.status(401).send("Validation Error");
        const result = await withTransaction(database, async connection => {
            await connection.query("SELECT post_id FROM posts WHERE post_id = ? FOR UPDATE", [post_id]);
            let [rows] = await connection.query(`SELECT p.user_id, p.canSave, p.visibility, EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = p.user_id) AS isFollowing, EXISTS (SELECT 1 FROM savePost WHERE user_id = ? AND post_id = p.post_id) AS isSaved FROM posts p WHERE p.post_id = ? AND ${visibleToViewer}`,[user_id, user_id, post_id,user_id,user_id])
            if (rows.length !== 1) return { status: 401, body: {err:"Wrong Post user_id"} };
            let {isFollowing,visibility,canSave, user_id: ownerId, isSaved} = rows[0];
            if (!canSave || canSave === "0") return { status: 401, body: {err:"This can't be saved"} };
            if (canSave === "Follower") {
                if (!isFollowing && user_id !== ownerId) {
                    return { status: 401, body: {err:"Saving is available only for followers "} }
                }
            }
            if (!isSaved) {
                await connection.query("INSERT INTO savePost (user_id, post_id) VALUE(?,?);",[user_id,post_id]);
                await connection.query("UPDATE posts SET totalSave = totalSave + 1 WHERE post_id = ?",[post_id]);
            } else {
                await connection.query("DELETE FROM savePost WHERE user_id = ? AND post_id = ?",[user_id,post_id]);
                await connection.query("UPDATE posts SET totalSave = GREATEST(totalSave - 1,0) WHERE post_id = ?",[post_id]);
            }
            return {isSaved: !isSaved};
        });
        if (result.status) return rspo.status(result.status).send(result.body);
        rspo.json({pass:"Ok", isSaved:result.isSaved})
    } catch (error) {
         console.log(error.message)
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}