import {randomUUID} from "node:crypto";
import {exchange} from "../../Safety/client.js";
import {snapshot} from "../../Safety/snapshot.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import {getIO} from '../../../myServer.js';
import { cleanupAttempt } from "../../projects/repository.js";
import { removeImages } from "../../Promulgation/imageService.js";
import { postImageIds } from "./postImageIds.js";

// Older clients use the same intake and authorization as the current dialog.
async function submitReport(req,res,kind,target){
    const uid=req.authData.user_id;
    const snap=await snapshot(database,kind,target,uid);
    if(!snap)return res.status(404).json({err:"Unavailable."});
    const form={kind:snap.kind,target,requestId:randomUUID(),reason:req.body.reason||"other",details:req.body.details||""};
    try {
        const result=await exchange("/submit",{form,snapshot:snap},uid,"full",req.userIp);
        res.json({...result,isReported:true,pass:"Report received."});
    }catch(error){
        res.status([400,403,404,409,429].includes(error.status)?error.status:503).json({err:"Report unavailable."});
    }
}
export const ReportPost=(req,res)=>submitReport(req,res,"post",req.body.post_id);
export const reportCommentAPI=(req,res)=>submitReport(req,res,"comment",req.body.commentID);

export async function DeletePost(req, res) {
    const viewer = req.authData.user_id;
    const { post_id } = req.body;
    const result = await withTransaction(database, async connection => {
        const [[post]] = await connection.execute(
            "SELECT post_id, user_id, images_url FROM posts WHERE post_id = ? AND status<>'hidden' FOR UPDATE", [post_id]);
        if (!post) return { status: 404, err: "Post unavailable." };
        if (post.user_id !== viewer) return { status: 403, err: "Only the author can delete this post." };
        if (process.env.SAFETY_SOCKET && (await connection.execute(
            "SELECT 1 FROM account_effects WHERE target=? AND scope='release' AND effect='hide' AND active=1 FOR UPDATE", [post_id]))[0].length) {
            return { status: 409, err: "This project is currently under review." };
        }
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
    for (const type of ["authenticated", "upload"]) {
        await removeImages(postImageIds(result.post, type), req.requestId, type);
    }
    res.json({ pass: "Post deleted.", post_id: result.post.post_id });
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
                 WHERE c.commentID = ? AND c.post_id = ? AND c.isBlocked=0 AND p.status<>'hidden'
                    AND (p.user_id = ? OR c.user_id = ?)`,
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
