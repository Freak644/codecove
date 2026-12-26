import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import mysql from "mysql2/promise";

const { values } = parseArgs({ options: {
    sessions: { type: "boolean" },
    "rate-limits": { type: "boolean" },
    users: { type: "string", default: "10000" },
    posts: { type: "string", default: "20000" },
    concurrency: { type: "string", default: "4" },
    requests: { type: "string", default: "200" },
} });
const users = Number(values.users), posts = Number(values.posts);
const rateLimits = values["rate-limits"];
assert(!(values.sessions && rateLimits), "Choose --sessions or --rate-limits");
const concurrency = Number(values.concurrency), requests = Number(values.requests);
for (const [n, min, max] of [[users, 100, 1000000], [posts, 100, 1000000], [concurrency, 1, 16], [requests, 10, 5000]]) {
    assert(Number.isSafeInteger(n) && n >= min && n <= max, "Invalid benchmark size");
}

const schema = "feed_test_" + randomUUID().replaceAll("-", "");
const host = process.env.mySQL_host;
assert(["localhost", "127.0.0.1", "::1"].includes(host), "Local MySQL only");
const admin = await mysql.createConnection({
    host, user: process.env.mySQL_user, password: process.env.mySQL_password, multipleStatements: true,
});
let created = false;
let pool;
const uid = n => String(n).padStart(36, "0");
const pid = n => String(n).padStart(21, "0");

async function seed(count, insert) {
    for (let offset = 0; offset < count; offset += 5000) {
        await admin.query(insert + ` FROM (SELECT n + ? AS i FROM seq WHERE n <= ?) batch`, [offset, count - offset]);
    }
}

async function prepare() {
    await admin.query("CREATE DATABASE " + schema);
    created = true;
    const sql = await readFile(new URL("../nodeServer/mySQL/init.sql", import.meta.url), "utf8");
    const prefix = "CREATE DATABASE `echonexy_db`;\nUSE `echonexy_db`;";
    assert(sql.includes(prefix));
    await admin.query(sql.replace(prefix, "USE " + schema + ";"));
    await admin.query(`SET SESSION cte_max_recursion_depth=5001;
        CREATE TEMPORARY TABLE seq (n INT PRIMARY KEY);
        INSERT INTO seq WITH RECURSIVE numbers(n) AS
        (SELECT 1 UNION ALL SELECT n+1 FROM numbers WHERE n < 5000) SELECT n FROM numbers`);
    await seed(users, `INSERT INTO users (user_id, username, name, email, acStatus)
        SELECT LPAD(i,36,'0'), LPAD(i,10,'0'), CONCAT('User ',i), CONCAT(LPAD(i,10,'0'),'@example.invalid'), MOD(i,101)<>0`);
    console.log("Seeded users", users);
    await seed(posts, `INSERT INTO posts(post_sr, post_id, user_id, images_url, caption, moderationLevel, post_moment, status)
        SELECT i, LPAD(i,21,'0'), LPAD(1+MOD(i*137,${users}),36,'0'), '[]', REPEAT('x',IF(MOD(i,10),240,2400)),
        0, IF(MOD(i,10),'bugs','article'), IF(MOD(i,17),'published','draft')`);
    await admin.query(`INSERT INTO tags (tag_name) VALUES ('mysql'),('javascript');
        INSERT INTO post_tags(post_id, tag_id) SELECT post_id, 1 FROM posts WHERE MOD(post_sr,3)=0;
        INSERT INTO post_tags(post_id, tag_id) SELECT post_id, 2 FROM posts WHERE MOD(post_sr,5)=0;
        INSERT INTO post_reaction_pending(target_id,user_id,like_delta) SELECT post_id,user_id,1 FROM likes WHERE MOD(post_id,20)=0;
        INSERT INTO follows(follower_id,following_id) SELECT '${uid(1)}', user_id FROM users WHERE username BETWEEN '0000000002' AND '0000000100'`);
    for (const [table, mod] of [["likes", 2], ["dislikes", 7], ["savePost", 3], ["post_views", 4], ["postReports", 79]]) {
        await admin.query(`INSERT INTO ${table} (user_id,post_id)
            SELECT LPAD(1+MOD(post_sr,47),36,'0'),post_id FROM posts WHERE MOD(post_sr,${mod})=0`);
    }
    await admin.query("ANALYZE TABLE posts,users,post_reaction_pending,likes,dislikes,post_views,savePost,postReports,post_tags,follows");
    console.log("Seeded posts", posts);
}

async function measure(label, call) {
    for (let i = 0; i < 10; i++) await call(i);
    const durations = [];
    let next = 0;
    const start = performance.now();
    await Promise.all(Array.from({length:concurrency}, async () => {
        while (next < requests) {
            const index = next++;
            const before = performance.now();
            await call(index);
            durations.push(performance.now() - before);
        }
    }));
    const elapsed = performance.now() - start;
    durations.sort((a,b) => a-b);
    const percentile = p => +durations[Math.ceil(requests * p) - 1].toFixed(2);
    console.log({label, requests, concurrency, p50ms:percentile(.5), p95ms:percentile(.95), p99ms:percentile(.99),
        readsPerSecond:Math.round(requests * 1000 / elapsed)});
}

try {
    await prepare();
    process.env.mySQL_DB = schema;
    process.env.mySQL_limit = String(concurrency);
    pool = (await import("../nodeServer/Controllers/myConnectionFile.js")).database;
    if (values.sessions || rateLimits) {
        const { checkSessions } = await import("./sessionChecks.js");
        await checkSessions({ admin, uid, pid, measure, concurrency, posts, requests, users, rateLimits });
    } else {
        await measureQueries();
    }
} finally {
    await pool?.end();
    if (created) await admin.query("DROP DATABASE " + schema);
    await admin.end();
}

async function measureQueries() {
    const { readPosts, readPost } = await import("../nodeServer/API/usersPOSTAPIs/readThings/getPostFeed/queries.js");
    const viewer = i => uid(1 + i % 47);
    const depth = i => String(50 + (i * 1037) % (posts - 50));
    await measure("first page", async i => assert.equal((await readPosts(viewer(i), null, 11)).length, 11));
    await measure("cursor page", async i => assert.equal((await readPosts(viewer(i), depth(i), 11)).length, 11));
    await measure("detail", async i => {
        const n = 1 + (i * 1037) % (posts - 1);
        const row = await readPost(viewer(i), pid(n));
        assert.equal(Boolean(row), n % 17 !== 0 && (1 + n * 137 % users) % 101 !== 0);
    });
}
