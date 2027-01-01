"""MLS delivery service. Application authentication and decryption stay on endpoints."""

import base64
from hashlib import sha256
from typing import Literal

from fastapi import Query, Request
from pydantic import Field
from redis.exceptions import RedisError

from src.security.chat_auth import limit_message

from . import inbox
from .devices import binary, device, stage
from .envelopes import permitted, persist, visible
from .policy import Input, require
from .routes import ACCESS, membership, router, social
from .store import now


class Header(Input):
    v: Literal[1]
    client_id: str = Field(pattern="^[a-f0-9]{32}$")
    device: str = Field(pattern="^[a-f0-9]{1,16}$")
    gid: str = Field(pattern="^[a-f0-9]{32}$")
    epoch: int = Field(ge=1, le=2**53)
    version: int = Field(ge=1, le=2**53)
    timer: int = Field(ge=0, le=168)
    kind: Literal["text", "image", "file", "poll", "vote", "close"]
    poll: int | None = Field(default=None, ge=1, le=2**53)
    digest: str = Field(pattern="^[A-Za-z0-9+/]{43}=$")


class Part(Header):
    index: int = Field(ge=0, le=29)
    data: str = Field(max_length=6000)


class Send(Header):
    frame: str | None = Field(default=None, max_length=6400)
    count: int = Field(default=0, ge=0, le=30)


async def access(app, db, who, rid):
    await social(app, who.user_id, rid)
    d = await device(db, who)
    actor = await membership(db, who.user_id, rid)
    require(actor["state"] == "active")
    return d, actor


async def hint(app, rid):
    try:
        await app.state.auth_redis.publish("chat:mail", rid)
    except RedisError:
        pass


async def check(db, rid, actor, body):
    room = await db.conversations.find_one({"_id": rid})
    require(
        room
        and room["version"] == body.version
        and room["epoch"] == body.epoch
        and room.get("mls") == body.gid,
        409,
    )
    permitted(room, actor, body.kind, now())
    require((body.poll is not None) == (body.kind in ("vote", "close")), 422)


def staging(uid, rid, body):
    return {
        "uid": uid,
        "room": rid,
        **body.model_dump(include=set(Header.model_fields)),
    }


@router.post("/rooms/{rid}/parts")
async def part(request: Request, rid: str, body: Part, auth=ACCESS):
    db, who = auth
    require(not await request.app.state.auth_redis.exists("policy:uploads", "policy:messaging", "policy:uploading:" + who.user_id, "policy:messaging:" + who.user_id), 403)
    d, actor = await access(request.app, db, who, rid)
    require(d["device"] == body.device)
    await check(db, rid, actor, body)
    data = binary(body.data, 4500)
    await stage(
        db, {**staging(who.user_id, rid, body), "index": body.index, "data": data}
    )
    return {"index": body.index}


def private_message(frame, gid):
    # MLS 1.0 PrivateMessage, fixed 32-byte group ID, application content.
    if (
        not 96 <= len(frame) <= 131072
        or not frame.startswith(b"\0\1\0\2\x20" + gid.encode())
        or frame[45] != 1
    ):
        return False
    offset = 46
    # RFC 9420 section 2.1.2 variable-length vectors. The SDK uses empty
    # authenticated_data and a 28-byte encrypted sender data field.
    for minimum, maximum in ((0, 0), (28, 28), (16, 131072)):
        if offset >= len(frame):
            return False
        width = 1 << (frame[offset] >> 6)
        if width > 4 or offset + width > len(frame):
            return False
        size = int.from_bytes(frame[offset : offset + width], "big") & (
            (1 << (width * 8 - 2)) - 1
        )
        if (
            size < minimum
            or size > maximum
            or (width > 1 and size < 64)
            or (width == 4 and size < 16384)
        ):
            return False
        offset += width + size
    return offset == len(frame)


