import redis from "../../Controllers/src/config/redis.js";
import { nowSeconds } from "./accessTokens.js";

// node-redis API, standalone Redis. Never rebuild a missing session from SQL.
function ready() {
    if (!redis.isReady) throw new Error("Session store unavailable");
}
export async function cacheSession(row, access, ip, create = false) {
    ready();
    if (!create) throw new Error("Only login may create a session");
    const expiry = Number(row.expires_at);
    if (expiry <= nowSeconds()) throw new Error("Session expired");
    const key = `auth:session:${row.session_id}`;
    const index = `auth:user:${row.user_id}:sessions`;
    await redis.eval(`
      redis.call('HSET',KEYS[1],'user_id',ARGV[1],'session_id',ARGV[2], 'device_id',ARGV[3],'expires_at',ARGV[4],'verified_device','1','adult',ARGV[6])
      redis.call('EXPIREAT',KEYS[1],ARGV[4])
      redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',ARGV[5])
      redis.call('ZADD',KEYS[2],ARGV[4],ARGV[2])
      local last=redis.call('ZRANGE',KEYS[2],-1,-1,'WITHSCORES')
      redis.call('EXPIREAT',KEYS[2],last[2])
      return 1`, {keys:[key,index], arguments:[row.user_id,row.session_id,row.device_id,expiry,nowSeconds(),row.adult === true ? 1 : 0].map(String)});
}
export async function cachedSession(sessionId) {
    ready();
    const [user_id, session_id, device_id, expiry, verified, adult] = await redis.hmGet(
        `auth:session:${sessionId}`, ["user_id", "session_id", "device_id", "expires_at", "verified_device","adult"]);
    if (session_id !== sessionId || !user_id || !device_id || !(Number(expiry) > nowSeconds())) return null;
    return { user_id, device_id, verifiedDevice: verified === "1", adult: adult === "1" };
}

export async function recentlyCached(claims) {
    const row = await cachedSession(claims.session_id);
    return Boolean(row && row.user_id === claims.user_id && row.device_id === claims.device_id);
}
export async function removeSessions(uid, ids) {
    ready();
    for (const sid of ids) {
        await redis.eval(`
          if redis.call('HGET',KEYS[1],'user_id') == ARGV[1] then redis.call('DEL',KEYS[1]) end
          redis.call('ZREM',KEYS[2],ARGV[2])
          redis.call('PUBLISH','auth:revoked',ARGV[2])
          return 1`, {keys:[`auth:session:${sid}`,`auth:user:${uid}:sessions`],arguments:[uid,sid]});
    }
}
