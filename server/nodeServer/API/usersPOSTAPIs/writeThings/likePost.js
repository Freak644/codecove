import { recordInteraction } from "../../../Controllers/src/services/interactions.js";
import { notifyReaction } from "../../../Controllers/src/services/reactionBuffer.js";
import { applyCommentReaction } from "./reactionMutations.js";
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
        const result = await withTransaction(database, connection =>
            applyCommentReaction(connection, viewer, postId, commentID, active));
        if (!result) return res.status(404).json({ err: "Comment unavailable" });
        const { changed, ...reaction } = result;
        if (changed) notifyReaction("comment", commentID);
        return res.json({ pass: "Ok", ...reaction });
    } catch (error) {
        console.error("Comment reaction", error.code ?? error.name);
        return res.status(500).json({ err: "Could not update comment reaction" });
    }
}

export const savePost = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {pst_id: post_id, active} = rkv.body || {};
    try {
        if (active !== undefined && typeof active !== "boolean") return rspo.status(400).json({err:"Invalid save state"});
        if (!post_id || post_id.length !== 21) return rspo.status(400).json({err:"Invalid post ID."});
        const result = await withTransaction(database, async connection => {
            await connection.execute("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [user_id]);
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
            if (active === Boolean(isSaved)) return { isSaved: active };
            if (!isSaved) {
                await connection.query("INSERT INTO savePost (user_id, post_id) VALUE(?,?);",[user_id,post_id]);
                await connection.query("UPDATE posts SET totalSave = totalSave + 1 WHERE post_id = ?",[post_id]);
            } else {
                await connection.query("DELETE FROM savePost WHERE user_id = ? AND post_id = ?",[user_id,post_id]);
                await connection.query("UPDATE posts SET totalSave = GREATEST(totalSave - 1,0) WHERE post_id = ?",[post_id]);
            }
            await recordInteraction(connection, isSaved ? "unsave" : "save", user_id, { postId: post_id });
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