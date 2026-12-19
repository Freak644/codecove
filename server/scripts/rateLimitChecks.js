import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fork, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { Server } from "socket.io";
import { createRequire } from "node:module";
import { database } from "../nodeServer/Controllers/myConnectionFile.js";
import { activeSession } from "../nodeServer/API/Login/activeSession.js";
import { engine, blocks } from "../nodeServer/Controllers/src/limits/runtime.js";
import { blockKeys, digest, identities } from "../nodeServer/Controllers/src/limits/identity.js";
import { createEngine } from "../nodeServer/Controllers/src/limits/engine.js";
import { blockService } from "../nodeServer/Controllers/src/limits/blocks.js";
import initSockets from "../nodeServer/socketIO/index.js";
import { legacyComparison } from "./legacyCheckBenchmark.js";
import { issueCode, registrationKeys, verifyCode } from "../nodeServer/Controllers/src/limits/verification.js";
import { measureLimits } from "./limitMeasurements.js";

const client = createRequire(new URL("../../client/package.json", import.meta.url))("socket.io-client");
const status = "/auth/checkAuth";
const shared = "192.0.2.14";
const deadline = (redis, key) => redis.sendCommand(["PEXPIRETIME", key]);
const timeout = () => ({ signal: AbortSignal.timeout(10000) });

