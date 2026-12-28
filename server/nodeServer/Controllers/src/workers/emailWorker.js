import { emailQueue } from "../queue/myQue.js";
import { sendTheMail } from "../../EmailService/nodemailer.js";
import { database } from "../../myConnectionFile.js";
import { activityMail } from "../../../API/Notification/delivery.js";

emailQueue.workers(async (data, job) => {
    const message = data.tempLate === "activity" ? await activityMail(database, data.jobId) : data;
    if (!message) return;
    await sendTheMail(message.mail, message.subject, message.tempLate, message.infoObj,
        job.queueName === emailQueue.urgent.name);
});
