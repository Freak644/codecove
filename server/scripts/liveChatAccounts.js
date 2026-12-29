// Local integration helper. Test sessions are passed only over the parent's private pipe.
import "dotenv/config";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { nanoid } from "nanoid";
import mysql from "mysql2/promise";
import { hashPassword } from "../nodeServer/API/Secure/passwords.js";
import { loadApp } from "./sessionChecks.js";

assert.equal(process.env.CHAT_LIVE_TEST, "loopback");
assert(!process.stdout.isTTY && !process.stdin.isTTY);
assert(["127.0.0.1", "localhost"].includes(process.env.mySQL_host));
assert(["127.0.0.1", "localhost"].includes(process.env.REDIS_HOST || "127.0.0.1"));
assert.equal(Number(process.env.REDIS_PORT || 3224), 3224);
const write = process.stdout.write.bind(process.stdout);
console.log = console.info = () => {};
const schema = "chat_test_" + randomUUID().replaceAll("-", "");
const admin = await mysql.createConnection({
    socketPath: "/run/mysqld/mysqld.sock",
    user: process.env.mySQL_user,
    password: process.env.mySQL_password,
    multipleStatements: true,
});
let created = false,
    redis,
    pool,
    http;
const actors = [];
try {
    const sql = await readFile(new URL("../nodeServer/mySQL/init.sql", import.meta.url), "utf8");
    const header = "CREATE DATABASE `echonexy_db`;\nUSE `echonexy_db`;";
    assert(sql.includes(header));
    await admin.query("CREATE DATABASE " + schema);
    created = true;
    await admin.query(sql.replace(header, "USE " + schema + ";"));
    process.env.mySQL_DB = schema;
    const config = await import("../nodeServer/Controllers/src/config/redis.js");
    redis = config.default;
    await config.connectRedis();
    const app = await loadApp();
    pool = (await import("../nodeServer/Controllers/myConnectionFile.js")).database;
    assert.equal((await pool.query("SELECT DATABASE() AS db"))[0][0].db, schema);
    const { issueSession } = await import("../nodeServer/API/Login/activeSession.js");
    const { signAccess, verifyAccess, api, nowSeconds } =
        await import("../nodeServer/API/Login/accessTokens.js");
    const { blocks } = await import("../nodeServer/Controllers/src/limits/runtime.js");
    const { digest } = await import("../nodeServer/Controllers/src/limits/identity.js");
    const fingerprint = digest("control", "blocks");
    const run = (await redis.info("server")).match(/^run_id:([a-f0-9]+)/m)?.[1];
    assert(run && (await redis.get("enx:control:ready:" + fingerprint)) === run);
    assert((await redis.get("enx:control:key-fingerprint")) === fingerprint);
    // The fixture schema owns no pending blocks. Never reconcile other accounts into it.
    const scan = redis.scanIterator;
    redis.scanIterator = async function* (options) {
        if (options.MATCH !== "enx:abuse:*:pending") yield* scan.call(redis, options);
    };
    await blocks.recover();
    redis.scanIterator = scan;
    const alongside = process.env.CHAT_ISOLATED === "1";
    http = app.listen(alongside ? 0 : 3222, "127.0.0.1");
    await once(http, "listening");
    for (let i = 0; i < 2; i++) {
        const uid = randomUUID(),
            sid = nanoid(),
            username = "test_" + uid.slice(0, 8);
        const actor = { uid, sid, username };
        if (alongside) actor.testPort = http.address().port;
        actors.push(actor);
        await admin.execute("INSERT INTO users(user_id,name,username,email) VALUES (?,?,?,?)", [
            uid,
            username,
            username,
            username + "@example.invalid",
        ]);
        if (i === 0) {
            actor.password = randomUUID();
            await admin.execute("UPDATE users SET password=? WHERE user_id=?", [await hashPassword(actor.password),uid]);
        }
        if (i === 1) await admin.execute("INSERT INTO chat_preferences(user_id,audience,name_color,bubble_color) VALUES (?, 'requests','#6ee7b7','#166350')", [uid]);
        await admin.execute("INSERT INTO user_sessions(user_id,session_id) VALUES (?,?)", [uid, sid]);
        await issueSession(
            { body: {}, userIp: "127.0.0.1" },
            {
                cookie(name, value) {
                    if (name === "myAuthToken") actor.cookie = encodeURIComponent(value);
                    if (name === "myDeviceToken") actor.browserCookie = encodeURIComponent(value);
                    if (name === "myRefreshToken") actor.refreshCookie = encodeURIComponent(value);
                },
            },
            uid,
            sid,
        );
        async function browserLogin() {
            const sessionId = nanoid();
            const credentials = { sid: sessionId };
            await admin.execute("INSERT INTO user_sessions(user_id,session_id) VALUES (?,?)", [uid, sessionId]);
            await issueSession({ body: {}, userIp: "127.0.0.1" }, {
                cookie(name, value, options) {
                    if (name === "myRefreshToken") credentials.refreshCookie = encodeURIComponent(value);
                    if (name === "myAuthToken") credentials.cookie = encodeURIComponent(value);
                    if (name === "myDeviceToken") {
                        assert(options.httpOnly && options.secure && options.sameSite === "strict");
                        credentials.browserCookie = encodeURIComponent(value);
                    }
                },
            }, uid, sessionId);
            return credentials;
        }
        actor.other = await browserLogin();
        actor.fresh = await browserLogin();
        const { claims } = await verifyAccess(decodeURIComponent(actor.cookie), api);
        actor.short = encodeURIComponent(
            (await signAccess({ ...claims, expires_at: nowSeconds() + 7 })).cookie,
        );
    }
    write(JSON.stringify(actors) + "\n");
    process.stdin.resume();
    await once(process.stdin, "end");
} finally {
    http?.close();
    http?.closeAllConnections();
    if (redis?.isReady) {
        for (const actor of actors) {
            for (const login of [actor.other, actor.fresh]) {
                if (login) await redis.del("auth:session:" + login.sid);
            }
            await redis.del([
                "auth:session:" + actor.sid,
                "auth:user:" + actor.uid + ":sessions",
                "chat:inbox:" + actor.uid,
                "chat:activity:" + actor.uid,
                "chat:revision:" + actor.uid,
            ]);
        }
    }
    if (redis?.isOpen) redis.destroy();
    await pool?.end();
    if (created) await admin.query("DROP DATABASE " + schema);
    await admin.end();
}
