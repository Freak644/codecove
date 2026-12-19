import asyncio
import os
import re
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass

import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pathlib import Path
from urllib.parse import unquote
from .enforcement import chat_request, configure, digest, network, restricted, verify_account, UNAVAILABLE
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
    client = configure(app)
    app.state.message_limit = client.register_script(Path(__file__).with_name("chat_message.lua").read_text())
    app.state.auth_redis = client
    try:
        await client.ping()
        yield
    finally:
        await client.aclose()

async def authenticate(app, cookie):
    if isinstance(cookie, str) and len(cookie) <= 8192:
        cookie = unquote(cookie)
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
    if await verify_account(app, identity) <= time.time():
        raise HTTPException(401, "Session revoked")


async def identify(connection):
    await network(connection)
    try:
        identity = await authenticate(connection.app, connection.cookies.get("myAuthToken"))
        policy = "chatSocket" if isinstance(connection, WebSocket) else "chatRead"
        await chat_request(connection.app, identity, policy)
        return identity
    except HTTPException as error:
        if error.status_code == 401:
            await network(connection, "anonymous")
        raise


async def check_auth(request: Request):
    return await identify(request)


async def limit_message(app, identity):
    account = digest(app.state.limit_secret, "user", identity.user_id)
    base = f"enx:chat:{{{account}}}:"
    try:
        allowed, retry = await app.state.message_limit(
            keys=[base + "bucket", base + "violations", base + "blocked",
                  f"enx:abuse:{{{account}}}:block"])
    except RedisError:
        raise HTTPException(503, UNAVAILABLE) from None
    if allowed == -1:
        raise restricted(retry, blocked=True)
    if not allowed:
        raise restricted(retry)


@router.get('/auth-test')
async def auth_test(request: Request):
    await check_auth(request)
    return {"success": True}

@router.websocket('/ws-test')
async def websocket_test(ws: WebSocket):
    # Test transport only: never stores or delivers messages.
    origins=set(os.environ.get('CHAT_ALLOWED_ORIGINS','').split(','))-{''}
    if ws.headers.get('origin') not in origins:
        await ws.close(code=1008)
        return
    try:
        identity = await identify(ws)
    except HTTPException as error:
        await ws.close(code=1013 if error.status_code == 503 else 1008)
        return
    await ws.accept()
    try:
        while True:
            # Polling fallback catches revocation even if Pub/Sub is missed.
            try:
                data = await asyncio.wait_for(ws.receive_text(), timeout=30)
            except TimeoutError:
                await verify_session(ws.app, identity)
                continue
            await verify_session(ws.app,identity)
            if len(data)>4096:
                await ws.close(code=1009); return
            try:
                await limit_message(ws.app,identity)
            except HTTPException as exc:
                if exc.status_code != 429 or exc.detail.get("code") == "ACCOUNT_TEMPORARILY_BLOCKED":
                    raise
                await ws.send_json({'error':'rate_limit','retry_after':exc.headers['Retry-After']}); continue
            await ws.send_json({'accepted':True,'test_only':True})
    except WebSocketDisconnect:
        pass
    except HTTPException as exc:
        await ws.close(code=1013 if exc.status_code==503 else 1008)