async function startPeer() {
    const child = fork(new URL("./ratePeer.js", import.meta.url), [], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    try {
        const [port] = await once(child, "message", timeout());
        return {
            url: "http://127.0.0.1:" + port,
            async stop() {
                if (!child.connected) return;
                const exit = once(child, "exit", timeout());
                child.disconnect();
                try {
                    const [code] = await exit;
                    assert.equal(code, 0);
                } catch (error) {
                    child.kill();
                    throw error;
                }
            },
        };
    } catch (error) {
        child.kill();
        throw error;
    }
}

function pythonBridge(jar) {
    const child = spawn(process.env.TEST_PYTHON || ".venv/bin/python", ["-m", "tests.rate_bridge"], {
        cwd: new URL("../pythonServer/", import.meta.url), stdio: ["pipe", "pipe", "inherit"],
        env: { ...process.env, AUTH_REDIS_URL: "redis://127.0.0.1:" + process.env.REDIS_PORT,
            CHAT_ALLOWED_ORIGINS: "https://client.test", MONGO_HOST: "127.0.0.1", MONGO_PORT: "1",
            MONGO_USERNAME: "test", MONGO_PASSWORD: "test", MONGO_DATABASE: "test" }
    });
    const output = createInterface({ input: child.stdout });
    child.stdin.write(jar.myAuthToken + "\n");
    return {
        async ready() { assert.equal((await once(output, "line", timeout()))[0], "READY"); },
        async blocked() {
            child.stdin.end("blocked\n");
            assert.equal((await once(output, "line", timeout()))[0], "PASS");
        },
        stop() { child.kill(); },
    };
}

function connectSocket(base, jar) {
    return client.io(base, { transports: ["websocket"], reconnection: false, forceNew: true,
        extraHeaders: { cookie: "myAuthToken=" + jar.myAuthToken } });
}

async function concurrentChecks(redis, actor) {
    const keys = identities(actor, "checkauth").keys;
    const [block, cooldown, history] = keys;
    const second = redis.duplicate();
    await second.connect();
    try {
        const another = createEngine(second, blocks);
        const check = i => (i % 2 ? engine : another).account(actor, "checkauth");
        const results = await measureLimits(redis, "simultaneous checks", 1000, 1000, check);
        assert.equal(results.filter(x => x.kind === "incident").length, 1);
        assert.equal(results.filter(x => x.kind === "allowed").length, 30);
        assert.equal(await redis.zCard(history), 1);
        const end = await deadline(redis, cooldown);
        const rejected = await measureLimits(redis, "cooldown", 500, 500, check);
        assert(rejected.every(item => item.kind === "cooldown"));
        assert.equal(await deadline(redis, cooldown), end);
        assert.equal(await redis.zCard(history), 1);

        // Only the disposable test schema and disposable Redis use accelerated expiry.
        for (const [index, seconds] of [120, 300, 600, 3600].entries()) {
            await redis.pExpire(cooldown, 1);
            await sleep(5);
            for (const bucket of keys.slice(4)) await redis.hSet(bucket, "tokens", "0");
            const batch = await measureLimits(redis, "incident " + (index + 2), 100, 100, check);
            const newEvents = batch.filter(item => item.incidents);
            assert.equal(newEvents.length, 1);
            assert.equal(newEvents[0].incidents, index + 2);
            assert.equal(Math.ceil(newEvents[0].ms / 1000), seconds);
        }
        assert.equal(await redis.exists([cooldown, history]), 0);
        const expiry = await deadline(redis, block);
        assert((await redis.pTTL(block)) > 3590000);
        const blocked = await measureLimits(redis, "blocked", 500, 500, check);
        assert(blocked.every(item => item.kind === "blocked"));
        assert.equal(await deadline(redis, block), expiry);
        return expiry;
    } finally { second.destroy(); }
}

export async function checkRateLimits({ base, sessions, redis, concurrency, admin, server, issueSession }) {
    assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.match(process.env.mySQL_DB, /^feed_test_[a-f0-9]{32}$/);
    assert.equal((await admin.query("SELECT DATABASE() db"))[0][0].db, process.env.mySQL_DB);
    const http = async (jar, { path = status, ip = shared, url = base, method = "GET", body } = {}) => {
        const headers = { "X-Forwarded-For": ip, "Content-Type": "application/json" };
        if (jar) headers.cookie = "myAuthToken=" + jar.myAuthToken + "; myRefreshToken=" + jar.myRefreshToken;
        const res = await fetch(url + path, { method, headers, body: JSON.stringify(body), ...timeout() });
        const data = await res.json();
        if (res.status === 429) {
            assert.equal(data.retryAfter, Number(res.headers.get("Retry-After")));
            assert(data.retryAfter > 0 && data.retryAfter <= 3600);
            assert.match(res.headers.get("cache-control"), /no-store/);
        }
        if (res.status === 201) assert.equal(data.userInfo.user_id, jar.user);
        return { status: res.status, code: data.code };
    };
    async function newLogin(jar, device) {
        const sid = randomUUID().replaceAll("-", "").slice(0, 21);
        const result = { sid, user: jar.user };
        await admin.execute("INSERT INTO user_sessions(session_id,user_id) VALUES (?,?)", [sid, jar.user]);
        await issueSession({ cookies: { myDeviceToken: device && decodeURIComponent(device) }, userIp: shared }, {
            cookie(name, value) { result[name] = encodeURIComponent(value); }
        }, jar.user, sid);
        return result;
    }

    const distinct = (i, url) => http(sessions[i], { url, ip: "198.18." + Math.floor(i / 250) + "." + (1 + i % 250) });
    await legacyComparison(redis, concurrency, distinct);
    for (let i = 0; i < 20; i++) await distinct(i);
    const baseline = await measureLimits(redis, "normal HTTP", 500, concurrency, distinct);
    assert(baseline.every(r => r.status === 201));
    const family = await measureLimits(redis, "500 shared-IP visits", 500, concurrency, i => http(sessions[i]), 25);
    assert(family.every(r => r.status === 201));

    const [a, b, multi, device, victim, rolling] = sessions.slice(500);
    const actor = await activeSession(decodeURIComponent(a.myAuthToken));
    const userKey = digest("user", a.user);
    const [block, cooldown, history] = blockKeys(userKey);
    const same = await newLogin(device, device.myDeviceToken);
    const same2 = await newLogin(device, device.myDeviceToken);
    const deviceResults = await measureLimits(redis, "shared device", 61, 1, i => http([device, same, same2][i % 3]));
    assert.equal(deviceResults.filter(r => r.status === 429).length, 1);
    const many = await Promise.all(Array.from({ length: 4 }, () => newLogin(multi)));
    const perUser = await measureLimits(redis, "four sessions", 101, concurrency, i => http(many[i % 4]));
    assert.equal(perUser.filter(r => r.status === 429).length, 1);

    const old = await activeSession(decodeURIComponent(rolling.myAuthToken));
    const oldKeys = identities(old, "checkauth").keys;
    await redis.zAdd(oldKeys[2], { score: Date.now() - 3605000, value: "expired" });
    await redis.expire(oldKeys[2], 3600);
    for (let i = 0; i < 31; i++) await engine.account(old, "checkauth");
    assert.equal(await redis.zCard(oldKeys[2]), 1);
    assert.equal(await redis.get(oldKeys[1]), "1");
    const crossSite = await fetch(base + status, { headers: {
        cookie: "myAuthToken=" + victim.myAuthToken, origin: "https://other.test",
    }, ...timeout() });
    assert.equal(crossSite.status, 403);
    const before = await redis.dbSize();
    for (let i = 0; i < 50; i++) {
        const fake = { myAuthToken: randomUUID() };
        assert.equal((await http(fake, { path: status + "?user_id=" + victim.user })).status, 401);
    }
    assert((await redis.dbSize()) <= before + 2);
    assert.equal(await redis.exists(blockKeys(digest("user", victim.user))), 0);
    for (let i = 0; i < 12; i++) {
        const result = await http(null, { method: "POST", path: "/auth/login", body: { user_id: victim.user } });
        assert.equal(result.status, i < 10 ? 400 : 429);
    }
    assert.equal((await http(victim)).status, 201);
    console.log("Invalid identity cardinality, invalid login, rolling expiry and shared limits passed");

    const [one, two] = ["a", "b"].map(id => registrationKeys(id, "example@example.invalid"));
    await issueCode(one, "answer");
    await issueCode(two, "answer");
    const attempts = await Promise.all(Array.from({ length: 6 }, () => verifyCode(one, "incorrect")));
    assert.equal(attempts.filter(([kind]) => kind === "limited").length, 2);
    assert.equal((await verifyCode(two, "answer"))[0], "verified");
    assert.equal((await verifyCode(two, "answer"))[0], "expired");
    for (const policy of ["network", "anonymous"]) {
        const burst = await Promise.all(Array.from({ length: 800 }, () => engine.network("192.0.2.233", policy)));
        assert(burst.some(r => r.kind === "limited" && r.ms > 0));
    }
    const links = await Promise.all(Array.from({ length: 20 }, () => engine.destination("oauthLink", victim.user)));
    assert.equal(links.filter(r => r.kind === "allowed").length, 1);
    assert.equal(links.filter(r => r.kind === "limited" && r.ms > 360000).length, 19);
    assert.equal(await redis.exists(blockKeys(digest("user", victim.user))), 0);
    console.log("OAuth link cooldown, OTP isolation, single use and short network and anonymous throttles passed");

    let peer = await startPeer();
    const io = new Server(server);
    initSockets(io);
    const socket = connectSocket(base, a);
    const python = pythonBridge(a);
    try {
        await Promise.all([once(socket, "connect", timeout()), python.ready()]);
        const other = sessions[510];
        const combined = await measureLimits(redis, "multi-process session HTTP", 60, concurrency,
            i => http(other, { url: i % 2 ? peer.url : base }));
        assert.equal(combined.filter(r => r.status === 201).length, 30);
        assert.equal(combined.filter(r => r.status === 429).length, 30);
        assert.equal(await redis.zCard(blockKeys(digest("user", other.user))[2]), 1);
        const expiry = await concurrentChecks(redis, actor);
        await python.blocked();
        const disconnected = once(socket, "disconnect", timeout());
        socket.emit("joinProfile", b.user);
        await disconnected;
        const denied = connectSocket(base, a);
        const [error] = await once(denied, "connect_error", timeout());
        assert.equal(error.data.code, "ACCOUNT_TEMPORARILY_BLOCKED");
        denied.close();
        assert.equal((await http(a, { ip: "192.0.2.16", url: peer.url })).code, "ACCOUNT_TEMPORARILY_BLOCKED");
        assert.equal((await http(b)).status, 201);
        assert.equal((await http(b, { path: "/readPost/getPost" })).status, 200);
        assert.equal((await http(a, { path: "/readPost/getPost" })).status, 429);
        assert.equal((await http(a, { method: "POST", path: "/auth/refresh" })).status, 429);
        assert.equal((await http(a, { method: "POST", path: "/user/Logout" })).status, 200);
        assert.equal((await http(a)).status, 401);
        const expired = await newLogin(a);
        delete expired.myAuthToken;
        assert.equal((await http(expired, { method: "POST", path: "/user/Logout" })).status, 200);
        assert.equal(await redis.exists("auth:session:" + expired.sid), 0);
        const again = await newLogin(a);
        await peer.stop();
        peer = await startPeer();
        assert.equal((await http(again, { url: peer.url })).status, 429);
        assert.equal(await deadline(redis, block), expiry);
        const [[recipient]] = await admin.execute("SELECT email FROM users WHERE user_id=?", [a.user]);
        const lookup = await http(again, { path: "/email/ForgotPassword", method: "POST", body: { Email: recipient.email } });
        assert.equal(lookup.status, 202);
        console.log("New device, logout, recovery routing, worker restart, FastAPI and both sockets passed");

        // Restore into a completely empty logical database on our disposable server.
        const cold = redis.duplicate({ database: 1 });
        await cold.connect();
        try {
            assert.equal(await cold.dbSize(), 0);
            await blockService(cold, database).recover();
            assert.equal(await deadline(cold, block), expiry);
        } finally { await cold.close(); }

        const pendingKeys = blockKeys(userKey);
        await redis.set(pendingKeys[3], String(expiry), { PXAT: Number(expiry) });
        const failing = blockService(redis, { query: async () => { throw new Error("test outage"); } });
        await assert.rejects(failing.persist(userKey, Number(expiry)));
        assert.equal(await deadline(redis, block), expiry);
        assert.equal(await redis.exists(pendingKeys[3]), 1);
        await blocks.persist(userKey, Number(expiry));
        assert.equal(await redis.exists(pendingKeys[3]), 0);
        redis.destroy();
        const outage = await http(b);
        assert.deepEqual(outage, { status: 503, code: "AUTH_SERVICE_UNAVAILABLE" });
        await redis.connect();
        await blocks.recover();
        assert.equal(await deadline(redis, block), expiry);
        await redis.pExpire(block, 1);
        await sleep(10);
        assert.equal((await http(again)).status, 201);
        assert.equal(await redis.exists([cooldown, history, block]), 0);
        console.log("Redis outage, absolute MySQL restoration and post-expiry checks passed");
    } finally {
        await peer.stop();
        python.stop();
        socket.close();
        io.disconnectSockets(true);
        io.engine.close();
    }
}
