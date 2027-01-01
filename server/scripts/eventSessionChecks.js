// Run only from eventChecks against disposable services. Keep the actual Express,
// cookie, account restriction and limiter middleware in this test.
import { registerHooks } from "node:module";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "redis";
import { nanoid } from "nanoid";
import assert from "node:assert/strict";

export async function checkSession(db, dir, uid, event, cover) {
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
        "SAFETY_SERVICE_KEY",
    ]) {
        process.env[name] = randomBytes(32).toString("hex");
    }
    Object.assign(process.env, {
        NODE_ENV: "test",
        FRONTEND_URLS: "http://localhost:8080",
        TRUSTED_PROXY_IPS: "127.0.0.1",
    });
    globalThis.eventFixture = { db, redis };
    const fixtures = {
        "myServer.js": "export const getIO=()=>({to(){return this;},emit(){}});",
        "Controllers/myConnectionFile.js": "export const database=globalThis.eventFixture.db;",
        "Controllers/src/config/redis.js": "export default globalThis.eventFixture.redis;",
        "Controllers/src/queue/myQue.js": "export const emailQueue={},likeQueue={},commentLikeQue={};",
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
        const base = "http://127.0.0.1:" + server.address().port + "/events";
        const sid = nanoid();
        const cookies = [];
        await db.execute("INSERT INTO user_sessions(user_id,session_id) VALUES (?,?)", [uid, sid]);
        await issueSession(
            { body: {}, userIp: "127.0.0.1" },
            {
                cookie(name, value) {
                    cookies.push(name + "=" + encodeURIComponent(value));
                },
            },
            uid,
            sid,
        );
        const headers = { cookie: cookies.join("; "), "Sec-Fetch-Site": "same-origin" };
        assert.equal((await fetch(base)).status, 401);
        assert.equal((await fetch(base, { headers })).status, 200);
        const id = randomUUID();
        const body = new FormData();
        body.set(
            "event",
            JSON.stringify({ ...event, kind: "hackathon", link: "https://example.com/register" }),
        );
        body.set("cover", new Blob([cover]), "cover.png");
        const put = () => fetch(base + "/" + id, { method: "PUT", headers, body });
        await redis.set("policy:posting:" + uid, "1");
        assert.equal((await put()).status, 403);
        await redis.del("policy:posting:" + uid);
        assert.equal((await put()).status, 200);
        assert.equal((await fetch(base + "/" + id + "/cover", { headers })).status, 200);
        await redis.set("policy:ban:" + uid, "1");
        assert.equal((await fetch(base + "/" + id, { headers })).status, 403);
        await db.execute("DELETE FROM events WHERE event_id=?", [id]);
        console.log("Event session and account restriction checks passed");
    } finally {
        hooks.deregister();
        delete globalThis.eventFixture;
        server?.close();
        redis.destroy();
    }
}
