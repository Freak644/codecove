import {Worker} from 'bullmq';
import { database } from '../../myConnectionFile.js';
import { withTransaction } from '../../withTransaction.js';
import { bullRedis } from '../queue/IOconnection.js';

import { setTimeout as delay } from "node:timers/promises";
import { likeQueue, commentLikeQue } from "../queue/myQue.js";

// Finish jobs accepted by the old API before serving new reaction writes.
async function finishQueue(queue, processor) {
    let worker;
    try {
        for (;;) {
            const counts = await queue.getJobCounts("waiting", "active", "prioritized", "delayed", "failed");
            if (counts.paused) throw new Error(`Resume the paused ${queue.name} queue to finish pending reactions`);
            if (!counts.waiting && !counts.active && !counts.prioritized && !counts.delayed) {
                if (counts.failed) console.warn(`${queue.name} has ${counts.failed} historical failed jobs`);
                return;
            }
            if (!worker) {
                await queue.setGlobalConcurrency(1);
                worker = new Worker(queue.name, processor, { connection: bullRedis, concurrency: 1 });
                worker.on("error", error => console.error(queue.name, error.message));
            }
            await delay(250);
        }
    } finally {
        if (worker) await worker.close();
        await queue.close();
    }
}

async function persistPostLike(job) {
    const {post_id, user_id, crntStatus} = job.data;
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
}

async function persistCommentLike(job) {
    const {post_id, commentID, user_id, crntStatus} = job.data;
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
}

export async function finishLegacyLikes() {
    await Promise.all([finishQueue(likeQueue, persistPostLike), finishQueue(commentLikeQue, persistCommentLike)]);
}
