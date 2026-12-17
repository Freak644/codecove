import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import {getIO} from '../../../myServer.js';
import { cleanupAttempt } from "../../projects/repository.js";
import { removeImages } from "../../Promulgation/imageService.js";
import { postImageIds } from "./postImageIds.js";

const reasons = new Set(["spam", "harassment", "hate", "violence", "sexual_content", "privacy", "other"]);

export async function ReportPost(req, res) {
    const viewer = req.authData.user_id;
    // Older clients only sent post_id.
    const { post_id, reason = "other", details = "" } = req.body;
    if (!reasons.has(reason) || details.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(details)) {
        return res.status(400).json({ err: "Choose a valid reason and enter up to 500 characters." });
    }
    try {
        const denied = await withTransaction(database, async connection => {
            const [[post]] = await connection.execute(
                `SELECT p.user_id FROM posts p WHERE p.post_id = ?
                 AND p.status IN ('published','publiced') AND ${visibleToViewer} FOR SHARE`,
                [post_id, viewer, viewer]);
            if (!post) return { status: 404, err: "Post unavailable." };
            if (post.user_id === viewer) return { status: 403, err: "You cannot report your own post." };
            // The unique key also covers two submissions arriving at the same time.
            await connection.execute(
                "INSERT INTO postReports (user_id, post_id, reason, details) VALUES (?, ?, ?, ?)",
                [viewer, post_id, reason, details.trim()]);
        });
        if (denied) return res.status(denied.status).json({ err: denied.err });
        return res.json({ pass: "Report submitted.", isReported: true });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ err: "You already reported this post.", isReported: true });
        }
        throw error;
    }
}

export async function DeletePost(req, res) {
    const viewer = req.authData.user_id;
    const { post_id } = req.body;
    const result = await withTransaction(database, async connection => {
        const [[post]] = await connection.execute(
            "SELECT post_id, user_id, images_url FROM posts WHERE post_id = ? FOR UPDATE", [post_id]);
        if (!post) return { status: 404, err: "Post unavailable." };
        if (post.user_id !== viewer) return { status: 403, err: "Only the author can delete this post." };
        const [[project]] = await connection.execute(
            "SELECT storage_id FROM projects WHERE post_id = ? AND owner_id = ? FOR UPDATE", [post.post_id, viewer]);
        const [deleted] = await connection.execute(
            "DELETE FROM posts WHERE post_id = ? AND user_id = ?", [post.post_id, viewer]);
        if (deleted.affectedRows !== 1) throw new Error("Post deletion failed");
        return { post, storageId: project?.storage_id };
    });
    if (result.err) return res.status(result.status).json({ err: result.err });

    // All dependent rows cascade. Never remove files before the commit is confirmed.
    if (result.storageId) {
        await cleanupAttempt(result.storageId).catch(error => console.error("Project cleanup failed", {
            requestId: req.requestId, storageId: result.storageId, code: error.code || error.name,
        }));
    }
    await removeImages(postImageIds(result.post), req.requestId);
    res.json({ pass: "Post deleted.", post_id: result.post.post_id });
}

export const reportCommentAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {commentID,post_id} = rkv.body || {};
    try {
        if (!commentID.trim() || !post_id.trim()) return rspo.status(401).send({err:"Something went wrong"}); 
        const denied = await withTransaction(database, async connection => {
            const [visible] = await connection.query(
                `SELECT c.commentID FROM comments c JOIN posts p ON p.post_id = c.post_id
                 WHERE c.commentID = ? AND c.post_id = ? AND ${visibleToViewer} FOR UPDATE`,
                [commentID, post_id, user_id, user_id]
            );
            if (!visible.length) return { status: 403, body: { err: "Comment unavailable" } };
            let [rows] = await connection.query("SELECT commentID FROM commentReports WHERE commentID = ? AND user_id = ? AND post_id = ?",
                [commentID,user_id,post_id]);
            if (rows.length !== 0) return { status: 400, body: {err:"A report is Already submited!"} };
            let [row] = await connection.query("SELECT report_count FROM comments WHERE commentID = ? AND isBlocked <> 1",[commentID]);
            if (row.length === 0) return { status: 401, body: {err:"This comment is Blocked or removed!"} };
            if (row[0].report_count >= 99) {
                await connection.query("UPDATE comments SET isBlocked = 1 WHERE commentID = ?",[commentID]);
            }
            await connection.query("INSERT INTO commentReports (user_id,post_id,commentID) VALUES (?,?,?);",[user_id,post_id,commentID]);
            await connection.query("UPDATE comments SET report_count = report_count + 1 WHERE commentID = ?",[commentID]);
        });
        if (denied) return rspo.status(denied.status).send(denied.body);
        rspo.status(200).send({pass:"Report Submited!"});
    } catch (error) {
        // console.log(error.message)
        rspo.status(500).send({err:"Server side Error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}

export const DeleteCommentAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {commentID,post_id} = rkv.body || {};
    try {
        if (!post_id || !commentID || !commentID.trim() || !post_id.trim()) return rspo.status(401).send({err:"Something went wrong"});
        const deleted = await withTransaction(database, async connection => {
            const [result] = await connection.query(
                `DELETE c FROM comments c JOIN posts p ON p.post_id = c.post_id
                 WHERE c.commentID = ? AND c.post_id = ? AND (p.user_id = ? OR c.user_id = ?)`,
                [commentID, post_id, user_id, user_id]
            );
            if (!result.affectedRows) return false;
            await connection.query("UPDATE posts SET totalComment = totalComment - 1 WHERE post_id = ?", [post_id]);
            return true;
        });
        if (!deleted) return rspo.status(401).send({err:"You! didn't have auth"});
        let io = getIO();
        io.to(`user_${user_id}`).emit("deleteComment",{post_id,commentID,user_id,activity:false});
        rspo.status(200).send({pass:"Deleted!"})
    } catch (error) {
        // console.log(error.message);
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}