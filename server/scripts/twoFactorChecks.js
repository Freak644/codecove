// Only run inside checkNotifications.sh --two-factor. No application credentials.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import mysql from "mysql2/promise";
import { createClient } from "redis";
import { generateSync } from "otplib";
import { openMail } from "../nodeServer/Controllers/src/queue/secureMail.js";
import { exerciseBrowser } from "../../client/tests/twoFactor.browser.mjs";

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
for (const name of ["MAIL_ENCRYPTION_KEY","OTP_HMAC_KEY","TOTP_ENCRYPTION_KEY","RATE_LIMIT_SECRET","jwt_sec","encryption_key","pepper_sec","SESSION_SECRET"]) {
    process.env[name] = randomBytes(32).toString("hex");
}
Object.assign(process.env,{NODE_ENV:"test",FRONTEND_URL:"http://127.0.0.1",TRUSTED_PROXY_IPS:"",
    RATE_LIMIT_OVERRIDES:JSON.stringify({ip:{verifyPassword:{capacity:120,refillPerMinute:120}}})});
const socketPath = dir + "/mysql.sock";
const redis = createClient({socket:{path:dir+"/redis.sock",reconnectStrategy:false}});
const connection = await mysql.createConnection({socketPath,user:"root",multipleStatements:true});
let db;
try {
    await connection.query(await readFile("nodeServer/mySQL/init.sql","utf8"));
    await connection.query(await readFile("nodeServer/mySQL/two-factor.sql","utf8"));
    db = mysql.createPool({socketPath,user:"root",database:"echonexy_db",connectionLimit:6});
    await redis.connect();
    const password = randomBytes(18).toString("hex");
    const {hashPassword} = await import("../nodeServer/API/Secure/passwords.js");
    await db.execute("INSERT INTO users(user_id,username,name,email,password) VALUES ('alice','alice','Alice','alice@gmail.com',?)",[await hashPassword(password)]);
    let email;
    globalThis.factorFixture = {db,redis,async add(name,ticket) {
        if (ticket.tempLate==="settings") email = openMail(ticket,await redis.get(ticket.slot)).infoObj.otp;
    }};
    const fixtures = {
        "myServer.js":"export const getIO=()=>({in:()=>({disconnectSockets(){}})});",
        "Controllers/myConnectionFile.js":"export const database=globalThis.factorFixture.db;",
        "Controllers/src/config/redis.js":"export default globalThis.factorFixture.redis;",
        "Controllers/src/queue/myQue.js":"export const emailQueue=globalThis.factorFixture,likeQueue={},commentLikeQue={};"
    };
    const hooks = registerHooks({load(url,ctx,next) {
        const path = url.split("/nodeServer/")[1];
        if (Object.hasOwn(fixtures,path)) return {shortCircuit:true,format:"module",source:fixtures[path]};
        return next(url,ctx);
    }});
    const {default:app} = await import("../nodeServer/Controllers/src/myApp.js");
    const {OAuthLogin} = await import("../nodeServer/API/AdditionalAuth/handleOAuth.js");
    const {createRecoveryToken} = await import("../nodeServer/API/Secure/recoveryTokens.js");
    const {disableAccount} = await import("../nodeServer/API/Login/disableAccount.js");
    hooks.deregister();
    const {blocks} = await import("../nodeServer/Controllers/src/limits/runtime.js");
    await blocks.start();
    const {blockKeys,digest} = await import("../nodeServer/Controllers/src/limits/identity.js");
    const identity = digest("user","alice");
    await exerciseBrowser({app,password,db,redis,OAuthLogin,email:()=>email,
        resetToken:()=>createRecoveryToken(db,{user_id:"alice",username:"alice",email:"alice@gmail.com"}),
        disableAccount,
        attemptsKey:"enx:totp:{"+identity+"}:attempts",blockKey:blockKeys(identity)[0],
        generate:(secret,offset=0)=>generateSync({secret,epoch:Math.floor(Date.now()/1000)+offset})});
} finally {
    await db?.end();
    if(redis.isOpen) redis.destroy();
    await connection.end();
}
