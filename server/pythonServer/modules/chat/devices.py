"""Authenticated device directory. Only public key material leaves the browser."""

import base64
import hashlib
from datetime import timedelta
from typing import Literal

import jwt
from fastapi import HTTPException, Request
from pydantic import Field
from redis.exceptions import RedisError

from src.security.chat_auth import require_login_browser

from .envelopes import permitted
from .policy import Input, require
from .routes import ACCESS, router, social
from .store import key, now, transaction


def session(who):
    return hashlib.sha256(who.session_id.encode()).hexdigest()


def binary(value, limit):
    try:
        data = base64.b64decode(value, validate=True)
    except (ValueError, TypeError):
        raise HTTPException(422, "Invalid binary encoding") from None
    require(1 <= len(data) <= limit and base64.b64encode(data).decode() == value, 422)
    return data


async def device(db, who, s=None):
    row = await db.devices.find_one(
        {"uid": who.user_id, "session": session(who), "state": "active"}, session=s
    )
    if not row:
        raise HTTPException(403, "Active encryption device required")
    return row


async def announce(request, rooms):
    if not rooms:
        return
    try:
        async with request.app.state.auth_redis.pipeline(transaction=False) as pipe:
            for rid in rooms:
                pipe.publish("chat:changed", rid)
            await pipe.execute()
    except RedisError:
        pass


async def rotate(db, uid, s):
    rooms = [
        r["room"]
        async for r in db.memberships.find(
            {"uid": uid, "state": "active"}, {"room": 1}, session=s
        )
    ]
    await db.conversations.update_many(
        {"_id": {"$in": rooms}}, {"$inc": {"epoch": 1, "version": 1}}, session=s
    )
    return rooms


@router.get("/devices")
async def directory(auth=ACCESS):
    db, who = auth
    rows = (
        await db.devices.find(
            {"uid": who.user_id}, {"_id": 0, "device": 1, "thumb": 1, "state": 1, "origin": 1}
        )
        .sort([("state", 1), ("created", -1)])
        .limit(32)
        .to_list()
    )
    return {"uid": who.user_id, "devices": rows}


@router.get("/devices/challenge")
async def challenge(request: Request, auth=ACCESS):
    _, who = auth
    nonce = key()
    await request.app.state.auth_redis.set("chat:proof:" + nonce, session(who), ex=60)
    return {"uid": who.user_id, "nonce": nonce}


class Proof(Input):
    token: str = Field(max_length=1600)


@router.post("/devices")
async def register(body: Proof, request: Request, auth=ACCESS):
    db, who = auth
    try:
        public = jwt.get_unverified_header(body.token)["jwk"]
        require(
            set(public) == {"x", "y", "kty", "crv"} and public["crv"] == "P-256", 422
        )
        claims = jwt.decode(
            body.token,
            jwt.PyJWK.from_dict(public, algorithm="ES256").key,
            algorithms=["ES256"],
            audience="echonexy-device",
            options={"require": ["iat", "exp", "sub", "jti", "device", "thumb"]},
        )
        info = Material.model_validate(
            {"device": claims["device"], "thumb": claims["thumb"]}
        )
        require(claims["sub"] == who.user_id and isinstance(claims["jti"], str))
    except (jwt.PyJWTError, ValueError, TypeError, KeyError, AttributeError):
        raise HTTPException(403, "Invalid device proof") from None
    require(
        await request.app.state.auth_redis.getdel("chat:proof:" + claims["jti"])
        == session(who)
    )
    uid = who.user_id

    async def apply(s):
        # Serialize enrollment and revocation for the account. Only the key
        # that signed the session's one-use challenge may become active.
        await db.device_accounts.update_one(
            {"_id": uid}, {"$inc": {"revision": 1}}, upsert=True, session=s
        )
        selector = {"uid": uid, "device": info.device}
        existing = await db.devices.find_one(selector, session=s)
        if existing:
            if existing["state"] == "revoked":
                raise HTTPException(403, "This encryption device was revoked.")
            require(
                existing["state"] in ("pending", "active")
                and existing["thumb"] == info.thumb
                and existing["proof"] == public
            )
        if not existing or existing["state"] == "pending":
            require_login_browser(request, who)
        binding = {"session": session(who), "origin": request.headers["origin"], "state": "active"}
        replaced = False
        if not existing or existing.get("session") != binding["session"]:
            bound = await db.devices.find_one(
                {"uid": uid, "session": binding["session"]}, session=s
            )
            if bound:
                # Lost origin storage: retire only the old key belonging to this
                # session. Never replace another session or undo a revocation.
                require_login_browser(request, who)
                require(bound["state"] in ("pending", "active") and
                        bound.get("origin", binding["origin"]) == binding["origin"])
                await db.devices.update_one(
                    {"_id": bound["_id"]},
                    {"$set": {"state": "revoked", "session": "retired:" + key()}}, session=s,
                )
                await db.key_packages.delete_many({"uid": uid, "device": bound["device"]}, session=s)
                replaced = True
        if existing:
            await db.devices.update_one(selector, {"$set": binding}, session=s)
            if existing["state"] == "active" and not replaced:
                return []
        else:
            require(await db.devices.count_documents({"uid": uid, "state": {"$ne": "revoked"}}, session=s) < 32)
            await db.devices.insert_one(
                {**selector, **binding, "proof": public, "thumb": info.thumb, "created": now()},
                session=s,
            )
        return await rotate(db, uid, s)

    await announce(request, await transaction(db, apply))
    return {"state": "active"}


