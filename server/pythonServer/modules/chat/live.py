"""Coalesced invalidations and authorized inbox activity metadata."""

import asyncio
import json
import re
import time

from fastapi import HTTPException, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from pymongo.errors import PyMongoError
from redis.exceptions import RedisError

from src.security.chat_auth import identify, verify_session
from src.security.enforcement import digest

from .inbox import activity_fields, revision
from .store import now
from .devices import device
from .messages import Send, submit
from .routes import active_profiles, membership, router, social


def watch_profiles(events, listener, previous, current):
    """Reuse room invalidations so clients fetch profiles through authorized grants."""
    for uid in previous - current:
        key = "style:" + uid
        events[key].discard(listener)
        if not events[key]:
            del events[key]
    for uid in current - previous:
        events.setdefault("style:" + uid, set()).add(listener)
    return current


async def recheck(state):
    while True:
        await asyncio.sleep(25)
        entries = list(state.live_checks.items())
        for i in range(0, len(entries), 200):
            batch = entries[i : i + 200]
            try:
                async with state.auth_redis.pipeline(transaction=False) as pipe:
                    for _, identity in batch:
                        account = digest(state.limit_secret, "user", identity.user_id)
                        pipe.hmget(
                            "auth:session:" + identity.session_id,
                            "user_id",
                            "session_id",
                            "device_id",
                            "expires_at",
                        )
                        pipe.exists("enx:abuse:{" + account + "}:block", "policy:ban:" + identity.user_id, "policy:maintenance")
                    results = await pipe.execute()
                for j, (signal, who) in enumerate(batch):
                    row, blocked = results[2 * j : 2 * j + 2]
                    if signal.done():
                        continue
                    if (
                        blocked
                        or row[:3] != [who.user_id, who.session_id, who.device_id]
                        or int(row[3] or 0) <= time.time()
                    ):
                        signal.set_result(1008)
            except (RedisError, ValueError):
                for signal, _ in batch:
                    if not signal.done():
                        signal.set_result(1013)


async def update_inbox(app, uid, previous):
    cache, db = app.state.auth_redis, app.state.chat_db
    stamp, hint = await cache.mget("chat:inbox:" + uid, "chat:activity:" + uid)
    result = {"v": 1, "type": "inbox", "uid": uid, "revision": stamp or await revision(cache, uid)}
    if not hint or not hint.startswith(f"{stamp}:{previous}:"):
        return result
    rid = hint.rsplit(":", 1)[1]
    try:
        await social(app, uid, rid)
        member = await membership(db, uid, rid)
    except HTTPException as exc:
        if exc.status_code == 403:
            return result
        raise
    room, receipt = await asyncio.gather(
        db.conversations.find_one({"_id": rid}, {"latest": 1}),
        db.receipts.find_one({"room": rid, "uid": uid}, {"read": 1}),
    )
    fields = activity_fields((room or {}).get("latest"), member, (receipt or {}).get("read", 0), now())
    if fields:
        result.update(previous=previous, activity=jsonable_encoder(dict(id=rid, **fields)))
    return result


