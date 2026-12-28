import { Queue, Worker } from "bullmq";
import { createHash } from "node:crypto";
import { openMail, otpTemplates, releaseMail, sealMail, validTicket } from "./secureMail.js";

// Only trusted services select templates. Campaigns never use the reserved OTP workers.
export const retry = { attempts: 4, backoff: { type: "exponential", delay: 1000 } };

export function mailJobs(connection, prefix = 'bull') {
    const queues = ["otpMail", "emailQue", "mailDead"].map(name => new Queue(name, { connection, prefix }));
    const [urgent, regular, dead] = queues;
    async function add(name, data, { jobId } = {}) {
        const template = data.tempLate;
        if (template === "activity") {
            return regular.add(name,{tempLate:template,jobId:data.jobId},{
                ...retry, jobId, priority:5, removeOnComplete:{age:86400,count:100000}, removeOnFail:true,
            });
        }
        const urgentMail = otpTemplates.has(template);
        let ticket;
        if (urgentMail) {
            if (!validTicket(data)) throw new Error("OTP requires a protected delivery ticket");
            ticket = data;
        } else {
            const sealed = sealMail(data);
            ticket = sealed.ticket;
            await connection.set(ticket.slot,sealed.sealed,"PXAT",ticket.expires);
        }
        try {
            return await (urgentMail ? urgent : regular).add("mail-job",ticket,{
                ...retry, jobId:ticket.ref, priority:1, removeOnComplete:true, removeOnFail:true,
            });
        } catch (error) {
            if (!urgentMail) await releaseMail(connection,ticket);
            throw error;
        }
    }

    // Internal producers must page through their opted-in audience. Never materialize
    // an entire campaign in shared Redis. A full queue leaves the source cursor unchanged.
    async function enqueueCampaignPage({ id, subject, message, recipients }) {
        if (!/^[\w-]{1,64}$/.test(id || "") || typeof subject !== "string" ||
            !subject.trim() || subject.length > 120 || /[\r\n]/.test(subject) ||
            typeof message !== "string" || !message.trim() || message.length > 2000 ||
            !Array.isArray(recipients) || recipients.length < 1 || recipients.length > 250 ||
            recipients.some(r => r?.optedIn !== true || !/^[\w-]{1,64}$/.test(r.id || "") ||
                typeof r.mail !== "string" || !/^[\w.%+-]{1,64}@[\w.-]{1,190}$/.test(r.mail)))
            throw new Error("Invalid campaign page");
        if (await regular.count() + recipients.length > 10000) return false;
        await regular.addBulk(recipients.map(r => ({
            name: "campaign",
            data: { tempLate: "campaign", mail: r.mail, subject, infoObj: { message } },
            opts: { ...retry, priority: 20, removeOnComplete: true, removeOnFail: true,
                jobId: "campaign-" + id.length + "-" + id + "-" + r.id },
        })));
        return true;
    }
    async function recordFailure(queue, job, template) {
        // Never copy mail fields, recipient addresses, codes or provider errors.
        const id = validTicket(job.data) && job.id === job.data.ref ? job.id :
            createHash("sha256").update(job.id).digest("hex");
        await dead.add("delivery-failed", {
            source:queue.name, id, template, attempts:job.attemptsMade+1, failedAt:Date.now(),
        }, {jobId:queue.name+"-"+id});
    }

    function workers(deliver) {
        return [urgent, regular].map(queue => {
            const worker = new Worker(queue.name, async job => {
                const {data} = job;
                const protectedMail = validTicket(data) && job.id === data.ref &&
                    (queue === urgent) === otpTemplates.has(data.tempLate);
                const ordinary = queue === regular && ["activity","campaign"].includes(data?.tempLate);
                if (!protectedMail && !ordinary) {
                    // Legacy plaintext jobs and malformed references cannot enter the transport.
                    await recordFailure(queue,job,"invalid");
                    return;
                }
                try {
                    const message = protectedMail ? openMail(data,await connection.get(data.slot)) : data;
                    if (!message) return; // Expired, replaced, verified or already delivered.
                    await deliver(message,job);
                } catch {
                    if (job.attemptsMade + 1 >= (job.opts.attempts || 1)) {
                        await recordFailure(queue,job,data.tempLate);
                        if (protectedMail) await releaseMail(connection,data,true);
                    }
                    throw new Error("Email delivery failed");
                }
                // A cleanup failure after SMTP acceptance must not itself trigger a second send.
                if (protectedMail) await releaseMail(connection,data).catch(() =>
                    console.error("Mail cleanup deferred to Redis expiry"));
            }, { connection, prefix, concurrency: queue === urgent ? 4 : 3 });
            worker.on("error", () => console.error("Mail worker unavailable", queue.name));
            return worker;
        });
    }
    return { add, enqueueCampaignPage, workers, urgent, regular, dead, close: () => Promise.all(queues.map(q => q.close())) };
}
