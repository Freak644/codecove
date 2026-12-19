-- All authenticated keys use the same account hash tag. IP calls have one key.
-- Return decision, remaining milliseconds, scope, incident number, absolute end.
local mode = ARGV[1]
local first = mode == 'ip' and 1 or 5
if mode ~= 'ip' and mode ~= 'security' then
    local blocked = redis.call('PTTL', KEYS[1])
    if blocked == -1 then return redis.error_reply('invalid block expiry') end
    if blocked >= 0 then return {'blocked', blocked} end
    if mode == 'checkauth' then
        local ttl = redis.call('PTTL', KEYS[2])
        if ttl >= 0 then return {'cooldown', ttl} end
    end
end

local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
local policies = cjson.decode(ARGV[2])
local after = {}
local wait = 0
local exhausted = ''
-- Preview all costs before charging any scope. At most three buckets.
for i, bucket in ipairs(policies) do
    local key = KEYS[first + i - 1]
    local state = redis.call('HMGET', key, 'tokens', 'at')
    local rate = bucket.refillPerMinute / 60000
    local elapsed = math.max(0, now - tonumber(state[2] or now))
    local tokens = math.min(bucket.capacity, tonumber(state[1] or bucket.capacity) + elapsed * rate)
    after[i] = tokens - bucket.cost
    if after[i] < 0 then
        local retry = math.ceil(-after[i] / rate)
        if retry > wait then
            wait = retry
            exhausted = bucket.scope
        end
    end
end

if wait == 0 then
    for i, bucket in ipairs(policies) do
        local key = KEYS[first + i - 1]
        local ttl = math.ceil(bucket.capacity * 60000 / bucket.refillPerMinute)
        redis.call('HSET', key, 'tokens', tostring(after[i]), 'at', now)
        redis.call('PEXPIRE', key, ttl)
    end
    return {'allowed', 0}
end
if mode ~= 'checkauth' then return {'limited', wait, exhausted} end

-- This branch can run only once per incident, even across concurrent workers.
local rules = cjson.decode(ARGV[3])
local window = rules.windowSeconds * 1000
redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[3]) + 1
local cooldown = rules.cooldownSeconds[count]
if cooldown then
    redis.call('SET', KEYS[2], count, 'EX', cooldown)
    redis.call('ZADD', KEYS[3], now, tostring(now))
    redis.call('PEXPIRE', KEYS[3], window)
    return {'incident', redis.call('PTTL', KEYS[2]), exhausted, count}
end

local deadline = now + rules.blockSeconds * 1000
redis.call('SET', KEYS[1], 'checkauth', 'PXAT', deadline, 'NX')
-- A short-lived outbox entry survives a worker crash before the MySQL upsert.
redis.call('SET', KEYS[4], tostring(deadline), 'PXAT', deadline)
redis.call('DEL', KEYS[2], KEYS[3])
for i = first, #KEYS do redis.call('DEL', KEYS[i]) end
return {'created', redis.call('PTTL', KEYS[1]), exhausted, count, deadline}
