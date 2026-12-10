import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { getIO } from "../../../myServer.js";
import {nanoid} from 'nanoid';
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import { moderateContent } from "../../../Controllers/src/services/moderateContent.js";



export const CommentAPI = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {text,pID:post_id} = rkv.body || {};
    let commentID = nanoid();
    try {
        if (!text || !post_id || !text.trim() || !post_id.trim()) return rspo.status(400).send({err:"Something went Wrong"});
        if (text.length<1 || text.length > 400) return rspo.status(400).send({err:"Invalid Comment Length"});
        let [rows] = await database.query(`SELECT p.user_id, p.moderationLevel FROM posts p WHERE p.post_id = ? AND p.canComment = 1 AND ${visibleToViewer} LIMIT 1`,[post_id,user_id,user_id]);
        if (rows.length === 0 ) return rspo.status(401).send({err:"The Link is broken"});
        const { moderationLevel } = rows[0];
        const isComment = moderateContent(text, moderationLevel);
  
        
        if (isComment.reject) {
            return rspo.status(422).send({err:"Comment rejected by moderation"});
        }

        const warnCategorys = isComment.matches.map(obj => obj.category);
       
        await withTransaction(database, async connection => {
            await connection.query("INSERT INTO comments (commentID, post_id, user_id, comment, warnCategory) VALUES (?,?,?,?,?)",
                [commentID,post_id,user_id,isComment.safeString, JSON.stringify(warnCategorys)]
            )

            await connection.query("UPDATE posts SET totalComment = totalComment + 1 WHERE post_id = ?",[post_id])
        });
        const [commentRows] = await database.query(`SELECT 
                        u.username,
                        u.avatar,
                        c.*,
                        EXISTS (
                            SELECT 1
                            FROM commentLikes li
                            WHERE li.user_id = ?
                            AND li.commentID = c.commentID
                        ) AS isLiked
                    FROM comments c
                    INNER JOIN users u 
                        ON u.user_id = c.user_id
                    WHERE c.commentID = ?;`,[user_id,commentID]);

        getIO().to(`user_${rows[0].user_id}`).emit("newComment", commentRows[0]);
        rspo.status(200).send({pass:commentRows[0]});
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server Side Error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}