@router.websocket("/live")
async def live(ws: WebSocket):
    state = ws.app.state
    if ws.headers.get("origin") not in state.chat_origins or not hasattr(
        state, "chat_db"
    ):
        await ws.close(1008)
        return
    signal = asyncio.get_running_loop().create_future()
    event = asyncio.Event()
    event.policy = False
    listeners = rooms = None
    profiles = set()
    pending = set()
    try:
        who = await identify(ws)
        await ws.accept()
        frame = await asyncio.wait_for(ws.receive(), 5)
        rid = frame.get("text") or ""
        secure = rid.startswith("{")
        if secure:
            sub = json.loads(rid)
            d = await device(state.chat_db, who)
            rid = sub.get("room")
            if not isinstance(rid, str) or sub != {
                "v": 1,
                "room": rid,
                "device": d["device"],
            }:
                await ws.close(1008)
                return
        inbox = not secure and rid == "inbox"
        if inbox:
            rid = "inbox:" + who.user_id
        elif not re.fullmatch("[0-9a-f]{32}", rid):
            await ws.close(1008)
            return
        listeners = state.sessions.setdefault(who.session_id, set())
        listeners.add(signal)
        state.live_checks[signal] = who
        rooms = state.room_events.setdefault(rid, set())
        rooms.add(event)
        await verify_session(ws.app, who)
        if inbox:
            ready = {"type": "inbox", "v": 1, "uid": who.user_id,
                     "revision": await revision(state.auth_redis, who.user_id)}
        else:
            await social(ws.app, who.user_id, rid)
            actor = await membership(state.chat_db, who.user_id, rid)
            if actor["state"] != "active":
                await ws.close(1008)
                return
            profiles = watch_profiles(
                state.room_events, event, profiles, await active_profiles(state.chat_db, rid, actor)
            )
            ready = {"type": "ready", "v": 1}
        await asyncio.wait_for(ws.send_json(ready), 3)
        incoming = asyncio.create_task(ws.receive())
        pending.add(incoming)
        while True:
            changed = asyncio.create_task(event.wait())
            pending.add(changed)
            done, _ = await asyncio.wait(
                [incoming, changed, signal],
                timeout=min(55, max(0, who.exp - time.time())) if inbox else max(0, who.exp - time.time()),
                return_when=asyncio.FIRST_COMPLETED,
            )
            if signal.done() or time.time() >= who.exp:
                await ws.close((signal.result() if signal.done() else None) or 1008)
                return
            if not changed.done():
                changed.cancel()
                await asyncio.gather(changed, return_exceptions=True)
            pending.discard(changed)
            # A timer can wake slightly before the JWT deadline on uvloop.
            # An empty wait result isn't a room notification.
            if not done:
                # Recover missed pub/sub hints without polling MongoDB or the directory.
                if not inbox or await revision(state.auth_redis, who.user_id) == ready["revision"]:
                    continue
            if incoming in done:
                if incoming.result()["type"] == "websocket.disconnect":
                    return
                pending.discard(incoming)
                raw = incoming.result().get("text", "")
                if not secure or len(raw) > 4096:
                    await ws.close(1008)
                    return
                message = Send.model_validate_json(raw)
                await verify_session(ws.app, who)
                try:
                    ack = await submit(ws.app, state.chat_db, who, rid, message)
                    reply = {"type": "ack", "v": 1, **ack}
                except HTTPException as exc:
                    reply = {
                        "type": "error",
                        "v": 1,
                        "status": exc.status_code,
                        "client_id": message.client_id,
                        "retry": (exc.headers or {}).get("Retry-After"),
                    }
                await asyncio.wait_for(ws.send_json(reply), 3)
                incoming = asyncio.create_task(ws.receive())
                pending.add(incoming)
                if not event.is_set():
                    continue
            event.clear()
            action = "invalidate" if event.policy else "sync"
            event.policy = False
            await verify_session(ws.app, who)
            if inbox:
                ready = await update_inbox(ws.app, who.user_id, ready["revision"])
                await asyncio.wait_for(ws.send_json(ready), 3)
                await asyncio.sleep(1)
                continue
            await social(ws.app, who.user_id, rid)
            if secure:
                await device(state.chat_db, who)
            actor = await membership(state.chat_db, who.user_id, rid)
            if actor["state"] != "active":
                raise HTTPException(403)
            if action == "invalidate":
                profiles = watch_profiles(
                    state.room_events, event, profiles, await active_profiles(state.chat_db, rid, actor)
                )
            await asyncio.wait_for(ws.send_json({"type": action, "v": 1}), 3)
            await asyncio.sleep(0.5)
    except (ValueError, ValidationError):
        await ws.close(1008)
    except (WebSocketDisconnect, OSError):
        pass
    except HTTPException as exc:
        await ws.close(1013 if exc.status_code == 503 else 1008)
    except (TimeoutError, PyMongoError, RedisError):
        await ws.close(1013)
    finally:
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        state.live_checks.pop(signal, None)
        if listeners is not None:
            listeners.discard(signal)
            if not listeners:
                state.sessions.pop(who.session_id, None)
        if rooms is not None:
            watch_profiles(state.room_events, event, profiles, set())
            rooms.discard(event)
            if not rooms:
                state.room_events.pop(rid, None)