class Material(Input):
    device: str = Field(pattern="^[1-9a-f][a-f0-9]{0,15}$")
    thumb: str = Field(pattern="^[a-zA-Z0-9_-]{43}$")


class Control(Material):
    action: Literal["revoke"]


@router.post("/devices/control")
async def control(body: Control, request: Request, auth=ACCESS):
    db, who = auth

    async def apply(s):
        await db.device_accounts.update_one(
            {"_id": who.user_id}, {"$inc": {"revision": 1}}, session=s
        )
        actor = await device(db, who, s)
        require(actor["device"] != body.device)
        result = await db.devices.update_one(
            {"uid": who.user_id, "device": body.device, "thumb": body.thumb,
             "state": {"$in": ["pending", "active"]}},
            {"$set": {"state": "revoked"}}, session=s,
        )
        require(result.modified_count == 1, 409)
        await db.key_packages.delete_many(
            {"uid": who.user_id, "device": body.device}, session=s
        )
        return await rotate(db, who.user_id, s)

    await announce(request, await transaction(db, apply))
    return {"ok": True, "device": body.device, "thumb": body.thumb, "state": "revoked"}


class Packages(Input):
    items: list[str] = Field(max_length=4)


@router.post("/devices/packages")
async def upload(body: Packages, auth=ACCESS):
    db, who = auth
    d = await device(db, who)
    selector = {"uid": who.user_id, "device": d["device"]}
    count = await db.key_packages.count_documents(
        {**selector, "expires_at": {"$gt": now()}}
    )
    for value in body.items[: max(0, 12 - count)]:
        data = binary(value, 1400)
        require(len(data) >= 128, 422)
        digest = hashlib.sha256(data).hexdigest()
        await db.key_packages.insert_one(
            {
                "_id": digest,
                **selector,
                "package": value,
                "expires_at": now() + timedelta(days=5),
            }
        )
        count += 1
    return {"count": count}


async def roster_status(db, rid, who, s):
    """Report readiness without ever returning a partial set of fingerprints."""
    room = await db.conversations.find_one({"_id": rid}, session=s)
    require(room)
    rows = (
        await db.memberships.find(
            {"room": rid, "state": "active"}, {"uid": 1}, session=s
        )
        .limit(65)
        .to_list()
    )
    users = [m["uid"] for m in rows]
    if len(users) > 64:
        require(
            await db.memberships.find_one(
                {"room": rid, "uid": who.user_id, "state": "active"}, session=s
            )
        )
        return room, [], "device_limit"
    require(who.user_id in users)
    if not room["group"] and len(users) != 2:
        return room, [], "awaiting_acceptance"
    members = (
        await db.devices.find(
            {"uid": {"$in": users}, "state": "active"},
            {"_id": 0, "uid": 1, "device": 1, "thumb": 1},
            session=s,
        )
        .sort([("uid", 1), ("device", 1)])
        .limit(65)
        .to_list()
    )
    if len(members) > 64:
        return room, [], "device_limit"
    if {m["uid"] for m in members} != set(users):
        return room, [], "waiting_for_devices"
    return room, members, "ready"


async def roster(db, rid, who, s):
    room, members, status = await roster_status(db, rid, who, s)
    if status != "ready":
        raise HTTPException(
            409,
            {
                "awaiting_acceptance": "Waiting for request acceptance",
                "waiting_for_devices": "Waiting for participant devices",
                "device_limit": "The 64-device limit has been exceeded",
            }[status],
        )
    return room, members


class Epoch(Input):
    epoch: int = Field(ge=1, le=2**53)


@router.post("/rooms/{rid}/rotate")
async def refresh(request: Request, rid: str, body: Epoch, auth=ACCESS):
    db, who = auth
    await social(request.app, who.user_id, rid)

    async def apply(s):
        await device(db, who, s)
        room, _ = await roster(db, rid, who, s)
        require(not room["group"] or room["owner"] == who.user_id)
        require(room["epoch"] == body.epoch, 409)
        at = now()
        require(
            not room.get("rotated_at")
            or at - room["rotated_at"] >= timedelta(minutes=1),
            429,
        )
        await db.conversations.update_one(
            {"_id": rid},
            {"$inc": {"epoch": 1, "version": 1}, "$set": {"rotated_at": at}},
            session=s,
        )
        await db.policy_changes.insert_one(
            {
                "room": rid,
                "version": room["version"] + 1,
                "action": "rekey",
                "actor": who.user_id,
                "at": at,
            },
            session=s,
        )

    await transaction(db, apply)
    await announce(request, [rid])
    return {"ok": True}


