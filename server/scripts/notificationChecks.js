// Explicit disposable sockets only. Never load application credentials or connect over TCP.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { Server } from "socket.io";
import { createClient } from "redis";
import { setTimeout as delay } from "node:timers/promises";
import mysql from "mysql2/promise";
import Redis from "ioredis";
import { mailJobs } from "../nodeServer/Controllers/src/queue/mail.js";
import { checkSecureMail } from "./secureMailChecks.js";
import { queueActivity, syncMentions } from "../nodeServer/API/Notification/events.js";
import { processActivity, dispatchPush, dispatchMail, activityMail } from "../nodeServer/API/Notification/delivery.js";
import { readActivity, acknowledge } from "../nodeServer/API/Notification/inbox.js";
import { withTransaction } from "../nodeServer/Controllers/withTransaction.js";
import { publishChanges, subscribeChanges } from "../nodeServer/API/Notification/live.js";

async function checkSocketDelivery(dir, pool) {
    const client = createRequire(new URL("../../client/package.json", import.meta.url))("socket.io-client").io;
    const http = createServer();
    const io = new Server(http);
    const redis = createClient({socket:{path:dir+"/redis.sock",reconnectStrategy:false}});
    const clients = [];
    let subscriber;
    try {
        await redis.connect();
        subscriber = await subscribeChanges(io, redis);
        const rooms = ["user_author","user_bystander"];
        io.on("connection", socket => socket.join(rooms.shift()));
        http.listen(0, "127.0.0.1");
        await once(http, "listening");
        const received = [];
        for (const label of ["author","bystander"]) {
            const socket = client("http://127.0.0.1:"+http.address().port,
                {forceNew:true,transports:["websocket"],reconnection:false});
            clients.push(socket);
            socket.on("notificationsChanged", (...args) => received.push([label,...args]));
            await once(socket, "connect", { signal: AbortSignal.timeout(3000) });
        }
        const delivered = once(clients[0], "notificationsChanged", {signal:AbortSignal.timeout(3000)});
        await dispatchPush(pool, ids => publishChanges(redis,ids));
        await delivered;
        await delay(100);
        assert.deepEqual(received, [["author"]]);
        console.log("Redis to Socket.IO delivered one content-free update only to the recipient");
    } finally {
        for (const socket of clients) socket.disconnect();
        await io.close();
        if (subscriber?.isOpen) subscriber.destroy();
        if (redis.isOpen) redis.destroy();
    }
}

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
for (const key of ["MAIL_ENCRYPTION_KEY","OTP_HMAC_KEY","RATE_LIMIT_SECRET"]) {
    process.env[key] = randomBytes(32).toString("hex");
}
const { registrationKeys, issueEmailCode } = await import("../nodeServer/Controllers/src/limits/verification.js");
const client = createClient({socket:{path:dir+"/redis.sock",reconnectStrategy:false}});
const name = "notifications_" + randomUUID().replaceAll("-", "");
const admin = await mysql.createConnection({socketPath: dir + "/mysql.sock", user:"root", multipleStatements:true});
let pool, created = false, connection, mail, workers = [];
try {
    const sql = await readFile(new URL("../nodeServer/mySQL/init.sql", import.meta.url), "utf8");
    await admin.query("CREATE DATABASE " + name);
    created = true;
    await admin.query(sql.replace("CREATE DATABASE `echonexy_db`;", "").replace("USE `echonexy_db`;", "USE " + name + ";"));
    const upgrade = await readFile(new URL("../nodeServer/mySQL/notifications.sql", import.meta.url), "utf8");
    await admin.query(upgrade);
    // Reproduce the old empty inbox schema inside this test database only.
    await admin.query(`ALTER TABLE notification DROP INDEX notification_window,
        DROP INDEX notification_recent, DROP INDEX notification_kind, DROP INDEX notification_push,
        DROP COLUMN window_hour, DROP COLUMN activity_count, DROP COLUMN revision,
        DROP COLUMN push_due, DROP COLUMN last_push;
        DROP TABLE notification_jobs;
        ALTER TABLE comments DROP INDEX idx_comment_actor;`);
    await admin.query(upgrade);
    await admin.query(upgrade);
    console.log("Fresh, legacy and repeat notification migrations passed");
    pool = mysql.createPool({socketPath: dir + "/mysql.sock", user:"root", database:name});
    const people = ["author","normal","celebrity","other","blocked"];
    await pool.query("INSERT INTO users(user_id,name,username,email) VALUES ?", [
        people.map(user => [user,user,user,user+"@example.invalid"])]);
    await pool.query("INSERT INTO roles(user_id,role_name) VALUES ('celebrity','verified')");
    await pool.query("INSERT INTO chat_blocks(user_id,blocked_id) VALUES ('author','blocked')");
    await pool.query("INSERT INTO posts(post_id,user_id,images_url,caption,moderationLevel,post_moment) VALUES ('post1','author','[]','Caption',0,'moment'),('project1','author','[]','Title',0,'project')");
    for (const actor of people.slice(1)) {
        await pool.execute("INSERT INTO follows(follower_id,following_id) VALUES (?, 'author')", [actor]);
        await pool.execute("INSERT INTO likes(user_id,post_id) VALUES (?, 'post1')", [actor]);
        await pool.execute("INSERT INTO comments(post_id,user_id,comment) VALUES ('post1', ?, 'Test')", [actor]);
        for (const type of ["Like", "Comment", "Follow"]) {
            const entity = type === "Follow" ? "author" : "post1";
            await queueActivity(pool,type,actor,"author",entity);
            await queueActivity(pool,type,actor,"author",entity);
        }
    }
    await queueActivity(pool,"Like","author","author","post1");
    await syncMentions(pool,"author","project1","Title\n@normal @other @Normal");
    await assert.rejects(withTransaction(pool, async db => {
        await queueActivity(db,"Mention","author","celebrity","project1");
        throw Error("rollback");
    }), /rollback/);
    await Promise.all([processActivity(pool), processActivity(pool)]);
    const first = await readActivity(pool,"author","");
    assert.equal(first.unread,3);
    assert(first.items.every(item => item.total === 3 && item.name !== "blocked"));
    assert.equal((await readActivity(pool,"author","posts")).items.length,2);
    assert.equal((await readActivity(pool,"normal","mentions")).items[0].target,"project");
    assert.equal((await readActivity(pool,"celebrity","")).unread,0);
    await syncMentions(pool,"author","project1","@other","@normal @other");
    assert.equal((await readActivity(pool,"normal","mentions")).unread,0);
    const ids = [];
    await dispatchPush(pool, async batch => ids.push(...batch));
    await dispatchPush(pool, async batch => ids.push(...batch));
    assert.deepEqual(ids.sort(),["author","other"]);
    assert.equal(await acknowledge(pool,"other",{through:first.through,id:first.items[0].id}),0);
    assert.equal(await acknowledge(pool,"author",{through:first.through}),3);
    assert.equal((await readActivity(pool,"author","")).unread,0);
    await pool.query("INSERT INTO users (user_id,name,username,email) VALUES ('late','Late','late','late@example.invalid')");
    await pool.query("INSERT INTO likes(user_id,post_id) VALUES ('late','post1')");
    await queueActivity(pool, "Like", "late", "author", "post1");
    await processActivity(pool);
    const newest = await readActivity(pool,"author","");
    assert.equal(newest.items.length,3);
    assert.equal(newest.items[0].total,4);
    assert.equal(newest.items[0].username,"late");
    assert.equal(newest.unread,1);
    assert.equal(await acknowledge(pool,"author",{through:first.through}),0);
    const jobs = [];
    await dispatchMail(pool,{add: async (_,data) => jobs.push(data.jobId)});
    assert.equal(jobs.length,2);
    for (const id of jobs) assert.equal((await activityMail(pool,id)).infoObj.username,"celebrity");
    await pool.query("DELETE FROM roles WHERE user_id='celebrity'");
    assert.equal(await activityMail(pool,jobs[0]),null);
    console.log("MySQL aggregation, actor dedup, blocks, tab filters, read ownership, rollback, verified email and revocation passed");

    const actors = Array.from({length:1500}, (_,i) => "liker" + i);
    await pool.query("INSERT INTO users(user_id,name,username,email) VALUES ?", [
        actors.map(user => [user,user,user,user+"@example.invalid"])]);
    await pool.query("INSERT INTO likes(user_id,post_id) VALUES ?", [actors.map(user => [user,"project1"])]);
    await pool.query("INSERT INTO notification_jobs (kind,actor_id,recipient_id,entity_id,window_hour) VALUES ?",
        [actors.map(actor => ["Like",actor,"author","project1",12345])]);
    for (let i=0;i<3;i++) assert.equal(await processActivity(pool),500);
    const projectLikes = (await readActivity(pool,"author","posts")).items.filter(row => row.entity==="project1");
    assert.equal(projectLikes.length,1);
    assert.equal(projectLikes[0].total,1500);
    assert.equal(projectLikes[0].username,"liker1499");
    console.log("1,500 distinct likes across three database batches produced one project notification");
    await checkSocketDelivery(dir,pool);

    // Use unique queue names on a private Redis socket.
    connection = new Redis({path:dir + "/redis.sock",maxRetriesPerRequest:null});
    await client.connect();
    await checkSecureMail(connection,client,name);
    mail = mailJobs(connection,name);
    await mail.regular.pause();
    const page = {id:"release", subject:"Test", message:"demo", recipients:[
        {id:"user", mail:"test@example.invalid", optedIn:true}
    ]};
    await assert.rejects(mail.enqueueCampaignPage({...page, recipients:[{...page.recipients[0], optedIn:false}]}));
    await assert.rejects(mail.enqueueCampaignPage({...page, recipients:Array(251).fill(page.recipients[0])}));
    assert(await mail.enqueueCampaignPage(page));
    assert(await mail.enqueueCampaignPage(page));
    assert.equal(await mail.regular.count(),1);
    for (let i=1;i<10000;i+=250) {
        const recipients = Array.from({length:Math.min(10000-i,250)}, (_,j) => ({
            id:"actor"+(i+j), mail:"actor"+(i+j)+"@example.invalid", optedIn:true
        }));
        assert(await mail.enqueueCampaignPage({...page,recipients}));
    }
    assert.equal(await mail.enqueueCampaignPage({...page,id:"next"}),false);
    const times = [];
    workers = mail.workers(async () => {
        times.push(Date.now());
        throw Error("provider quota");
    });
    const keys = registrationKeys("test","retry@example.invalid");
    await issueEmailCode(keys,{tempLate:"settings",mail:"retry@example.invalid",
        infoObj:{purpose:"sample-private-marker"}},mail,client);
    for (let i=0;i<150 && await mail.dead.getWaitingCount()===0;i++) await delay(100);
    assert.equal(times.length,4);
    for (let i=1;i<4;i++) assert(times[i]-times[i-1] >= 1000 * 2**(i-1) - 50);
    const [failed] = await mail.dead.getWaiting();
    assert.equal(failed.data.attempts,4);
    assert(!JSON.stringify(failed.data).includes("sample-private-marker"));
    assert(!JSON.stringify(failed.data).includes("retry@example.invalid"));
    for (let i=0;i<50 && await connection.exists(...keys);i++) await delay(20);
    assert.equal(await connection.exists(...keys),0);
    assert(await mail.regular.isPaused());
    assert.equal(await mail.regular.getJobCountByTypes("paused","prioritized"),10000);
    console.log("Reserved OTP worker, 10,000 paused bulk jobs, backpressure, redacted DLQ and measured retry intervals (ms)",times.slice(1).map((time,i)=>time-times[i]));
} finally {
    await Promise.all(workers.map(worker => worker.close()));
    if (mail) await Promise.all([mail.urgent,mail.regular,mail.dead].map(queue => queue.obliterate({force:true})));
    await mail?.close();
    connection?.disconnect();
    if (client.isOpen) client.destroy();
    await pool?.end();
    if (created) await admin.query("DROP DATABASE " + name);
    await admin.end();
}
