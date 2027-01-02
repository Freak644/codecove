import { registerHooks } from "node:module";
import { once } from "node:events";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { createClient } from "redis";
import { nanoid } from "nanoid";
import assert from "node:assert/strict";

import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
import Redis from "ioredis";
import { mailJobs } from "../nodeServer/Controllers/src/queue/mail.js";
import { openMail } from "../nodeServer/Controllers/src/queue/secureMail.js";

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
const socketPath = dir + "/mysql.sock";
const conn = await mysql.createConnection({ socketPath, user: "root", multipleStatements: true });
// Simulate the prior release in this disposable schema, including existing rows.
await conn.query(
    (await readFile("nodeServer/mySQL/init.sql", "utf8")).replaceAll(
        "safety_level TINYINT UNSIGNED NOT NULL DEFAULT 0,",
        "",
    ),
);
const legacy = randomUUID(),
    moment = nanoid(),
    restricted = nanoid(),
    event = randomUUID();
await conn.execute("INSERT INTO users(user_id,name,username,email) VALUES (?,?,?,?)", [
    legacy,
    "Legacy",
    "oldaccount",
    "legacy@example.org",
]);
for (const [id, caption] of [
    [moment, "Rust release"],
    [restricted, "porn"],
])
    await conn.execute(
        "INSERT INTO posts(post_id,user_id,images_url,caption,moderationLevel,post_moment) VALUES(?,?,'[]',?,0,'til')",
        [id, legacy, caption],
    );
await conn.execute("INSERT INTO comments(post_id,user_id,comment) VALUES(?,?,?)", [moment, legacy, "idiot"]);
await conn.execute(
    `INSERT INTO events(event_id,host_id,revision,published,kind,title,description,format,zone,starts,ends,link,schedule,has_cover)
  VALUES(?,?,1,1,'hackathon','Demo','Test','Online','UTC',?,?,'https://example.org',?,1)`,
    [event, legacy, Date.now() + 3600000, Date.now() + 7200000, JSON.stringify([{ label: "idiot" }])],
);
const { migrateAudience } = await import("../nodeServer/mySQL/migrateAudience.js");
await migrateAudience(conn);
await migrateAudience(conn);
for (const file of ["eligibility", "eligibility"])
    await conn.query(await readFile("nodeServer/mySQL/" + file + ".sql", "utf8"));