class WelcomePart(Epoch):
    gid: str = Field(pattern="^[0-9a-f]{32}$")
    index: int = Field(ge=0, le=15)
    data: str = Field(max_length=6000)


async def stage(db, query):
    """Serialize per-account quota checks, including across tabs and workers."""

    async def write(s):
        uid = query["uid"]
        await db.device_accounts.update_one(
            {"_id": uid}, {"$inc": {"uploads": 1}}, session=s
        )
        if await db.parts.find_one(query, {"_id": 1}, session=s):
            return
        require(
            await db.parts.count_documents({"uid": uid}, limit=90, session=s) < 90, 429
        )
        await db.parts.insert_one(
            {**query, "expires_at": now() + timedelta(minutes=5)}, session=s
        )

    await transaction(db, write)


@router.post("/rooms/{rid}/welcome")
async def welcome_part(request: Request, rid: str, body: WelcomePart, auth=ACCESS):
    db, who = auth
    await social(request.app, who.user_id, rid)
    d = await device(db, who)
    actor = await db.memberships.find_one({"room": rid, "uid": who.user_id})
    permitted({}, actor, "text", now())
    require(await db.conversations.find_one({"_id": rid, "epoch": body.epoch}), 409)
    query = {
        "uid": who.user_id,
        "device": d["device"],
        "client_id": body.gid,
        "room": rid,
        "kind": "welcome",
        "epoch": body.epoch,
        "index": body.index,
        "data": binary(body.data, 4500),
    }
    await stage(db, query)
    return {"index": body.index}


class Setup(Input):
    parts: int = Field(default=0, ge=0, le=16)
    epoch: int = Field(ge=1)
    welcome: str | None = Field(default=None, max_length=7500)
    gid: str | None = Field(default=None, pattern="^[0-9a-f]{32}$")


@router.post("/rooms/{rid}/keys")
async def setup(request: Request, rid: str, body: Setup, auth=ACCESS):
    db, who = auth
    await social(request.app, who.user_id, rid)

    async def apply(s):
        d = await device(db, who, s)
        room, members = await roster(db, rid, who, s)
        require(room["epoch"] == body.epoch, 409)
        actor = await db.memberships.find_one(
            {"room": rid, "uid": who.user_id}, session=s
        )
        permitted({}, actor, "text", now())
        query = {"room": rid, "epoch": body.epoch}
        old = await db.mls_groups.find_one(query, session=s)
        if old:
            require(
                old["members"] == members and (not body.gid or body.gid == old["_id"]),
                409,
            )
            return old
        if body.gid:
            welcome = body.welcome
            if body.parts:
                require(not welcome, 422)
                match = {
                    **query,
                    "uid": who.user_id,
                    "device": d["device"],
                    "kind": "welcome",
                    "client_id": body.gid,
                    "expires_at": {"$gt": now()},
                }
                chunks = await db.parts.find(match, session=s).sort("index").to_list()
                require([p["index"] for p in chunks] == list(range(body.parts)), 422)
                welcome = base64.b64encode(b"".join(p["data"] for p in chunks)).decode()
                await db.parts.delete_many(match, session=s)
            if len(members) > 1:
                require(len(binary(welcome, 72000)) >= 128, 422)
            else:
                require(not welcome, 422)
            doc = {"_id": body.gid, **query, "members": members, "welcome": welcome}
            await db.conversations.update_one(
                {"_id": rid}, {"$set": {"mls": body.gid}}, session=s
            )
            await db.mls_groups.insert_one(doc, session=s)
            return doc
        packages = []
        for client in members:
            if client["thumb"] == d["thumb"]:
                continue
            row = await db.key_packages.find_one_and_delete(
                {
                    "uid": client["uid"],
                    "device": client["device"],
                    "expires_at": {"$gt": now()},
                },
                session=s,
            )
            if not row:
                raise HTTPException(409, "Waiting for fresh device keys")
            packages.append(row["package"])
        return {"members": members, "packages": packages}

    return await transaction(db, apply)


@router.get("/rooms/{rid}/devices")
async def participants(request: Request, rid: str, auth=ACCESS):
    db, who = auth
    await social(request.app, who.user_id, rid)

    async def read(s):
        await device(db, who, s)
        room, members, status = await roster_status(db, rid, who, s)
        return {"members": members, "epoch": room["epoch"], "status": status}

    return await transaction(db, read)
