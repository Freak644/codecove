import json
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field
from redis.exceptions import RedisError

from src.config.settings import settings
from src.security.chat_auth import check_auth

from .policy import Change, Group, Input, change_room, require
from .store import create, key, now, transaction

router = APIRouter(prefix="/v1")
Cursor = Annotated[str, Query(pattern=r"^[a-zA-Z0-9_-]{0,64}$")]


AUTH = Depends(check_auth)


@router.get("/capabilities")
async def capabilities(request: Request, identity=AUTH):
    return {"storage": hasattr(request.app.state, "chat_db")}


async def access(request: Request, identity=AUTH):
    state = request.app.state
    if request.method != "GET":
        if request.headers.get("origin") not in state.chat_origins:
            raise HTTPException(403, "Chat origin denied")
        require(
            request.headers.get("content-type", "").split(";")[0] == "application/json",
            415,
        )
    if not hasattr(state, "chat_db"):
        raise HTTPException(503, "Chat storage unavailable")
    return state.chat_db, identity


ACCESS = Depends(access)


async def context(request: Request, auth=ACCESS):
    db, identity = auth
    ticket = request.headers.get("x-chat-directory", "")
    require(len(ticket) == 36 and ticket.isascii())
    try:
        raw = await request.app.state.auth_redis.getdel(
            f"chat:directory:{identity.session_id}:{ticket}"
        )
    except RedisError:
        raise HTTPException(503) from None
    require(raw)
    ctx = json.loads(raw)
    require(ctx["me"]["user_id"] == identity.user_id)
    request.state.chat_session = identity.session_id
    return db, ctx


DIRECTORY = Depends(context)


@router.get("/groups")
async def groups(
    q: Annotated[str, Query(pattern="^[a-z0-9_]{0,50}$")] = "",
    after: Cursor = "",
    auth=DIRECTORY,
):
    db, ctx = auth
    uid = ctx["me"]["user_id"]
    match = {
        "visibility": "public",
        "owner": {"$nin": ctx["blocked"]},
        "handle": {"$gt": after, "$gte": q, "$lt": q + "~"},
    }
    rows = (
        await db.conversations.find(match, {"title": 1, "handle": 1, "version": 1, "avatar_pixels": 1})
        .sort("handle")
        .limit(40)
        .to_list()
    )
    excluded = set()
    async for m in db.memberships.find(
        {"uid": uid, "room": {"$in": [r["_id"] for r in rows]}}
    ):
        if m["state"] in ("active", "pending") or (
            m["state"] == "banned" and m["banned_until"] > now()
        ):
            excluded.add(m["room"])
    return {
        "items": [r for r in rows if r["_id"] not in excluded],
        "next": rows[-1]["handle"] if len(rows) == 40 else None,
    }


@router.post("/groups")
async def new_group(group: Group, auth=DIRECTORY):
    return {"id": await create(*auth, group, settings.CHAT_DEFAULT_HOURS)}


@router.post("/direct")
async def direct(body: Input, auth=DIRECTORY):
    return {"id": await create(*auth, None, settings.CHAT_DEFAULT_HOURS)}


async def profile_grant(request, ids):
    # Give Node only the IDs authorized for this page, never a client-supplied list.
    if not ids:
        return None
    ticket = key()
    await request.app.state.auth_redis.set(
        f"chat:profiles:{request.state.chat_session}:{ticket}",
        json.dumps(sorted(ids)), ex=15,
    )
    return ticket


@router.get("/inbox")
async def inbox(
    request: Request,
    after: Cursor = "",
    tab: Literal["General", "Primary", "Requests"] = "General",
    auth=DIRECTORY,
):
    db, ctx = auth
    rows = (
        await db.memberships.find(
            {
                "uid": ctx["me"]["user_id"],
                "tab": tab,
                "state": {"$in": ["pending", "active"]},
                "room": {"$gt": after},
            }
        )
        .sort("room")
        .limit(40)
        .to_list()
    )
    rooms = {
        r["_id"]: r
        async for r in db.conversations.find(
            {"_id": {"$in": [m["room"] for m in rows]}}
        )
    }
    items = []
    for m in rows:
        r = rooms.get(m["room"])
        if not r or m.get("peer", r.get("owner")) in ctx["blocked"]:
            continue
        items.append(
            {
                "id": r["_id"],
                "name": r.get("title") or m.get("handle"),
                "handle": r.get("handle") or m.get("handle"),
                "group": r["group"],
                "tab": m["tab"],
                "peer": m.get("peer"),
                "avatar_pixels": r.get("avatar_pixels"),
            }
        )
    return {
        "uid": ctx["me"]["user_id"],
        "items": items,
        "profiles": await profile_grant(request, {m["peer"] for m in items if m["peer"]}),
        "next": rows[-1]["room"] if len(rows) == 40 else None,
    }


