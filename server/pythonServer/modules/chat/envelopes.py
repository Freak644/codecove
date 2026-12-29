"""Majority-committed encrypted message storage."""

from datetime import timedelta
from hashlib import sha256

from .policy import require
from .store import now, transaction


def permitted(room, actor, kind, at):
    require(actor and actor["state"] == "active")
    require(not actor.get("muted_until") or actor["muted_until"] <= at)
    require(kind in {"text", "image", "file", "poll", "vote", "close"})
    if kind in ("image", "file"):
        require(room[kind + "s"])
    if kind in ("vote", "close"):
        require(room["group"] and room["polls"])
    if kind == "poll":
        require(
            room["group"]
            and room["polls"]
            and (
                actor["role"] == "owner"
                or "poll" in actor["powers"]
                or (actor["role"] == "member" and room["member_polls"])
            )
        )


def visible(room, actor, before, at):
    require(actor and actor["state"] == "active" and actor["room"] == room)
    return {
        "room": room,
        "seq": {"$lt": before},
        "epoch": {"$gte": actor.get("joined_epoch", 1)},
        "$or": [{"expires_at": {"$exists": False}}, {"expires_at": {"$gt": at}}],
    }


async def persist(
    db,
    *,
    uid,
    device,
    client_id,
    rid,
    epoch,
    version,
    kind,
    frame,
    gid=None,
    poll=None,
    timer=None,
    count=0,
):
    """Called only after protocol, device, block, upload and rate checks by a trusted adapter."""
    require(type(frame) is bytes and 0 < len(frame) <= 131072, 422)
    ident = {"uid": uid, "device": device, "client_id": client_id}
    binding = {
        "room": rid,
        "epoch": epoch,
        "version": version,
        "kind": kind,
        "digest": sha256(frame).digest(),
    }

    if gid:
        binding.update(gid=gid, poll=poll, count=count)

    async def write(s):
        at = now()
        actor = await db.memberships.find_one({"room": rid, "uid": uid}, session=s)
        require(
            actor
            and actor["state"] == "active"
            and actor.get("joined_epoch", 1) <= epoch
        )
        prior = await db.envelopes.find_one(ident, session=s)
        if prior:
            require(all(prior[k] == v for k, v in binding.items()), 409)
            require("expires_at" not in prior or prior["expires_at"] > at, 410)
            return prior["seq"]
        room = await db.conversations.find_one({"_id": rid}, session=s)
        require(room and room["epoch"] == epoch and room["version"] == version, 409)
        permitted(room, actor, kind, at)
        if gid:
            require(room.get("mls") == gid and timer == room["timer"], 409)
            group = await db.mls_groups.find_one(
                {
                    "_id": gid,
                    "epoch": epoch,
                    "room": rid,
                    "members": {"$elemMatch": {"uid": uid, "device": device}},
                },
                session=s,
            )
            require(group)
            require(
                await db.devices.find_one(
                    {"uid": uid, "device": device, "state": "active"}, session=s
                )
            )
        if not room["group"]:
            require(
                await db.memberships.count_documents(
                    {"room": rid, "state": "active"}, session=s
                )
                == 2
            )
        seq = room.get("seq", 0) + 1
        record = dict(
            **ident,
            **binding,
            frame=frame,
            seq=seq,
            accepted_at=at,
            timer=room.get("timer", 0),
        )
        if record["timer"]:
            record["expires_at"] = at + timedelta(hours=record["timer"])
        if kind in ("vote", "close"):
            parent = await db.envelopes.find_one(
                {"room": rid, "seq": poll, "gid": gid, "kind": "poll"}, session=s
            )
            require(
                parent
                and not parent.get("closed")
                and parent.get("expires_at", at + timedelta(days=1)) > at,
                409,
            )
            if parent.get("expires_at"):
                record["expires_at"] = min(
                    parent["expires_at"], record.get("expires_at", parent["expires_at"])
                )
            if kind == "vote":
                vote = {"room": rid, "poll": poll, "uid": uid}
                if parent.get("expires_at"):
                    vote["expires_at"] = parent["expires_at"]
                await db.votes.insert_one(vote, session=s)
            else:
                require(uid == parent["uid"] or room["owner"] == uid)
                await db.envelopes.update_one(
                    {"_id": parent["_id"]}, {"$set": {"closed": True}}, session=s
                )
        latest = {"seq": seq, "epoch": epoch, "uid": uid, "at": at, "expires": record.get("expires_at")}
        await db.conversations.update_one(
            {"_id": rid}, {"$inc": {"seq": 1}, "$set": {"latest": latest}}, session=s
        )
        await db.memberships.update_many({"room": rid, "state": "active"},
                                         {"$set": {"touched": at}}, session=s)
        await db.envelopes.insert_one(record, session=s)
        return seq

    return await transaction(db, write)
