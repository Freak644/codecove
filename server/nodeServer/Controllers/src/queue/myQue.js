import { mailJobs } from "./mail.js";
import { Queue } from "bullmq";
import { bullRedis } from "./IOconnection.js";

export const likeQueue = new Queue("likeQueue", {
  connection: bullRedis
});

export const emailQueue = mailJobs(bullRedis);

export const commentLikeQue = new Queue("commentLike", {
  connection: bullRedis
})