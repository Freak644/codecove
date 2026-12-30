// Invoked only by checkNotifications.sh --articles with disposable Unix sockets.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import mysql from "mysql2/promise";
import { createClient } from "redis";
import { nanoid } from "nanoid";
import { checkUpgrade, checkWrites, checkFeed } from "./articleStorageChecks.js";

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
const socketPath = dir + "/mysql.sock";
const connection = await mysql.createConnection({socketPath,user:"root",multipleStatements:true});
const redis = createClient({socket:{path:dir+"/redis.sock",reconnectStrategy:false}});
let db, http;
try {
    await connection.query(await readFile("nodeServer/mySQL/init.sql","utf8"));
    const schema = await readFile("nodeServer/mySQL/articles.sql","utf8");
    await connection.query(schema);
    await checkUpgrade(connection,schema);
    db = mysql.createPool({socketPath,user:"root",database:"echonexy_db",connectionLimit:6});
    await redis.connect();
    for (const name of ["MAIL_ENCRYPTION_KEY","OTP_HMAC_KEY","TOTP_ENCRYPTION_KEY","RATE_LIMIT_SECRET",
        "jwt_sec","encryption_key","pepper_sec","SESSION_SECRET"]) {
        process.env[name] = randomBytes(32).toString("hex");
    }
    Object.assign(process.env,{NODE_ENV:"test",FRONTEND_URLS:"http://localhost:8080",TRUSTED_PROXY_IPS:"127.0.0.1"});
    // Keep the normal decoding, image re-encoding, DB authorization and HTTP media handler.
    const images = new Map();
    globalThis.articleFixture = {db,redis,storage:{
        uploader:{
            async upload(path, {public_id,type}) {
                images.set(public_id+".webp","data:image/webp;base64,"+(await readFile(path)).toString("base64"));
                return {public_id,type};
            },
            async destroy(id) {
                images.delete(id+".webp");
                return {result:"ok"};
            },
        },
        url:key => images.get(key),
    }};
    const fixtures = {
        "myServer.js":"export const getIO=()=>({to(){return this;},emit(){}});",
        "Controllers/myConnectionFile.js":"export const database=globalThis.articleFixture.db;",
        "Controllers/src/config/redis.js":"export default globalThis.articleFixture.redis;",
        "Controllers/src/queue/myQue.js":"export const emailQueue={},likeQueue={},commentLikeQue={};",
        "API/Promulgation/cloudinary.js":"export const cloudinary=globalThis.articleFixture.storage;",
    };
    const hooks = registerHooks({load(url,ctx,next) {
        const path = url.split("/nodeServer/")[1];
        if (Object.hasOwn(fixtures,path)) return {shortCircuit:true,format:"module",source:fixtures[path]};
        return next(url,ctx);
    }});
    const {default:app} = await import("../nodeServer/Controllers/src/myApp.js");
    const {issueSession} = await import("../nodeServer/API/Login/activeSession.js");
    const {blocks} = await import("../nodeServer/Controllers/src/limits/runtime.js");
    hooks.deregister();
    await blocks.start();
    http = app.listen(0,"127.0.0.1");
    await once(http,"listening");
    const accounts = [];
    for (const username of ["alice","bruno"]) {
        const uid = randomUUID();
        const sid = nanoid();
        const actor = {testPort:http.address().port};
        await db.execute("INSERT INTO users(user_id,name,username,email) VALUES (?,?,?,?)",
            [uid, username, username, username+"@example.invalid"]);
        await db.execute("INSERT INTO user_sessions(user_id,session_id) VALUES (?,?)",[uid,sid]);
        await issueSession({body:{},userIp:"127.0.0.1"},{cookie(name,value) {
            const key = {myAuthToken:"cookie",myDeviceToken:"browserCookie",myRefreshToken:"refreshCookie"}[name];
            if (key) actor[key] = encodeURIComponent(value);
        }},uid,sid);
        accounts.push(actor);
    }
    await checkWrites(db,accounts);
    const test = spawn(process.execPath,["tests/articles.live.mjs"],{
        cwd:"../client",stdio:["pipe","inherit","inherit"],env:{...process.env,ARTICLE_TEST:"isolated"},
    });
    test.stdin.end(JSON.stringify(accounts));
    const [code] = await once(test,"exit");
    assert.equal(code,0);
    assert.equal(images.size,3);
    await checkFeed(db,accounts[0]);
} finally {
    http?.close();
    http?.closeAllConnections();
    await db?.end();
    if (redis.isOpen) redis.destroy();
    await connection.end();
}