await conn.end();
const db = mysql.createPool({ socketPath, user: "root", database: "echonexy_db" });
const bull = new Redis({ path: dir + "/redis.sock", maxRetriesPerRequest: null });
const mail = mailJobs(bull);
process.chdir(dir);
const redis = createClient({ socket: { path: dir + "/redis.sock", reconnectStrategy: false } });
await redis.connect();
for (const name of [
    "MAIL_ENCRYPTION_KEY",
    "OTP_HMAC_KEY",
    "TOTP_ENCRYPTION_KEY",
    "RATE_LIMIT_SECRET",
    "jwt_sec",
    "encryption_key",
    "pepper_sec",
    "SESSION_SECRET",
]) {
    process.env[name] = randomBytes(32).toString("hex");
}
Object.assign(process.env, {
    NODE_ENV: "test",
    FRONTEND_URL: "http://localhost:8080/",
    FRONTEND_URLS: "http://localhost:8080",
    TRUSTED_PROXY_IPS: "127.0.0.1",
});
globalThis.signupFixture = { db, redis, mail };
const fixtures = {
    "myServer.js": "export const getIO=()=>({to(){return this;},emit(){}});",
    "Controllers/myConnectionFile.js": "export const database=globalThis.signupFixture.db;",
    "Controllers/src/config/redis.js": "export default globalThis.signupFixture.redis;",
    "Controllers/src/queue/myQue.js":
        "export const emailQueue=globalThis.signupFixture.mail,likeQueue={},commentLikeQue={};",
    "API/Promulgation/cloudinary.js": "export const cloudinary={};",
};
const hooks = registerHooks({
    load(url, ctx, next) {
        const path = url.split("/nodeServer/")[1];
        if (Object.hasOwn(fixtures, path))
            return { shortCircuit: true, format: "module", source: fixtures[path] };
        return next(url, ctx);
    },
});
let server;
try {
    const { default: app } = await import("../nodeServer/Controllers/src/myApp.js");
    const { issueSession } = await import("../nodeServer/API/Login/activeSession.js");
    const { blocks } = await import("../nodeServer/Controllers/src/limits/runtime.js");
    await blocks.start();
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    function browser(cookie = "", address = "192.0.2.1") {
        return async (path, status, body, method = body ? "POST" : "GET") => {
            const multipart = body instanceof FormData;
            const response = await fetch(base + path, {
                method,
                headers: {
                    cookie,
                    "X-Forwarded-For": address,
                    "Sec-Fetch-Site": "same-origin",
                    ...(body && !multipart && { "Content-Type": "application/json" }),
                },
                body: multipart ? body : JSON.stringify(body),
            });
            for (const header of response.headers.getSetCookie())
                if (header.startsWith("connect.sid=")) cookie = header.split(";")[0];
            const data = await response.json();
            assert.equal(response.status, status, path + " " + response.status + " " + (data.err || ""));
            return data;
        };
    }
    async function message(queue) {
        const [job] = await queue.getJobs(["prioritized", "waiting"]);
        const stored = await redis.get(job.data.slot);
        const result = openMail(job.data, stored);
        assert(!stored.includes(result.mail));
        assert(!JSON.stringify(job.data).includes(result.mail));
        assert((await redis.ttl(job.data.slot)) <= 900);
        await job.remove();
        return result.infoObj;
    }
    const applicant = browser(),
        parent = browser();
    const send = "/email/sendVerifyEmail",
        verify = "/email/verifyEmail",
        create = "/user/CreateUser";
    const guardian = "/email/guardian",
        decision = "/email/guardianDecision";
    const teen = { username: "testerteen", email: "test.teen@gmail.com" };
    function form(person) {
        const body = new FormData();
        for (const [k, v] of Object.entries({
            ...person,
            name: "Example",
            password: randomBytes(20).toString("hex"),
        }))
            body.set(k, v);
        return body;
    }
    await applicant(send, 400, { ...teen, age: "15" });
    await applicant(send, 400, teen);
    await applicant(send, 200, { ...teen, age: "16" });
    const { otp } = await message(mail.urgent);
    await parent(verify, 401, { ...teen, inOTP: otp });
    assert.equal((await applicant(verify, 201, { ...teen, inOTP: otp })).guardianRequired, true);
    await applicant(create, 401, form(teen));
    await applicant(guardian, 400, { guardian: "testteen+alias@gmail.com" });
    await applicant(guardian, 200, { guardian: "adult@example.org" });
    const link = new URL((await message(mail.regular)).url);
    assert.equal(link.pathname, "/guardian");
    assert.equal(link.search, "");
    const token = link.hash.slice(1);
    assert.equal((await applicant("/email/guardianStatus", 200)).approved, false);
    await parent(decision, 200, { token, decision: "approve" });
    await parent(decision, 410, { token, decision: "approve" });
    assert.equal((await applicant("/email/guardianStatus", 200)).approved, true);
    await applicant(create, 401, form({ ...teen, username: "anotheruser" }));
    await applicant(create, 201, form(teen));
    await applicant(create, 401, form(teen));
    const independent = browser("", "192.0.2.2");
    const adult = { username: "sampleadult", email: "applicant@yahoo.com" };
    await independent(send, 200, { ...adult, age: "18" });
    assert.equal(
        (await independent(verify, 201, { ...adult, inOTP: (await message(mail.urgent)).otp }))
            .guardianRequired,
        false,
    );
    await independent(create, 201, form(adult));
    const users = {};
    const [rows] = await db.query(
        "SELECT user_id,age_band,guardian_approved_at FROM account_eligibility ORDER BY age_band DESC",
    );
    assert.equal(rows.length, 2);
    for (const row of rows) {
        const sid = nanoid();
        await db.execute("INSERT INTO user_sessions(user_id,session_id) VALUES(?,?)", [row.user_id, sid]);
        const cookies = [];
        await issueSession(
            { body: {}, userIp: "127.0.0.1" },
            {
                cookie(name, value) {
                    cookies.push(name + "=" + encodeURIComponent(value));
                },
            },
            row.user_id,
            sid,
        );
        users[row.age_band] = browser(cookies.join("; "));
        assert.equal(await redis.hGet("auth:session:" + sid, "adult"), row.age_band === "adult" ? "1" : "0");
        assert.equal(Boolean(row.guardian_approved_at), row.age_band === "teen");
    }
    console.log("Email signup, guardian proof, replay protection, age storage and session flags passed");
    await contentChecks(users, db, { event, moment, restricted });
    await providerChecks(parent, decision, message);
    const late = browser("", "192.0.2.3");
    const expired = { username: "lateaccount", email: "lateaccount@outlook.com" };
    await late(send, 200, { ...expired, age: "17" });
    await late(verify, 201, { ...expired, inOTP: (await message(mail.urgent)).otp });
    await late(guardian, 200, { guardian: "lateadult@example.org" });
    const expiredToken = new URL((await message(mail.regular)).url).hash.slice(1);
    const key = "enx:guardian:" + createHash("sha256").update(expiredToken).digest("hex");
    const ttl = await redis.ttl(key);
    assert(ttl > 0 && ttl <= 900);
    await redis.expire(key, 0);
    await late(decision, 410, { token: expiredToken, decision: "approve" });
    await late(create, 401, form(expired));
    console.log("Expired guardian requests denied");
} finally {
    hooks.deregister();
    delete globalThis.signupFixture;
    server?.close();
    await db.end();
    await mail.close();
    bull.disconnect();
    redis.destroy();
}

