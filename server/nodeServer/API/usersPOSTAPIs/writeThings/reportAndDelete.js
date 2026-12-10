import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import {getIO} from '../../../myServer.js';
export const ReportPost = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {post_id} = rkv.body || {};
    let {user_id} = rkv.authData;
    try {

        if (!post_id || post_id.length !== 21) return rspo.status(401).send({err:"Auth Error"});
        let [rows] = await database.query(`SELECT EXISTS(SELECT 1 FROM postReports WHERE user_id = ? AND post_id = p.post_id) AS isReported FROM posts p WHERE p.post_id = ? AND ${visibleToViewer}`,
            [user_id,post_id,user_id,user_id]
        );
        if (rows.length === 0) return rspo.status(401).send({err:"Something went wrong"});
        const {isReported} = rows[0];
        if (isReported) return rspo.status(403).send({err:"Already repoted"});

        await database.query("INSERT INTO postReports (user_id, post_id) VALUES (?,?)",
            [user_id, post_id])
        rspo.json({pass:"Done"})
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server Side Error"});
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}


export const DeletePost = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {post_id} = rkv.body || {};
  
    
    try {
        if(!post_id || !post_id.trim()) return rspo.status(401).send({err:"Something went Wrong"});
        let [rows] = await database.query("SELECT user_id as user_id FROM posts WHERE post_id = ?",[post_id]);
        if (rows?.length === 0 ) return rspo.status(400).send({err:"Something went wrong"});
        const isOwner = rows[0].user_id === user_id;
        // console.log(isOwner)
        if (!isOwner) return rspo.status(401).send({err:"You didn't have the Auth"});
        await database.query("DELETE FROM posts WHERE post_id = ?",[post_id]);
        rspo.status(200).send({pass:"Ok"});
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server side error"})
    } finally {
        completeRequest(crntIP, crntAPI);
    }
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
        console.log(post_id)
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