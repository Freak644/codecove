import { database } from "../../myConnectionFile.js";
import { emailQueue } from "../queue/myQue.js";
import { processActivity, dispatchMail, dispatchPush } from "../../../API/Notification/delivery.js";

import { publishChanges, subscribeChanges } from "../../../API/Notification/live.js";

function schedule(label, work, idle) {
    async function run() {
        let delay = idle;
        try {
            if (await work() === 500) delay = 5;
        } catch (error) {
            console.error("Notification worker unavailable", label, error.code || error.name);
            delay = Math.max(5000, idle);
        }
        setTimeout(run, delay).unref();
    }
    void run();
}

export async function startNotifications(io, redis) {
    await subscribeChanges(io, redis);
    schedule("activity", () => processActivity(database), 1000);
    schedule("push", () => dispatchPush(database, ids => publishChanges(redis, ids)), 1000);
    schedule("email", () => dispatchMail(database, emailQueue), 1500);
    schedule("cleanup", async () => {
        const [result] = await database.query(`DELETE FROM notification_jobs
            WHERE stage='done' AND window_hour<FLOOR(UNIX_TIMESTAMP()/3600)-48 LIMIT 500`);
        return result.affectedRows;
    }, 60000);
}
