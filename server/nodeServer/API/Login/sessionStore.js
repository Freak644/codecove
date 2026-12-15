import redis from "../../Controllers/src/config/redis.js";
import { nowSeconds } from "./accessTokens.js";

// SQL owns revocation and refresh credentials. Redis mirrors active records and can be rebuilt on use.
const mirror = `
local now, expiry, accessExpiry = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
if expiry <= now then return 0 end
local last = tonumber(redis.call('HGET',KEYS[1],'last_active') or '0')
local previous = tonumber(redis.call('HGET',KEYS[1],'access_expires_at') or '0')
if last + 60 > now and previous >= accessExpiry and redis.call('ZSCORE',KEYS[2],ARGV[5]) and redis.call('EXISTS',KEYS[3]) == 1 then return 0 end
redis.call('HSET',KEYS[1],'user_id',ARGV[4],'session_id',ARGV[5],'device_id',ARGV[6],
    'created_at',ARGV[7],'expires_at',expiry,'last_active',now)
if accessExpiry >= previous then
    redis.call('HSET',KEYS[1],'access_expires_at',accessExpiry)
end
redis.call('HDEL',KEYS[1],'jwt','refresh_token_hash')
redis.call('EXPIREAT',KEYS[1],expiry)
redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)
redis.call('ZADD',KEYS[2],expiry,ARGV[5])
redis.call('HSETNX',KEYS[3],'first_seen',now)
redis.call('HSET',KEYS[3],'device_name',ARGV[10],'browser',ARGV[11],'os',ARGV[12],'last_ip',ARGV[13],'last_seen',now)
for i=2,3 do
    local ttl=redis.call('TTL',KEYS[i])
    if ttl < expiry-now then redis.call('EXPIREAT',KEYS[i],expiry) end
end
return 1`;

async function updateMirror(action) {
    if (!redis.isReady) return;
    try { await action(); }
    catch { console.warn("Auth session Redis update unavailable"); }
}
export async function cacheSession(row, access, ip) {
    const uid = row.user_id, sid = row.session_id, device = row.device_id;
    await updateMirror(async () => redis.eval(mirror, {
        keys: ["auth:session:" + sid, "auth:user:" + uid + ":sessions", "auth:device:" + uid + ":" + device],
        arguments: [nowSeconds(), row.expires_at, access.claims.exp, uid, sid, device, row.created_epoch,
            "", "", row.device_type || "Browser", row.browser || "", row.os || "", ip || row.ip || ""].map(String)
    }));
}
// A fresh mirror needs no writes. SQL still decides revocation after an outage or snapshot restore.
export async function recentlyCached(claims) {
    if (!redis.isReady) return false;
    try {
        const [uid, device, last, exp] = await redis.hmGet("auth:session:" + claims.session_id,
            ["user_id", "device_id", "last_active", "access_expires_at"]);
        return uid === claims.user_id && device === claims.device_id &&
            Number(last) + 60 > nowSeconds() && Number(exp) >= claims.exp;
    } catch {
        return false;
    }
}

export async function removeSessions(uid, ids) {
    if (!ids.length) return;
    await updateMirror(async () => {
        for (let i = 0; i < ids.length; i += 100) {
            const batch = ids.slice(i, i + 100);
            await redis.multi().del(batch.map(id => "auth:session:" + id)).zRem("auth:user:" + uid + ":sessions", batch).exec();
        }
    });
}