async def membership(db, uid, rid):
    m = await db.memberships.find_one(
        {"room": rid, "uid": uid, "state": {"$in": ["active", "pending"]}}, {"_id": 0}
    )
    require(m)
    return m


@router.get("/rooms/{rid}")
async def details(request: Request, rid: str, after: Cursor = "", auth=DIRECTORY):
    db, ctx = auth
    uid = ctx["me"]["user_id"]
    actor = await membership(db, uid, rid)
    room = await db.conversations.find_one({"_id": rid}, {"pair": 0})
    require(room and actor.get("peer", room.get("owner")) not in ctx["blocked"])
    await request.app.state.auth_redis.set(
        f"chat:access:{uid}:{rid}", ctx.get("revision") or "0", ex=120
    )
    if actor["state"] == "pending" and room["group"]:
        return {
            "room": {
                k: room[k]
                for k in ("_id", "title", "handle", "version", "group", "timer")
            },
            "me": actor,
            "members": [],
            "timer_event": None,
            "next": None,
        }
    states = ["active"]
    if actor["role"] == "owner" or "ban" in actor["powers"]:
        states.append("banned")
    members = (
        await db.memberships.find(
            {"room": rid, "state": {"$in": states}, "uid": {"$gt": after}},
            {"_id": 0, "tab": 0, "peer": 0},
        )
        .sort("uid")
        .limit(40)
        .to_list()
    )
    event = await db.policy_changes.find_one(
        {"room": rid, "action": "timer"},
        {"_id": 0, "value": 1, "at": 1},
        sort=[("version", -1)],
    )
    return {
        "room": room,
        "me": actor,
        "members": members,
        "profiles": await profile_grant(request, {m["uid"] for m in members} | {uid} |
                                         ({actor["peer"]} if actor.get("peer") else set())),
        "timer_event": event,
        "next": members[-1]["uid"] if len(members) == 40 else None,
    }


@router.post("/rooms/{rid}")
async def update(rid: str, change: Change, request: Request, auth=DIRECTORY):
    await change_room(*auth, rid, change)
    try:
        await request.app.state.auth_redis.publish("chat:changed", rid)
    except RedisError:
        pass  # Periodic sync repairs missed invalidations.
    return {"ok": True}


class Consent(Input):
    enabled: bool
    version: int = Field(ge=0, le=2**53)


@router.get("/consent")
async def consent(auth=ACCESS):
    db, identity = auth
    return await db.consents.find_one({"_id": identity.user_id}, {"_id": 0}) or {
        "enabled": False,
        "version": 0,
    }


@router.post("/consent")
async def save_consent(choice: Consent, auth=ACCESS):
    db, identity = auth
    uid = identity.user_id

    async def write(s):
        current = await db.consents.find_one({"_id": uid}, session=s)
        require((current or {}).get("version", 0) == choice.version, 409)
        data = {"enabled": choice.enabled, "version": choice.version + 1}
        await db.consents.update_one(
            {"_id": uid}, {"$set": data}, upsert=True, session=s
        )
        await db.consent_changes.insert_one(dict(uid=uid, at=now(), **data), session=s)
        return data

    return await transaction(db, write)


async def social(app, uid, rid):
    try:
        ticket, current = await app.state.auth_redis.mget(
            f"chat:access:{uid}:{rid}", f"chat:revision:{uid}"
        )
    except RedisError:
        raise HTTPException(503) from None
    require(ticket and ticket == (current or "0"))
