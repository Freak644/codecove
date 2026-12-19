local account = redis.call('PTTL', KEYS[4])
if account == -1 then return redis.error_reply('invalid block expiry') end
if account >= 0 then return {-1, account} end
-- A chat-only penalty. Rejections during this block do not change its expiry.
local ttl = redis.call('PTTL', KEYS[3])
if ttl >= 0 then return {0, ttl} end
if redis.call('SET', KEYS[1], '1', 'PX', 3000, 'NX') then return {1, 0} end
local count = redis.call('INCR', KEYS[2])
if count == 1 then redis.call('EXPIRE', KEYS[2], 60) end
if count >= 20 then
    redis.call('SET', KEYS[3], '1', 'EX', 3600, 'NX')
    redis.call('DEL', KEYS[2])
    return {0, redis.call('PTTL', KEYS[3])}
end
return {0, redis.call('PTTL', KEYS[1])}
