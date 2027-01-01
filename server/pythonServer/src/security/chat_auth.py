import asyncio
import logging
import os
import re
import time
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass

import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pathlib import Path
from urllib.parse import unquote, urlsplit
from .enforcement import chat_request, configure, digest, network, restricted, verify_account, UNAVAILABLE
from redis.exceptions import RedisError

router = APIRouter(prefix='/chat')

@dataclass(frozen=True)
class Identity:
    user_id: str
    session_id: str
    device_id: str
    exp: int

async def watch_revocations(client, sessions, rooms):
    # One subscription per worker. Session checks remain authoritative on reconnect.
    while True:
        try:
            async with client.pubsub() as channel:
                await channel.subscribe("auth:revoked", "chat:changed","chat:mail")
                while True:
                    event = await channel.get_message(ignore_subscribe_messages=True, timeout=1)
                    if event and event["type"] == "message":
                        if event["channel"] in ("chat:changed","chat:mail"):
                            for listener in rooms.get(event["data"], ()):
                                if event["channel"]=="chat:changed":listener.policy=True
                                listener.set()
                            continue
                        for signal in sessions.get(event["data"], ()):
                            if not signal.done():
                                signal.set_result(None)
        except RedisError:
            logging.getLogger(__name__).warning("Redis revocation subscription interrupted")
            await asyncio.sleep(2)


def auth_keys(env):
    key = env.get("encryption_key", "")
    secret = env.get("jwt_sec", "")
    if not re.fullmatch(r'[0-9a-fA-F]{64}', key):
        raise ValueError('Invalid encryption key')
    if not secret.strip():
        raise ValueError('Missing JWT secret')
    if env.get("NODE_ENV") == "production" and len(secret.strip().encode()) < 32:
        raise ValueError("JWT secret must be at least 32 bytes")
    # Express-only secrets are optional here. Never require copying them into FastAPI.
    other = [env.get(name) for name in ("SESSION_SECRET", "RATE_LIMIT_SECRET", "redis_sec", "pepper_sec")]
    other.append(unquote(urlsplit(env.get("AUTH_REDIS_URL", "")).password or ""))
    keys = {key.casefold(), secret.casefold()}
    if len(keys) != 2 or any(value and value.casefold() in keys for value in other):
        raise ValueError("Use independent authentication credentials")
    return bytes.fromhex(key), secret


@asynccontextmanager
async def auth_lifespan(app):
    key, app.state.auth_secret = auth_keys(os.environ)
    app.state.auth_cipher = AESGCM(key)
    client = configure(app)
    app.state.send_limits = [int(os.getenv(k, default)) for k,default in (("CHAT_SPACING_MS",3000),("CHAT_REJECTIONS",20),("CHAT_WINDOW_SECONDS",60),("CHAT_PENALTY_SECONDS",3600))]
    if not all(1 <= n <= 86400000 for n in app.state.send_limits):
        raise ValueError("Invalid chat limit")
    app.state.message_limit = client.register_script(Path(__file__).with_name("chat_message.lua").read_text())
    app.state.auth_redis = client
    try:
        await client.ping()
        app.state.sessions = {}
        app.state.chat_origins = {v.strip() for v in os.getenv("CHAT_ALLOWED_ORIGINS", "").split(",") if v.strip()}
        from modules.chat.live import recheck
        app.state.room_events = {}
        app.state.live_checks = {}
        checks = asyncio.create_task(recheck(app.state))
        watcher = asyncio.create_task(watch_revocations(client, app.state.sessions, app.state.room_events))
        try:
            yield
        finally:
            checks.cancel()
            with suppress(asyncio.CancelledError):
                await checks
            watcher.cancel()
            with suppress(asyncio.CancelledError):
                await watcher
    finally:
        await client.aclose()

def _open_cookie(app, cookie, purpose=None):
    if isinstance(cookie, str) and len(cookie) <= 8192:
        cookie = unquote(cookie)
    if not isinstance(cookie, str) or len(cookie)>8192 or not re.fullmatch(r'[0-9a-fA-F]{24}:(?:[0-9a-fA-F]{2})+:[0-9a-fA-F]{32}', cookie):
        raise ValueError("Invalid cookie")
    iv, data, tag = map(bytes.fromhex, cookie.split(':'))
    return app.state.auth_cipher.decrypt(iv, data+tag, purpose).decode()


def require_login_browser(request, who):
    """Check Node's browser label as well as the separate signed chat key proof."""
    try:
        if not request.cookies.get("myDeviceToken"):
            # Browser label may expire before the login session. Check the
            # separate Node-issued session cookie without issuing new tokens.
            proof = _open_cookie(request.app, request.cookies.get("myRefreshToken"),
                                 b"echonexy:myRefreshToken:v1")
            if not proof.startswith(who.session_id + "."):
                raise ValueError("Session mismatch")
            return
        token = _open_cookie(request.app, request.cookies.get("myDeviceToken"),
                             b"echonexy:myDeviceToken:v1")
        claims = jwt.decode(token, request.app.state.auth_secret, algorithms=["HS256"],
                            issuer="echonexy-auth", audience="echonexy-device",
                            options={"require": ["exp", "iat", "sub"]})
        if claims["sub"] != who.device_id:
            raise ValueError("Browser mismatch")
    except Exception:
        raise HTTPException(403, "Sign in again to verify this browser.") from None


async def authenticate(app, cookie):
    try:
        token = _open_cookie(app, cookie)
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
        if await app.state.auth_redis.exists("policy:ban:" + identity.user_id, "policy:messaging", "policy:messaging:" + identity.user_id, "policy:maintenance"):
            raise HTTPException(403, "Messaging is temporarily restricted")
        allowed, retry = await app.state.message_limit(
            args=app.state.send_limits,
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
    if os.getenv("NODE_ENV") != "test":
        raise HTTPException(404)
    await check_auth(request)
    return {"success": True}

@router.websocket('/ws-test')
async def websocket_test(ws: WebSocket):
    # Test transport only: never stores or delivers messages.
    origins = ws.app.state.chat_origins
    if os.getenv("NODE_ENV") != "test" or ws.headers.get('origin') not in origins:
        await ws.close(code=1008)
        return
    try:
        identity = await identify(ws)
    except HTTPException as error:
        await ws.close(code=1013 if error.status_code == 503 else 1008)
        return
    sessions = ws.app.state.sessions
    revoked = asyncio.get_running_loop().create_future()
    listeners = sessions.setdefault(identity.session_id, set())
    listeners.add(revoked)
    try:
        # Close the gap between the handshake lookup and listener registration.
        await verify_session(ws.app, identity)
        await ws.accept()
        while True:
            # Polling fallback catches revocation even if Pub/Sub is missed.
            receive = asyncio.create_task(ws.receive_text())
            try:
                while True:
                    done, _ = await asyncio.wait(
                        (receive, revoked), timeout=max(0, min(30, identity.exp - time.time())),
                        return_when=asyncio.FIRST_COMPLETED)
                    if revoked in done:
                        await ws.close(code=1008)
                        return
                    if receive in done:
                        data = receive.result()
                        break
                    await verify_session(ws.app, identity)
            finally:
                if not receive.done():
                    receive.cancel()
                    with suppress(asyncio.CancelledError):
                        await receive
            await verify_session(ws.app, identity)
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

    finally:
        listeners.discard(revoked)
        if not listeners:
            sessions.pop(identity.session_id, None)
