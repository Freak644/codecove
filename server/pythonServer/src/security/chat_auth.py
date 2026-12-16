import asyncio
import os
import re
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass

import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from redis.exceptions import RedisError

router = APIRouter(prefix='/chat')

@dataclass(frozen=True)
class Identity:
    user_id: str
    session_id: str
    device_id: str
    exp: int

@asynccontextmanager
async def auth_lifespan(app):
    # Use a dedicated connection pool per worker, not per request.
    key = os.environ['encryption_key']
    if not re.fullmatch(r'[0-9a-fA-F]{64}', key):
        raise ValueError('Invalid encryption key')
    app.state.auth_cipher = AESGCM(bytes.fromhex(key))
    app.state.auth_secret = os.environ['jwt_sec']
    if not app.state.auth_secret:
        raise ValueError('Missing JWT secret')
    client = Redis.from_url(os.environ['AUTH_REDIS_URL'], decode_responses=True,
                            max_connections=50, socket_timeout=2, socket_connect_timeout=2)
    app.state.auth_redis = client
    try:
        await client.ping()
        yield
    finally:
        await client.aclose()

async def authenticate(app, cookie):
    if not isinstance(cookie, str) or len(cookie)>8192 or not re.fullmatch(r'[0-9a-fA-F]{24}:(?:[0-9a-fA-F]{2})+:[0-9a-fA-F]{32}', cookie):
        raise HTTPException(401, 'Invalid token')
    try:
        iv, data, tag = map(bytes.fromhex, cookie.split(':'))
        token = app.state.auth_cipher.decrypt(iv, data+tag, None).decode()
        claims = jwt.decode(token, app.state.auth_secret, algorithms=['HS256'],
                            issuer='echonexy-auth', audience='echonexy-chat',
                            options={'require':['exp','iat','user_id','session_id','device_id']})
        if any(not isinstance(claims[k], str) or not claims[k] for k in ('user_id','session_id','device_id')):
            raise ValueError('Invalid claims')
        if type(claims['exp']) is not int or type(claims['iat']) is not int or not 0 < claims['exp']-claims['iat'] <= 900:
            raise ValueError('Invalid lifetime')
        identity = Identity(**{k:claims[k] for k in ('user_id','session_id','device_id','exp')})
    except Exception:
        raise HTTPException(401, 'Invalid token') from None
    await verify_session(app, identity)
    return identity

async def verify_session(app, identity):
    if identity.exp <= time.time():
        raise HTTPException(401, 'Token expired')
    try:
        uid, sid, device, expiry = await app.state.auth_redis.hmget(
            f'auth:session:{identity.session_id}', 'user_id','session_id','device_id','expires_at')
    except RedisError:
        raise HTTPException(503, 'Session service unavailable') from None
    if (uid,sid,device)!=(identity.user_id,identity.session_id,identity.device_id) or not expiry or int(expiry)<=time.time():
        raise HTTPException(401, 'Session revoked')

async def check_auth(request: Request):
    return await authenticate(request.app, request.cookies.get('myAuthToken'))

# Atomic token bucket: burst 3, refill 1/s, 20 rejected attempts in 60s -> 1h block.
RATE = '''
local blocked=redis.call('TTL',KEYS[3])
if blocked>=0 then return {0,math.max(1,blocked)} end
local t=redis.call('TIME'); local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
local v=redis.call('HMGET',KEYS[1],'tokens','at')
local tokens=math.min(3,tonumber(v[1] or '3')+math.max(0,now-tonumber(v[2] or now))/1000)
if tokens>=1 then
 redis.call('HSET',KEYS[1],'tokens',tokens-1,'at',now); redis.call('EXPIRE',KEYS[1],60); return {1,0}
end
local n=redis.call('INCR',KEYS[2]); if n==1 then redis.call('EXPIRE',KEYS[2],60) end
if n>=20 then redis.call('SET',KEYS[3],'1','EX',3600); return {0,3600} end
return {0,1}
'''

async def limit_message(app, identity):
    base=f'chat:rate:{{{identity.user_id}}}'
    try:
        allowed, retry = await app.state.auth_redis.eval(RATE,3,base+':bucket',base+':violations',base+':blocked')
    except RedisError:
        raise HTTPException(503,'Rate limiter unavailable') from None
    if not allowed:
        raise HTTPException(429,'Message rate exceeded',headers={'Retry-After':str(retry)})

@router.get('/auth-test')
async def auth_test(request: Request):
    identity=await check_auth(request)
    return {'user_id':identity.user_id,'session_id':identity.session_id}

@router.websocket('/ws-test')
async def websocket_test(ws: WebSocket):
    # Test transport only: never stores or delivers messages.
    origins=set(os.environ.get('CHAT_ALLOWED_ORIGINS','').split(','))-{''}
    if ws.headers.get('origin') not in origins:
        await ws.close(code=1008)
        return
    try:
        identity=await authenticate(ws.app,ws.cookies.get('myAuthToken'))
    except HTTPException:
        await ws.close(code=1008)
        return
    await ws.accept()
    try:
        while True:
            # Polling fallback catches revocation even if Pub/Sub is missed.
            await verify_session(ws.app,identity)
            try:
                data=await asyncio.wait_for(ws.receive_text(),timeout=30)
            except TimeoutError:
                continue
            await verify_session(ws.app,identity)
            if len(data)>4096:
                await ws.close(code=1009); return
            try:
                await limit_message(ws.app,identity)
            except HTTPException as exc:
                if exc.status_code!=429: raise
                await ws.send_json({'error':'rate_limit','retry_after':exc.headers['Retry-After']}); continue
            await ws.send_json({'accepted':True,'test_only':True})
    except WebSocketDisconnect:
        pass
    except HTTPException as exc:
        await ws.close(code=1013 if exc.status_code==503 else 1008)