async def submit(app, db, who, rid, body):
    uid = who.user_id
    d, actor = await access(app, db, who, rid)
    require(d["device"] == body.device)
    ident = {"uid": uid, "device": body.device, "client_id": body.client_id}
    prior = await db.envelopes.find_one(ident, {"frame": 0})
    digest = binary(body.digest, 32)
    require(bool(body.count) != bool(body.frame), 422)
    if prior:
        require(
            prior["room"] == rid
            and prior.get("digest") == digest
            and prior.get("count", 0) == body.count
            and all(
                prior.get(k) == getattr(body, k)
                for k in ("gid", "epoch", "version", "kind", "timer", "poll")
            ),
            409,
        )
        require(prior["epoch"] >= actor.get("joined_epoch", 1))
        require(not prior.get("expires_at") or prior["expires_at"] > now(), 410)
        require(
            not body.frame or sha256(binary(body.frame, 4800)).digest() == digest, 409
        )
        return {"seq": prior["seq"], "client_id": body.client_id}
    await check(db, rid, actor, body)
    query = staging(uid, rid, body)
    if body.count:
        parts = (
            await db.parts.find({**query, "expires_at": {"$gt": now()}})
            .sort("index")
            .limit(31)
            .to_list()
        )
        require([x["index"] for x in parts] == list(range(body.count)), 422)
        frame = b"".join(x["data"] for x in parts)
    else:
        frame = binary(body.frame, 4800)
    require(private_message(frame, body.gid) and sha256(frame).digest() == digest, 422)
    require(body.kind in ("image", "file") or len(frame) <= 26000, 413)
    if body.kind in ("image", "file"):
        require(not await app.state.auth_redis.exists("policy:uploads", "policy:uploading:" + uid), 403)
    await limit_message(app, who)
    seq = await persist(
        db,
        **ident,
        rid=rid,
        epoch=body.epoch,
        version=body.version,
        kind=body.kind,
        frame=frame,
        gid=body.gid,
        poll=body.poll,
        timer=body.timer,
        count=body.count,
    )
    await hint(app, rid)
    await inbox.changed(app, db, rid, activity=True)
    if body.count:
        await db.parts.delete_many(query)
    return {"seq": seq, "client_id": body.client_id}


@router.post("/rooms/{rid}/messages")
async def send(request: Request, rid: str, body: Send, auth=ACCESS):
    return await submit(request.app, *auth, rid, body)


@router.get("/rooms/{rid}/messages")
async def history(
    request: Request,
    rid: str,
    before: int = Query(2**53, ge=1, le=2**53),
    after: int = Query(0, ge=0, le=2**53),
    auth=ACCESS,
):
    db, who = auth
    d, actor = await access(request.app, db, who, rid)
    selector = visible(rid, actor, before, now())
    selector["seq"]["$gt"] = after
    selector["gid"] = {"$exists": True}
    rows = (
        await db.envelopes.find(selector, {"digest": 0, "_id": 0})
        .sort("seq", 1 if after else -1)
        .limit(40)
        .to_list()
    )
    groups = await db.mls_groups.find(
        {
            "room": rid,
            "_id": {"$in": list({r["gid"] for r in rows})},
            "members": {"$elemMatch": {"uid": who.user_id, "device": d["device"]}},
        }
    ).to_list()
    allowed = {g["_id"] for g in groups}
    items = []
    for row in rows:
        if row["gid"] in allowed:
            row["frame"] = base64.b64encode(row["frame"]).decode()
            items.append(row)
    receipts = (
        await db.receipts.find({"room": rid, "uid": {"$ne": who.user_id}}, {"_id": 0})
        .limit(64)
        .to_list()
    )
    typing = await request.app.state.auth_redis.get("chat:typing:" + rid)
    return {
        "items": items,
        "groups": groups,
        "receipts": receipts,
        "typing": bool(typing and typing != who.user_id),
        "more": len(rows) == 40,
        "cursor": rows[-1]["seq"] if rows else None,
    }


class Receipt(Input):
    seq: int = Field(ge=1, le=2**53)
    read: bool


@router.post("/rooms/{rid}/receipts")
async def receipt(request: Request, rid: str, body: Receipt, auth=ACCESS):
    db, who = auth
    d, actor = await access(request.app, db, who, rid)
    row = await db.envelopes.find_one(
        {
            **visible(rid, actor, body.seq + 1, now()),
            "seq": body.seq,
            "uid": {"$ne": who.user_id},
        },
        {"gid": 1},
    )
    require(
        row
        and await db.mls_groups.find_one(
            {"_id": row.get("gid"), "members.thumb": d["thumb"]}
        )
    )
    fields = {"delivered": body.seq}
    if body.read:
        fields["read"] = body.seq
    result = await db.receipts.update_one(
        {"room": rid, "uid": who.user_id}, {"$max": fields}, upsert=True
    )
    if result.modified_count or result.upserted_id:
        await hint(request.app, rid)
        if body.read:
            await inbox.notify(request.app, [who.user_id], rid)
    return {"ok": True}


@router.post("/rooms/{rid}/typing")
async def typing(request: Request, rid: str, body: Input, auth=ACCESS):
    db, who = auth
    _, actor = await access(request.app, db, who, rid)
    permitted({}, actor, "text", now())
    if await request.app.state.auth_redis.set(
        "chat:typing:" + rid, who.user_id, ex=4, nx=True
    ):
        await hint(request.app, rid)
    return {"ok": True}