async function contentChecks({ teen, adult }, db, { event, moment, restricted }) {
    const profile = await adult("/readUser/getUserInfo?username=testerteen", 200);
    assert(
        !/"(?:age|adult|age_band|guardian|guardian_approved_at|eligibility)"\s*:/i.test(
            JSON.stringify(profile),
        ),
    );
    const get = "/readPost/getCrntPost?post_id=";
    const comments = "/readPost/getComment?post_id=" + moment;
    for (const client of [teen, adult]) {
        await client(get + restricted, 400);
        await client(get + moment, 200);
        assert.equal((await client("/readUser/recommendations", 200)).enabled, false);
        await client("/writePost/addComment", 422, { pID: moment, text: "porn" });
    }
    const change = (client, enabled, status) =>
        client("/writeUser/recommendations", status, { enabled }, "PATCH");
    await change(teen, true, 403);
    await teen("/events/" + event, 404);
    await adult("/events/" + event, 200);
    assert.equal((await teen(comments, 200)).commentrows.length, 0);
    assert.equal((await adult(comments, 200)).commentrows.length, 1);
    const write = (text, status) => adult("/writePost/addComment", status, { pID: moment, text });
    await write("Hello", 200);
    const records = async () => Number((await db.query("SELECT COUNT(*) n FROM interaction_events"))[0][0].n);
    assert.equal(await records(), 0);
    const [tag] = await db.execute("INSERT INTO tags(tag_name) VALUES (?)", ["Rust"]);
    await db.execute("INSERT INTO post_tags(post_id,tag_id) VALUES (?,?)", [moment, tag.insertId]);
    await change(adult, true, 200);
    await write("Another hello", 200);
    assert.equal(await records(), 1);
    const article = (text, status) => {
        const body = new FormData();
        body.set("postType", "article");
        body.set("canComment", "true");
        body.set("canSave", "true");
        body.set(
            "article",
            JSON.stringify({
                title: "Testing",
                description: "Summary",
                cover: false,
                blocks: [{ type: "p", runs: [[1, text]] }],
            }),
        );
        return adult("/writePost/CreatePost", status, body);
    };
    await article("porn", 400);
    const id = (await article("idiot", 201)).postData.post_id;
    await Promise.all([teen(get + id, 400), adult(get + id, 200)]);
    const feed = "/readPost/articles";
    assert.equal((await teen(feed, 200)).items.length, 0);
    assert.equal((await adult(feed, 200)).items[0].post_id, id);
    const older = (await article("A Rust topic", 201)).postData.post_id;
    await db.execute("INSERT INTO post_tags(post_id,tag_id) VALUES (?,?)", [older, tag.insertId]);
    const newer = (await article("A different topic", 201)).postData.post_id;
    assert.equal((await teen(feed, 200)).items[0].post_id, newer);
    assert.equal((await teen(feed + "?tag=" + tag.insertId, 200)).items[0].post_id, older);
    assert.equal((await adult(feed, 200)).items[0].post_id, older);
    await change(adult, false, 200);
    assert.equal((await adult(feed, 200)).items[0].post_id, newer);
    await write("Final hello", 200);
    assert.equal(await records(), 1);
    console.log("Repeat migration, legacy filtering, content writes, adult opt-in and withdrawal passed");
}

// Stage a verified provider profile directly, without real OAuth credentials or contacting a provider.
async function providerChecks(parent, decision, message) {
    const { beginProvider, finishProvider, providerAge } =
        await import("../nodeServer/API/AdditionalAuth/providerSignup.js");
    const { sendGuardian } = await import("../nodeServer/API/CreateUser/eligibility.js");
    for (const age of ["17", "18"]) {
        const req = {
            sessionID: randomUUID(),
            session: {},
            userIp: "192.0.2.4",
            headers: {},
            cookies: {},
            body: { age },
        };
        let status, data;
        const res = {
            redirect(url) {
                assert(url.endsWith("/complete-signup"));
            },
            status(code) {
                status = code;
                return this;
            },
            json(result) {
                data = result;
            },
            cookie() {},
        };
        const profile = {
            provider: "Google",
            providerAccount_id: randomUUID(),
            email: "provider" + age + "@gmail.com",
            accessToken: randomUUID(),
        };
        await beginProvider(req, res, profile);
        await providerAge(req, res);
        assert.equal(data.guardianRequired, age === "17");
        if (age === "17") {
            await finishProvider(req, res);
            assert.equal(status, 403);
            req.body = { guardian: "another@example.org" };
            await sendGuardian(req, res);
            const link = new URL((await message(mail.regular)).url);
            await parent(decision, 200, { token: link.hash.slice(1), decision: "decline" });
            await finishProvider(req, res);
            assert.equal(status, 403);
            assert.equal(
                (await db.execute("SELECT user_id FROM users WHERE email=?", [profile.email]))[0].length,
                0,
            );
        } else {
            await finishProvider(req, res);
            assert.equal(data.pass, true);
            await finishProvider(req, res);
            assert.equal(status, 410);
        }
    }
    console.log("Staged provider enrollment, guardian denial and single-use completion passed");
}
