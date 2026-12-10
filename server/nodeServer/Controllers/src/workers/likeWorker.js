import {Worker} from 'bullmq';
import { database } from '../../myConnectionFile.js';
import { withTransaction } from '../../withTransaction.js';
import { bullRedis } from '../queue/IOconnection.js';

// post Like worker
new Worker("likeQueue",
    async (job) => {
        const {post_id, user_id, crntStatus} = job.data;
        // console.log(post_id, crntStatus)
        await withTransaction(database, async connection => {
            if (crntStatus) {
                const [rspo] = await connection.query("INSERT IGNORE INTO likes (post_id, user_id) VALUES (?, ?)",[post_id,user_id]);

                if (rspo.affectedRows > 0) {
                    await connection.query("UPDATE posts SET totalLike = totalLike + 1 WHERE post_id = ?",[post_id]);
                }
            } else {
                const [rspo] = await connection.query("DELETE FROM likes WHERE post_id = ? AND user_id = ?", [post_id, user_id]);

                if (rspo.affectedRows > 0) {
                    await connection.query("UPDATE posts SET totalLike = GREATEST(totalLike - 1, 0) WHERE post_id = ?",[post_id]);
                }
            }
        });
    },{connection: bullRedis, concurrency: 5}
);

 //* commentLikeWorker

new Worker("commentLike",
    async (job) => {
    const {post_id, commentID, user_id, crntStatus} = job.data;
    // console.log(commentID, post_id, user_id, crntStatus)
    await withTransaction(database, async connection => {
        if (crntStatus) {
            const [rspo] = await connection.query("INSERT IGNORE INTO commentLikes (commentID, post_id, user_id) VALUES (?, ?, ?)",[commentID, post_id, user_id]);
            if (rspo.affectedRows > 0) {
                await connection.query("UPDATE comments SET totalLike = totalLike + 1 WHERE commentID = ?",[commentID]);
            }
        } else {
            const [rspo] = await connection.query("DELETE FROM commentLikes WHERE commentID = ? AND post_id = ? AND user_id = ?",[commentID,post_id,user_id]);

            if (rspo.affectedRows > 0) {
                await connection.query("UPDATE comments SET totalLike = GREATEST(totalLike - 1, 0) WHERE commentID = ?",[commentID])
            }
        }
    });
},{connection: bullRedis, concurrency: 5});
// likeWorker.on("completed", job => {
//   console.log("DONE:", job.user_id);
// });

// likeWorker.on("failed", (job, err) => {
//   console.error("FAILED:", job?.user_id, err);
// });