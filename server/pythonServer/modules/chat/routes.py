import json
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import Field
from redis.exceptions import RedisError

from src.config.settings import settings
from src.security.chat_auth import check_auth

from . import inbox as inbox_events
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
    request: Request,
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
    if rows:
        flags = await request.app.state.auth_redis.mget(["policy:group:" + r["_id"] for r in rows])
        excluded.update(r["_id"] for r, hidden in zip(rows, flags) if hidden)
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


@router.get("/rooms/{rid}/report")
async def report_snapshot(rid: str, request: Request, auth=DIRECTORY):
    db, ctx = auth
    room = await db.conversations.find_one(
        {"_id": rid, "group": True, "visibility": "public", "owner": {"$nin": ctx["blocked"]}},
        {"owner": 1, "title": 1, "handle": 1, "version": 1}
    )
    cache = request.app.state.auth_redis
    require(room and not await cache.exists("policy:group:" + rid), 404)
    member = await db.memberships.find_one({"room": rid, "uid": ctx["me"]["user_id"]})
    require(not member or member["state"] != "banned" or member["banned_until"] <= now())
    data = json.dumps(dict(owner=room["owner"], kind="group", target=rid, visible=True,
                           publicGroup=True, title=room["title"], text=room["handle"],
                           revision=str(room["version"])))
    await cache.set(f"public-group:{request.state.chat_session}:{rid}", data, ex=60)
    await cache.set("group-revision:" + rid, data, ex=86400)
    return {"ready": True}


@router.post("/groups")
async def new_group(request: Request, group: Group, auth=DIRECTORY):
    require(not await request.app.state.auth_redis.exists("policy:groups"), 403)
    rid = await create(*auth, group, settings.CHAT_DEFAULT_HOURS)
    await inbox_events.changed(request.app, auth[0], rid)
    return {"id": rid}


@router.post("/direct")
async def direct(request: Request, body: Input, auth=DIRECTORY):
    rid = await create(*auth, None, settings.CHAT_DEFAULT_HOURS)
    await inbox_events.changed(request.app, auth[0], rid)
    return {"id": rid}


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
    tab: Literal["General", "Primary", "Requests", "All"] = "General",
    auth=DIRECTORY,
):
    db, ctx = auth
    stamp = await inbox_events.revision(request.app.state.auth_redis, ctx["me"]["user_id"])
    result = await inbox_events.listing(db, ctx, tab, after)
    items = result["items"]
    if items:
        hidden = await request.app.state.auth_redis.mget(["policy:group:" + m["id"] for m in items])
        result["items"] = [m for m, flag in zip(items, hidden) if not flag]
    ids = {m["peer"] for m in result["items"] if m["peer"] and not m["blocked"]}
    return {**result, "revision": stamp, "profiles": await profile_grant(request, ids)}


async def membership(db, uid, rid):
    m = await db.memberships.find_one(
        {"room": rid, "uid": uid, "state": {"$in": ["active", "pending"]}}, {"_id": 0}
    )
    require(m)
    return m


async def active_profiles(db, rid, actor):
    if actor.get("peer"):
        return {actor["uid"], actor["peer"]}
    # Match the encrypted roster limit, independently of member-list pagination.
    rows = await db.memberships.find(
        {"room": rid, "state": "active"}, {"uid": 1, "_id": 0}
    ).limit(64).to_list()
    return {actor["uid"]} | {row["uid"] for row in rows}


@router.get("/rooms/{rid}")
async def details(request: Request, rid: str, after: Cursor = "", auth=DIRECTORY):
    db, ctx = auth
    uid = ctx["me"]["user_id"]
    require(not await request.app.state.auth_redis.exists("policy:group:" + rid), 403)
    actor = await membership(db, uid, rid)
    room = await db.conversations.find_one({"_id": rid}, {"pair": 0, "latest": 0})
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
    profiles = {m["uid"] for m in members} | {uid}
    if actor.get("peer"):
        profiles.add(actor["peer"])
    elif after or len(members) == 40:
        profiles.update(await active_profiles(db, rid, actor))
    event = await db.policy_changes.find_one(
        {"room": rid, "action": "timer"},
        {"_id": 0, "value": 1, "at": 1},
        sort=[("version", -1)],
    )
    return {
        "room": room,
        "me": actor,
        "members": members,
        "profiles": await profile_grant(request, profiles),
        "timer_event": event,
        "next": members[-1]["uid"] if len(members) == 40 else None,
    }


@router.post("/rooms/{rid}")
async def update(rid: str, change: Change, request: Request, auth=DIRECTORY):
    cache = request.app.state.auth_redis
    require(not await cache.exists("policy:group:" + rid), 403)
    await cache.delete("group-revision:" + rid)
    await change_room(*auth, rid, change)
    await inbox_events.changed(request.app, auth[0], rid, auth[1]["me"]["user_id"], change.target)
    try:
        await request.app.state.auth_redis.publish("chat:changed", rid)
    except RedisError:
        pass  # Periodic sync repairs missed invalidations.
    return {"ok": True}


class Consent(Input):
    enabled: bool
    version: int = Field(ge=0, le=2**53)


async def adult_session(request: Request, identity):
    try:
        value = await request.app.state.auth_redis.hget(
            f"auth:session:{identity.session_id}", "adult"
        )
    except RedisError as error:
        raise HTTPException(503, "Try again later.") from error
    return value in ("1", b"1")


@router.get("/consent")
async def consent(request: Request, auth=ACCESS):
    db, identity = auth
    eligible = await adult_session(request, identity)
    stored = await db.consents.find_one({"_id": identity.user_id}, {"_id": 0}) or {
        "enabled": False,
        "version": 0,
    }
    return {
        "eligible": eligible,
        "version": stored["version"],
        "enabled": eligible and stored["enabled"],
        "can_withdraw": not eligible and stored["enabled"],
    }


@router.post("/consent")
async def save_consent(choice: Consent, request: Request, auth=ACCESS):
    db, identity = auth
    eligible = await adult_session(request, identity)
    require(not choice.enabled or eligible, 403)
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

    return {**await transaction(db, write), "eligible": eligible}


async def social(app, uid, rid):
    try:
        ticket, current, hidden = await app.state.auth_redis.mget(
            f"chat:access:{uid}:{rid}", f"chat:revision:{uid}", f"policy:group:{rid}"
        )
    except RedisError:
        raise HTTPException(503) from None
    require(not hidden and ticket and ticket == (current or "0"))
