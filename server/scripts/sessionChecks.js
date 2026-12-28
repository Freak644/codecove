import { pythonBridge } from "./pythonBridge.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { registerHooks } from "node:module";

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const secret = () => randomBytes(32).toString("hex");

export async function checkSessions(fixture) {
    if (fixture.rateLimits) assert(fixture.users >= 600);
    assert(fixture.users >= 150 && fixture.posts >= 1000 && fixture.requests <= 1000);
    // Only a local, disposable cache. Never use the application Redis endpoint.
    assert.match(docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"), /^unix:\/\//);
    assert(!process.env.DOCKER_HOST || process.env.DOCKER_HOST.startsWith("unix://"));
    const id = docker("run", "--pull=never", "--rm", "-d", "-p", "127.0.0.1::6379",
        "redis:7.4-alpine", "redis-server", "--save", "", "--appendonly", "no");
    try {
        const { REDIS_CONFIG } = await import("../nodeServer/Controllers/src/config/redisConfig.js");
        const address = docker("port", id, "6379/tcp");
        assert.match(address, /^127\.0\.0\.1:\d+$/);
        const port = Number(address.split(":")[1]);
        assert(port > 1024 && port !== REDIS_CONFIG.port);
        Object.assign(REDIS_CONFIG, { host: "127.0.0.1", port, password: undefined });
        Object.assign(process.env, { jwt_sec: secret(), redis_sec: secret(), encryption_key: secret(),
            MAIL_ENCRYPTION_KEY: secret(), OTP_HMAC_KEY: secret(),
            SESSION_SECRET: secret(), NODE_ENV: "test", RATE_LIMIT_SECRET: secret(), RATE_LIMIT_OVERRIDES: "{}", TRUSTED_PROXY_IPS: "127.0.0.1",
            REDIS_HOST: "127.0.0.1", REDIS_PORT: String(port), FRONTEND_URLS: "https://client.test" });
        const { default: redis, connectRedis } = await import("../nodeServer/Controllers/src/config/redis.js");
        try {
            await connectRedis();
            await exercise(fixture, redis);
        } finally {
            if (redis.isOpen) redis.destroy();
        }
    } finally {
        docker("stop", "-t", "2", id);
    }
}

export async function loadApp() {
    // Keep listeners and background workers out of this HTTP-only test.
    const hooks = registerHooks({ load(url, context, next) {
        if (url.endsWith("/nodeServer/myServer.js")) return { shortCircuit: true, format: "module",
            source: "export const getIO = () => ({ sockets: {adapter: {rooms: new Map()}}, in: () => ({ disconnectSockets() {} }) });" };
        if (url.endsWith("/queue/myQue.js")) return { shortCircuit: true, format: "module",
            source: "export const emailQueue={}, likeQueue={}, commentLikeQue={};" };
        return next(url, context);
    } });
    try {
        return (await import("../nodeServer/Controllers/src/myApp.js")).default;
    } finally {
        hooks.deregister();
    }
}

async function exercise({ admin, uid, pid, measure, concurrency, posts, rateLimits }, redis) {
    const app = await loadApp();
    const { blocks } = await import("../nodeServer/Controllers/src/limits/runtime.js");
    await blocks.start();
    const { issueSession } = await import("../nodeServer/API/Login/activeSession.js");
    const sessions = [];
    for (let i = 1; sessions.length < (rateLimits ? 520 : 121); i++) {
        if (i % 101 === 0) continue;
        const sid = pid(i);
        await admin.execute("INSERT INTO user_sessions(session_id,user_id) VALUES (?,?)", [sid, uid(i)]);
        const jar = { sid, user: uid(i) };
        await issueSession({ body: {}, userIp: "127.0.0.1" }, {
            cookie(key, value) { jar[key] = encodeURIComponent(value); }
        }, jar.user, sid);
        sessions.push(jar);
    }
    const deadline = async () => (await admin.query("SELECT session_id,expires_at FROM session_credentials ORDER BY session_id"))[0];
    const before = await deadline();
    const server = app.listen(0, "127.0.0.1");
    const info = console.info;
    try {
        await once(server, "listening");
        console.info = () => {};
        const base = "http://127.0.0.1:" + server.address().port;
        if (rateLimits) {
            const { checkRateLimits } = await import("./rateLimitChecks.js");
            await checkRateLimits({ app, base, sessions, redis, concurrency, admin, server, issueSession });
            return;
        }
        let calls = 0;
        async function refresh(jar) {
            calls++;
            const res = await fetch(base + "/auth/refresh", { method: "POST",
                headers: { cookie: "myRefreshToken=" + jar.myRefreshToken, origin: "https://client.test" } });
            const data = await res.json();
            const cookies = res.headers.getSetCookie();
            if (res.status === 200) {
                assert.equal(data.user_id, jar.user);
                assert(data.expiresIn > 0 && data.expiresIn <= 900);
                assert.match(res.headers.get("cache-control"), /no-store/);
                assert.equal(cookies.length, 2);
                for (const line of cookies) {
                    assert(/; HttpOnly/.test(line) && /; Secure/.test(line) && /; SameSite=Strict/.test(line));
                    const [key, value] = line.split(";")[0].split("=");
                    if (key === "myRefreshToken") assert(jar[key] !== value);
                    jar[key] = value;
                }
            } else assert.equal(cookies.length, 0);
            return res.status;
        }
        async function read(path, jar, status = 200, method = "GET") {
            const res = await fetch(base + path, { method, headers: { cookie: "myAuthToken=" + jar.myAuthToken } });
            const data = await res.json();
            assert.equal(res.status, status, path);
            if (status === 201) assert.equal(data.userInfo.user_id, jar.user);
            if (status === 200 && method === "GET") assert(data.post?.length || data.pass?.post_id);
        }
        const times = [];
        let next = 0;
        await Promise.all(Array.from({ length: concurrency }, async () => {
            while (next < 96) {
                const jar = sessions[next++];
                const start = performance.now();
                assert.equal(await refresh(jar), 200);
                times.push(performance.now() - start);
            }
        }));
        times.sort((a,b) => a-b);
        console.log("96 renewals, p50/p95/p99 ms", [47, 91, 95].map(i => +times[i].toFixed(2)));
        assert.deepEqual(await deadline(), before);
        const first = sessions[0];
        const old = { ...first };
        const race = await Promise.all(Array.from({ length: 8 }, () => refresh(first)));
        assert.deepEqual(race.sort(), [200,401,401,401,401,401,401,401]);
        assert.equal(await refresh(old), 401);
        await read("/auth/checkAuth", first, 201);
        const directory = await fetch(base+"/readUser/chatDirectory?recipient=0000000002", {
            headers:{cookie:"myAuthToken="+first.myAuthToken}
        });
        assert.equal(directory.status,200);
        const grant = await directory.json();
        const context = JSON.parse(await redis.getDel("chat:directory:"+first.sid+":"+grant.ticket));
        assert.equal(context.me.user_id, first.user);
        assert.equal(context.peer.user_id, sessions[1].user);
        const python = pythonBridge(first);
        try {
            await python.ready();
            await read("/user/Logout", first, 200, "POST");
            await python.check("revoked");
            console.log("Refreshed cookie, FastAPI HTTP and idle WebSocket logout passed");
        } finally {
            python.stop();
        }
        await read("/readPost/getPost", first, 401);
        assert.equal(await refresh(first), 401);
        const { disableAccount } = await import("../nodeServer/API/Login/disableAccount.js");
        const disabled = pythonBridge(sessions[97]);
        try {
            await disabled.ready();
            await disableAccount(sessions[97].user);
            await disabled.check("revoked");
            await read("/auth/checkAuth", sessions[97], 401);
        } finally {
            disabled.stop();
        }
        assert.equal(await refresh(sessions[97]), 401);
        await redis.del("auth:session:" + sessions[98].sid);
        assert.equal(await refresh(sessions[98]), 401);
        while (calls < 120) assert.equal(await refresh(sessions[calls]), 200);
        assert.equal(await refresh(sessions[120]), 200);
        console.log("Rotation, replay, deadlines, logout, disabled account, missing key and shared IP passed");
        const viewer = i => sessions[1 + i % 95];
        await measure("HTTP feed", i => read("/readPost/getPost", viewer(i)));
        await measure("HTTP cursor", i => read("/readPost/getPost?cursorPost_sr=" + (50 + i * 29 % (posts - 100)), viewer(i)));
        await measure("HTTP detail", i => read("/readPost/getCrntPost?post_id=" + pid(21), viewer(i)));
        redis.destroy();
        await read("/readPost/getPost", viewer(0), 503);
        assert.equal(await refresh(viewer(0)), 503);
        console.log("Disconnected Redis denied access and renewal");
    } finally {
        console.info = info;
        server.closeAllConnections();
        server.close();
    }
}
