from datetime import UTC, datetime
from uuid import uuid4

from fastapi import HTTPException
from pymongo import WriteConcern
from pymongo.errors import DuplicateKeyError, OperationFailure
from pymongo.read_concern import ReadConcern


def now():
    return datetime.now(UTC)


def key():
    return uuid4().hex


async def indexes(db):
    await db.parts.create_index(
        [("uid", 1), ("device", 1), ("client_id", 1), ("index", 1)], unique=True
    )
    await db.parts.create_index([("room", 1), ("kind", 1)])
    await db.parts.create_index("expires_at", expireAfterSeconds=0)
    await db.votes.create_index([("room", 1), ("poll", 1), ("uid", 1)], unique=True)
    await db.votes.create_index("expires_at", expireAfterSeconds=0)
    await db.devices.create_index(
        [("uid", 1), ("session", 1)], unique=True, sparse=True
    )
    await db.devices.create_index("thumb", unique=True, sparse=True)
    await db.key_packages.create_index([("uid", 1), ("device", 1), ("expires_at", 1)])
    await db.key_packages.create_index("expires_at", expireAfterSeconds=0)
    await db.mls_groups.create_index([("room", 1), ("epoch", 1)], unique=True)
    # Consent uses the user ID as its only key. Create it before the first transaction.
    try:
        await db.create_collection("consents", check_exists=False)
    except OperationFailure as exc:
        if exc.code != 48:  # NamespaceExists on concurrent worker startup
            raise
    for field in ("pair", "handle"):
        await db.conversations.create_index(field, unique=True, sparse=True)
    await db.conversations.create_index([("visibility", 1), ("handle", 1)])
    await db.memberships.create_index([("room", 1), ("uid", 1)], unique=True)
    await db.memberships.create_index([("uid", 1), ("tab", 1), ("room", 1)])
    await db.memberships.create_index([("uid", 1), ("tab", 1), ("touched", -1), ("room", -1)])
    await db.memberships.create_index([("room", 1), ("state", 1), ("uid", 1)])
    await db.policy_changes.create_index([("room", 1), ("version", -1)], unique=True)
    await db.policy_changes.create_index([("room", 1), ("action", 1), ("version", -1)])
    await db.consent_changes.create_index([("uid", 1), ("version", -1)], unique=True)
    await db.devices.create_index([("uid", 1), ("device", 1)], unique=True)
    await db.receipts.create_index([("room", 1), ("uid", 1)], unique=True)
    await db.envelopes.create_index([("room", 1), ("seq", -1)], unique=True)
    await db.envelopes.create_index(
        [("uid", 1), ("device", 1), ("client_id", 1)], unique=True
    )
    await db.envelopes.create_index("expires_at", expireAfterSeconds=0)


async def transaction(db, work):
    try:
        async with db.client.start_session() as session:
            return await session.with_transaction(
                work,
                read_concern=ReadConcern("snapshot"),
                write_concern=WriteConcern("majority"),
            )
    except DuplicateKeyError:
        raise HTTPException(409, "Already exists. Refresh and try again.") from None


def member(room, user, role="member", state="active", tab="General"):
    return {
        "room": room,
        "uid": user["user_id"],
        "name": user["username"],
        "state": state,
        "role": role,
        "powers": [],
        "tab": tab,
        "touched": now(),
        "tag_name": "",
    }


async def create(db, ctx, group, hours):
    me, peer = ctx["me"], ctx["peer"]
    uid = me["user_id"]
    rid = key()
    doc = {
        "_id": rid,
        "version": 1,
        "epoch": 1,
        "timer": hours,
        "created": now(),
        "group": bool(group),
        "images": not group,
        "files": not group,
        "polls": False,
        "member_polls": False,
        "training": False,
    }
    if group:
        doc.update(owner=uid, **group.model_dump())
        rows = [member(rid, me, "owner")]
    else:
        if not peer or peer["user_id"] in ctx["blocked"]:
            raise HTTPException(403, "Recipient unavailable")
        doc["pair"] = ":".join(sorted([uid, peer["user_id"]]))
        rows = [
            member(rid, me, tab="Primary"),
            # Only the one-use Node directory grant can authorize direct delivery.
            member(rid, peer) if ctx.get("direct") is True
            else member(rid, peer, state="pending", tab="Requests"),
        ]
        for row, other in zip(rows, [peer, me]):
            row.update(peer=other["user_id"], handle=other["username"])

    async def write(s):
        await db.conversations.insert_one(dict(doc), session=s)
        await db.memberships.insert_many([dict(row) for row in rows], session=s)
        return rid

    try:
        return await transaction(db, write)
    except HTTPException as exc:
        if group or exc.status_code != 409:
            raise
        existing = await db.conversations.find_one({"pair": doc["pair"]})
        if not existing:
            raise
        return existing["_id"]
