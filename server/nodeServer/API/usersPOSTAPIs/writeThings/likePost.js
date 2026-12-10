import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import redis from "../../../Controllers/src/config/redis.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import { commentLikeQue, likeQueue } from "../../../Controllers/src/queue/myQue.js";

export const starPost = async (rkv,rspo) => {
   const crntIP = rkv.userIp;
   const crntAPI = rkv.originalUrl.split("?")[0];
   let {user_id} = rkv.authData;
   let {post_id} = rkv.body || {};

   try {
    if (!post_id || !post_id.trim()) return rspo.status(401).send({err:"Missing post user_id"});
    
    //Check Visibility and post ex;
    let [row] = await database.query(`SELECT p.visibility,
            (dl.user_id IS NOT NULL) AS isDisliked
            FROM posts p LEFT JOIN dislikes dl
            ON dl.user_id = ? AND dl.post_id = p.post_id
            WHERE p.post_id = ? AND ${visibleToViewer}`,[user_id,post_id,user_id,user_id]);
    if (row.length === 0) {
        return rspo.status(422).send({err:"Somethinng went wrong"});
    }

    const { isDisliked } = row[0];

    //Redis Toggle
    const setKey = `post:likes:set:${post_id}`;
    const countKey = `post:likes:count:${post_id}`;
    // checking isLikeForm Redis History 
    const isLiked = await redis.sIsMember(setKey,user_id);
    let crntStatus;

    // console.log(isLiked, isDisliked)

    if (isLiked) {
        await redis.sRem(setKey,user_id);
        await redis.decr(countKey);
        crntStatus = false;
    } else if (isDisliked) {
        await redis.sAdd(setKey,user_id);
        await redis.incr(countKey);
        await withTransaction(database, async connection => {
            const [removed] = await connection.query("DELETE FROM dislikes WHERE user_id = ? AND post_id = ?",[user_id,post_id]);
            if (removed.affectedRows) await connection.query("UPDATE posts SET totalDislike = GREATEST(totalDislike - 1,0) WHERE post_id = ?",[post_id]);
        });
        crntStatus = true;
    } else {
        await redis.sAdd(setKey,user_id);
        await redis.incr(countKey);
        crntStatus = true;
    }


 
   
    await likeQueue.add("like-job",{
        post_id,
        user_id,
        crntStatus
    },{
        removeOnComplete: 100, // keep last 100
        removeOnFail: 50
    });    

    rspo.json({pass:"Ok"})
   } catch (error) {
    // console.log(error.message)
    rspo.status(500).send({err:"Server Side error"})
   } finally {
    completeRequest(crntIP, crntAPI);
   }
}

export const likeComment = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {commentID,post_id} = rkv.body || {};
    try {
        if (!post_id || !commentID || !post_id.trim() || !commentID.trim() || post_id.length !== 21) return rspo.status(401).send({err:"Something went wrong"});
        const [rows] = await database.query(
            `SELECT c.commentID FROM comments c JOIN posts p ON p.post_id = c.post_id
             WHERE c.commentID = ? AND p.post_id = ? AND c.isBlocked = 0 AND ${visibleToViewer}`,
            [commentID, post_id, user_id, user_id]
        );
        if (!rows.length) return rspo.status(422).send({err:"The post is private"});
        
        //creating redis Keys
        const commentSet = `post:commentLike:set:${commentID}`
        const cLikeCount = `post:commentLike:like:${commentID}`
        
        const isLiked = await redis.sIsMember(commentID,user_id);
        let crntStatus;

        if (isLiked) {
            await redis.sRem(commentID,user_id);
            await redis.decr(cLikeCount);
            crntStatus = false
        } else {
            await redis.sAdd(commentID, user_id);
            await redis.incr(cLikeCount);
            crntStatus = true;
        }
        
        await commentLikeQue.add("commentLike-job",{
            commentID,
            post_id,
            user_id: user_id,
            crntStatus
        },{
            removeOnComplete: 100,
            removeOnFail: 50
        })
        
        
        // let [row] = await database.query("SELECT commentID FROM commentLikes WHERE commentID = ? AND user_id = ?",[commentID,user_id]);
        // if (row.length === 0) {
        //     await database.query("INSERT INTO commentLikes (commentID, post_id, user_id) VALUES (?,?,?)",[commentID,post_id,user_id]);
        //     await database.query("UPDATE comments SET totalLike = totalLike + 1 WHERE commentID = ?",[commentID]);

        // } else {
        //     await database.query("DELETE FROM commentLikes WHERE commentID = ? AND post_id = ? AND user_id = ?",[commentID,post_id,user_id]);
        //     await database.query("UPDATE comments SET totalLike = totalLike - 1 WHERE commentID = ?",[commentID]);
          
        // }
        rspo.status(200).send({test:"done"});
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}

export const savePost = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id} = rkv.authData;
    let {pst_id: post_id} = rkv.body || {};
    try {
        if (!post_id || post_id.length !== 21) return rspo.status(401).send("Validation Error");
        const denied = await withTransaction(database, async connection => {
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
        });
        if (denied) return rspo.status(denied.status).send(denied.body);
        rspo.json({pass:"Ok"})
    } catch (error) {
         console.log(error.message)
        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}