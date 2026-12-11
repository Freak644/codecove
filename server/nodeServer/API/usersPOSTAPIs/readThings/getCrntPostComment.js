import { visibleToViewer } from "../postAccess.js";
// import { clearConfig } from "isomorphic-dompurify";
import { database } from "../../../Controllers/myConnectionFile.js";
import redis from "../../../Controllers/src/config/redis.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
// import { sendTokenRequest } from "arctic/dist/request.js";

export const getComment = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];

    const { user_id } = rkv.authData;
    const { post_id } = rkv.query;

    const QLimit = parseInt(rkv?.query?.Limit, 10);
    const limit = QLimit > 0 ? Math.min(QLimit, 100) : 20;

    const { cursorComment_sr: serial, cursorScore } = rkv.query;
    try {
        if ((serial !== undefined && (typeof serial !== "string" || !/^[1-9]\d{0,18}$/.test(serial)
                || BigInt(serial) > 9223372036854775807n))
            || (cursorScore !== undefined && (serial === undefined || typeof cursorScore !== "string"
                || !/^-?\d{1,10}$/.test(cursorScore) || Number(cursorScore) < -2147483648
                || Number(cursorScore) > 2147483647))) {
            return rspo.status(400).send({ err: "Invalid comment cursor" });
        }

        /* =========================
           CHECK POST ACCESS
        ========================== */
        if (typeof post_id !== "string" || post_id.length !== 21) {
            return rspo.status(401).send({err:"Your Like is broken"})
        }

        const [rows] = await database.query(
            `SELECT 
                canComment,
                visibility,
                user_id
            FROM posts p
            WHERE p.post_id = ? AND ${visibleToViewer}
            LIMIT 1`,
            [post_id, user_id, user_id]
        );

        if (rows.length !== 1) {
            return rspo.status(404).send({
                err: "Post not found"
            });
        }

        const { canComment, user_id: ownerId } = rows[0];
        if (!Number(canComment) && user_id !== ownerId) {
            return rspo.status(401).send({
                err: "You don't have access",
                isComment: false
            });
        }

        /* =========================
           FETCH COMMENTS
        ========================== */

        let score = cursorScore;
        if (serial !== undefined && score === undefined) {
            // Older clients send just the serial. Resolve its position in the ranked list.
            const [boundary] = await database.query(
                "SELECT score FROM comments WHERE post_id = ? AND comment_sr = CAST(? AS SIGNED)",
                [post_id, serial]
            );
            if (!boundary.length) return rspo.status(409).send({ err: "Reopen comments to refresh this page" });
            score = boundary[0].score;
        }

        const afterCursor = serial === undefined ? "" :
            "AND (c.score < ? OR (c.score = ? AND c.comment_sr < CAST(? AS SIGNED)))";
        const cursorValues = serial === undefined ? [] : [Number(score), Number(score), serial];

        let [commentrows] = await database.query(
            `
          SELECT
            c.*,
            CAST(c.comment_sr AS CHAR) AS cursorSerial,

            u.username,
            u.avatar,
            u.name as ownerName,

            EXISTS(
                SELECT 1
                FROM commentLikes cli
                WHERE cli.commentID = c.commentID
                AND cli.user_id = ?
            ) AS isLiked,

            EXISTS(
                SELECT 1
                FROM commentReports cr
                WHERE cr.commentID = c.commentID
                AND cr.user_id = ?
            ) AS isReported

        FROM comments c

        INNER JOIN users u
        ON u.user_id = c.user_id

        LEFT JOIN posts p
        ON p.post_id = c.post_id

        WHERE c.post_id = ?
        AND c.isBlocked = 0
        ${afterCursor}

        ORDER BY c.score DESC, c.comment_sr DESC
        LIMIT ?
            `,
            [
                user_id,
                user_id,
                post_id,
                ...cursorValues,
                limit + 1
            ]
        );

        let postInfo;
        if (serial === undefined) {
            
            const [userRow] = await database.query(`SELECT 
                p.post_moment, u.username AS Ouser, u.avatar AS Oavatar,
                u.name as ownerName,
                (p.user_id = ?) AS isPostOwner,
                
                EXISTS(
                    SELECT 1
                    FROM follows f
                    WHERE f.following_id = u.user_id AND f.follower_id = ?
                ) AS isFollowing,
    
                EXISTS(
                    SELECT 1
                    FROM savePost sp
                    WHERE sp.post_id = p.post_id AND sp.user_id = ?
                ) AS isSaved,

                EXISTS(
                    SELECT 1
                    FROM dislikes dl
                    WHERE dl.user_id = ? AND dl.post_id = p.post_id
                ) AS isDisliked
                 
                FROM posts p
                
                INNER JOIN users u
                ON u.user_id = p.user_id
                WHERE p.post_id = ?`,[user_id,user_id,user_id,user_id,post_id]);

            postInfo = userRow;
        }
         
        /* =========================
           PAGINATION
        ========================== */

        const hasMore = commentrows.length > limit;

        commentrows = commentrows.slice(0, limit);
        const last = commentrows.at(-1);
        const cursorObj = last ? { cursorComment_sr: last.cursorSerial, cursorScore: last.score } : null;

        /* =========================
           REDIS PIPELINE
        ========================== */

        const pipeline = redis.multi();

        commentrows.forEach((row) => {
            const commentSet = `post:commentLike:set:${row.commentID}`
            const cLikeCount = `post:commentLike:like:${row.commentID}`
            
            pipeline.get(cLikeCount);
            pipeline.sIsMember(commentSet, user_id);
        });

        const results = await pipeline.exec();

        /* =========================
           Floating Data
        ========================== */

        let z = 0;
        const hydratePipeline = redis.multi();
        let needHydration = false;

        commentrows = commentrows.map(({ cursorSerial, ...comment }) => {

            let totalLikeRedis = results[z++];
            let isLikedRedis = results[z++];

            const commentSet = `post:commentLike:set:${comment.commentID}`
            const cLikeCount = `post:commentLike:like:${comment.commentID}`
            if (totalLikeRedis === null) {
               needHydration = true;
               hydratePipeline.set(cLikeCount,comment.totalLike);
               if (comment.isLiked) {
                    hydratePipeline.sAdd(commentSet,user_id) ;
               }
               isLikedRedis = comment.isLiked;
               totalLikeRedis = comment.totalLike;
            }

            return {
                ...comment,
                totalLike: Number(totalLikeRedis),
                isLiked: Boolean(isLikedRedis)
            };
        });
        if (needHydration) {
            await hydratePipeline.exec();
        }

        rspo.status(200).send({
            pass: "Done",
            commentrows,
            hasMore,
            cursorObj,
            OwnerInfo: postInfo,
        });

    } catch (error) {

        console.log("COMMENT FETCH ERROR:", error.message);

        rspo.status(500).send({
            err: "Server Side Error"
        });

    } finally {

        completeRequest(crntIP, crntAPI);

    }
};