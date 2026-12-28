import { randomUUID } from "node:crypto";
import { generateSecret, generateURI } from "otplib";
import QRCode from "qrcode";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import redis from "../../Controllers/src/config/redis.js";
import { getIO } from "../../myServer.js";
import { verifiedAccount } from "../Settings/verification.js";
import { nowSeconds } from "../Login/accessTokens.js";
import { removeSessions, recentlyCached } from "../Login/sessionStore.js";
import { knownDevice } from "../Login/browserDevice.js";
import { remember, sendReturn, clearFactorCookies } from "./browser.js";
import { credentialStamp, digest, matchedStep, newRecoveryCodes, sealSecret } from "./crypto.js";
import { attempt, consume, endpoint, fail, incorrect, lockedAccount, windowSeconds } from "./state.js";

const setupKey = auth => "enx:totp:setup:" + auth.session_id;
function expired() { fail(409,"Setup expired or changed. Verify your identity again."); }

export const startSetup = endpoint(async (req,res) => {
    const {user_id} = req.authData;
    const verified = await verifiedAccount(req,res);
    if (!verified) return;
    const [[row]] = await database.execute(
        "SELECT SUBSTR(encrypted_secret,1,36) AS factor_id FROM user_2fa WHERE user_id=? AND enabled=1",[user_id]);
    const disable = req.body.action === "disable";
    if (Boolean(row) !== disable) fail(409,"Your two-factor settings changed. Reload Settings.");
    const id = randomUUID();
    const state = {id,disable,stamp:credentialStamp({...verified,user_id,...row})};
    const result = {id,disable,expiresIn:windowSeconds};
    if (!disable) {
        const secret = generateSecret();
        const uri = generateURI({issuer:"EchoNexy",label:verified.email,secret});
        result.qr = await QRCode.toDataURL(uri,{width:300,margin:4,errorCorrectionLevel:"M"});
        result.secret = secret;
        state.encrypted_secret = sealSecret(secret,user_id,id);
        result.canRemember = await knownDevice(req) === req.authData.device_id;
    }
    await redis.set(setupKey(req.authData),JSON.stringify(state),{EX:windowSeconds});
    res.json(result);
});

async function discard(auth, id) {
    return redis.eval(`
        local value = redis.call('GET',KEYS[1])
        if value and cjson.decode(value).id == ARGV[1] then return redis.call('DEL',KEYS[1]) end
        return 0`,{keys:[setupKey(auth)],arguments:[id]});
}
export const cancelSetup = endpoint(async (req,res) => {
    await discard(req.authData,req.body.id);
    res.json({cancelled:true});
});

async function updateFactor(db, user, pending, code) {
    const uid = user.user_id;
    if (pending.disable) {
        await consume(db,user,code,true);
        await db.execute("DELETE FROM totp_returns WHERE user_id=?",[uid]);
        await db.execute("DELETE FROM user_recovery_codes WHERE user_id=?",[uid]);
        await db.execute("UPDATE user_2fa SET enabled=0,encrypted_secret=NULL,last_used_step=NULL,enabled_at=NULL WHERE user_id=?",[uid]);
        return [];
    }
    const step = matchedStep({...pending,user_id:uid,factor_id:pending.id},code);
    if (step === null) incorrect();
    await db.execute(`INSERT INTO user_2fa(user_id,enabled,encrypted_secret,last_used_step,enabled_at)
        VALUES (?,1,?,?,CURRENT_TIMESTAMP) ON DUPLICATE KEY UPDATE enabled=1,encrypted_secret=?,
        last_used_step=?,enabled_at=CURRENT_TIMESTAMP`,[uid,pending.encrypted_secret,step,pending.encrypted_secret,step]);
    const codes = newRecoveryCodes();
    await db.execute("DELETE FROM user_recovery_codes WHERE user_id=?",[uid]);
    await db.execute("INSERT INTO user_recovery_codes(id,user_id,code_hash) VALUES " + codes.map(()=>"(?,?,?)").join(","),
        codes.flatMap(code => [randomUUID(),uid,digest(code)]));
    return codes;
}

export const finishSetup = endpoint(async (req,res) => {
    const {user_id,session_id,device_id} = req.authData;
    const pending = JSON.parse(await redis.get(setupKey(req.authData)));
    if (!pending || pending.id !== req.body.id) expired();
    const attempts = await attempt(user_id,res);
    const device = await knownDevice(req);
    const {others,codes,grant} = await withTransaction(database, async db => {
        const user = await lockedAccount(db,user_id);
        if (credentialStamp(user) !== pending.stamp || Boolean(user.factorEnabled) !== pending.disable) expired();
        const [[current]] = await db.execute(`SELECT s.session_id FROM user_sessions s JOIN session_credentials c ON c.session_id=s.session_id
            WHERE s.session_id=? AND s.user_id=? AND s.revoked=0 AND c.device_id=? AND c.expires_at>? FOR UPDATE`,
            [session_id,user_id,device_id,nowSeconds()]);
        if (!current || !await recentlyCached(req.authData)) fail(401,"Sign in again.");
        const codes = await updateFactor(db,user,pending,req.body.code);
        if (!await discard(req.authData,pending.id)) expired();
        const [sessions] = await db.execute(`SELECT s.session_id FROM user_sessions s JOIN session_credentials c ON c.session_id=s.session_id
            WHERE s.user_id=? AND s.session_id<>? AND s.revoked=0 AND c.expires_at>? FOR UPDATE`,[user_id,session_id,nowSeconds()]);
        const others = sessions.map(row => row.session_id);
        await removeSessions(user_id,others);
        if (others.length) await db.execute("UPDATE user_sessions SET revoked=1,revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND session_id<>? AND revoked=0",[user_id,session_id]);
        const grant = !pending.disable && device === device_id ? await remember(db,user_id,session_id,device_id) : null;
        return {others,codes,grant};
    });
    // Once committed, the one-time recovery codes must reach the caller even if cleanup fails.
    await redis.del(attempts).catch(()=>{});
    for (const id of others) getIO().in("session_"+id).disconnectSockets(true);
    clearFactorCookies(req,res);
    if (grant) sendReturn(res,grant);
    res.json({enabled:!pending.disable,recoveryCodes:codes});
});
