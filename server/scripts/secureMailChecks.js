import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { mailJobs } from "../nodeServer/Controllers/src/queue/mail.js";
import { openMail, releaseMail } from "../nodeServer/Controllers/src/queue/secureMail.js";

// Both clients point at the disposable Unix socket owned by checkNotifications.sh.
export async function checkSecureMail(connection, client, prefix) {
    const { registrationKeys, issueEmailCode, verifyCode } =
        await import("../nodeServer/Controllers/src/limits/verification.js");
    const queue = mailJobs(connection,prefix+"_secure");
    const mail = "private-marker@example.invalid";
    const message = {tempLate:"Wellcome",mail,infoObj:{username:"sample-private-marker"}};
    const keys = registrationKeys("register",mail);
    const check = (scope,code,purpose="registration") => verifyCode(scope,code,purpose,client);
    let workers = [];
    async function issue(scope, data=message) {
        await issueEmailCode(scope,data,queue,client);
        const stored = await connection.get(scope[3]);
        const id = stored.split(".")[0];
        const ticket = (await queue.urgent.getJob(id)).data;
        const raw = JSON.stringify(await connection.hgetall(queue.urgent.toKey(id)));
        assert(!raw.includes("private-marker") && !raw.includes("infoObj") && !stored.includes(mail));
        const {otp} = openMail(ticket,stored).infoObj;
        assert.match(otp,/^[0-9]{6}$/);
        const expected = createHmac("sha256",Buffer.from(process.env.OTP_HMAC_KEY,"hex"))
            .update(scope[0]).update("\0").update(otp).digest("hex");
        assert.equal(await connection.get(scope[0]),expected);
        for (const key of [scope[0],scope[3]]) {
            assert.equal(await connection.pexpiretime(key),ticket.expires);
            const ttl = await connection.pttl(key);
            assert(ttl > 295000 && ttl <= 300000);
        }
        return {ticket,otp};
    }
    try {
        // No workers running. Superseded tickets must never unlock or delete a resend.
        await assert.rejects(queue.add("mail-job",message));
        const first = await issue(keys);
        const second = await issue(keys);
        assert.equal(await releaseMail(connection,first.ticket,true),0);
        assert.equal(openMail(first.ticket,await connection.get(keys[3])),null);
        const race = await Promise.all([check(keys,second.otp),check(keys,second.otp)]);
        assert.deepEqual(race.map(([result]) => result).sort(),["expired","verified"]);
        assert.equal(await connection.exists(keys[3]),0);
        assert.equal(await connection.get(keys[1]),"1");
        const locked = await issue(keys);
        assert.equal(await connection.exists(keys[1]),0);
        for (let i=1;i<=5;i++) {
            assert.equal((await check(keys,"000000"))[0],i===5 ? "limited" : "invalid");
        }
        assert.equal((await check(keys,locked.otp))[0],"limited");
        assert.equal(await connection.exists(keys[3]),0);
        assert(await connection.pttl(keys[2]) > 0);

        await assert.rejects(issueEmailCode(keys,message,{add:async () => { throw Error("offline"); }},client),/offline/);
        assert.equal(await connection.exists(...keys),0);
        const offline = await issue(keys);
        // Check the unmodified 5-minute deadline above, then accelerate expiry only on this fixture.
        for (const key of [keys[0],keys[3]]) await connection.pexpire(key,60);
        await delay(120);
        assert.equal(await connection.exists(...keys),0);
        assert.equal((await check(keys,offline.otp))[0],"expired");
        assert(await queue.urgent.getJob(offline.ticket.ref));
        console.log("Protected OTP deadlines, offline expiration, resend, single-use, five attempts and enqueue rollback passed");

        const settings = registrationKeys("settings:session:user:current",mail);
        const active = await issue(settings,{...message,tempLate:"settings"});
        const linkJobs = [];
        for (const tempLate of ["forgot","merge","password","Login"]) {
            const link = {mail,tempLate,infoObj:{url:"https://example.invalid/private-marker"}};
            const job = await queue.add("mail-job",link);
            const raw = JSON.stringify(await connection.hgetall(queue.regular.toKey(job.id)));
            const stored = await connection.get(job.data.slot);
            assert(!raw.includes("private-marker") && !stored.includes("private-marker"));
            assert.deepEqual(openMail(job.data,stored),link);
            assert.equal(await connection.pexpiretime(job.data.slot),job.data.expires);
            linkJobs.push(job);
        }
        const delivered = [];
        workers = queue.workers(async data => { delivered.push(data); });
        const pending = async () => (await queue.urgent.count()) + (await queue.regular.count()) +
            (await queue.urgent.getActiveCount()) + (await queue.regular.getActiveCount());
        for (let i=0;i<200 && await pending();i++) await delay(25);
        assert.equal(await pending(),0);
        assert.deepEqual(delivered.map(data => data.tempLate).sort(),["Login","forgot","merge","password","settings"]);
        assert.equal(delivered.find(data => data.tempLate==="settings").infoObj.otp,active.otp);
        assert.equal(await connection.exists(settings[3],...linkJobs.map(job => job.data.slot)),0);
        assert.equal((await check(settings,active.otp,"settings"))[0],"verified");
        assert.equal(await connection.exists(...settings),0);
        assert.equal(await queue.dead.count(),0);
        // A job left by a pre-upgrade producer cannot reach SMTP or expose data in the DLQ.
        await queue.urgent.add("mail-job",message,{
            jobId:"sample-private-marker",removeOnComplete:true,removeOnFail:true
        });
        for (let i=0;i<100 && !await queue.dead.count();i++) await delay(20);
        const [invalid] = await queue.dead.getWaiting();
        assert.equal(invalid.data.template,"invalid");
        assert(!JSON.stringify(invalid.data).includes("private-marker"));
        assert.equal(delivered.length,5);
        console.log("Real BullMQ workers skipped stale tickets, delivered current security mail to test transport and cleared payloads");
    } finally {
        await Promise.all(workers.map(worker => worker.close()));
        await queue.close();
    }
}
