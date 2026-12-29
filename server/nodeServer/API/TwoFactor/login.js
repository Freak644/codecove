import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import redis from "../../Controllers/src/config/redis.js";
import { cookieOptions } from "../Login/accessTokens.js";
import { browserDevice, knownDevice } from "../Login/browserDevice.js";
import { challengeCookie, cookieToken, readReturn } from "./browser.js";
import { credentialStamp, digest, randomToken } from "./crypto.js";
import { endpoint, windowSeconds, fail, attempt, consume, lockedAccount } from "./state.js";

const key = token => "enx:totp:login:" + digest(token);
export async function discardChallenge(req) {
    const token = cookieToken(req.cookies?.[challengeCookie]);
    if (token) await redis.del(key(token));
}

export async function challenge(req,res,user,timeZone="UTC") {
    // This label binds both login steps to the same browser cookie jar.
    // No access, refresh or remembered-device credential exists at this step.
    const device = await browserDevice(req,res);
    const token = randomToken();
    const value = JSON.stringify({id:user.user_id,stamp:credentialStamp(user),timeZone,device});
    await discardChallenge(req);
    await redis.set(key(token),value,{EX:windowSeconds});
    res.cookie(challengeCookie,token,{...cookieOptions,maxAge:windowSeconds*1000});
}

async function pending(req) {
    const token = cookieToken(req.cookies?.[challengeCookie]);
    if (!token) return null;
    const value = await redis.get(key(token));
    if (!value) return null;
    const proof = JSON.parse(value);
    if (!proof.device || proof.device !== await knownDevice(req)) return null;
    return {...proof,key:key(token),value};
}

export const factorStatus = endpoint(async (req,res) => {
    const mode = await pending(req) ? "challenge" : await readReturn(database,req) ? "return" : null;
    res.json({mode});
});

export const cancelChallenge = endpoint(async (req,res) => {
    await discardChallenge(req);
    res.clearCookie(challengeCookie,cookieOptions);
    res.json({cancelled:true});
});

export async function verifyLogin(req,res) {
    const {mode,code} = req.body;
    const proof = mode === "challenge" ? await pending(req) : null;
    const previous = mode === "return" ? await readReturn(database,req) : null;
    const id = proof?.id || previous?.user_id;
    if (!id) fail(401,"Your sign-in expired. Sign in again.");
    const attempts = await attempt(id,res);
    const result = await withTransaction(database,async db => {
        const user = await lockedAccount(db,id);
        const stamp = credentialStamp(user);
        if (proof && stamp !== proof.stamp) fail(401,"Your account changed. Sign in again.");
        await consume(db,user,code,Boolean(proof));
        if (proof && await redis.getDel(proof.key) !== proof.value) fail(401,"Sign in again.");
        return {user,stamp,previous,device:proof?.device ?? previous.device_id,timeZone:proof?.timeZone || "UTC"};
    });
    await redis.del(attempts);
    return result;
}
