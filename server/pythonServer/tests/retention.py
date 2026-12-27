import secrets
from datetime import timedelta

from fastapi import HTTPException

from modules.chat.envelopes import persist, visible
from modules.chat.store import now


async def check(db, rid, act, owner):
    actor = await db.memberships.find_one({"room": rid, "uid": "creator"})
    for i, hours in enumerate([0, 1, 168, 0], 1):
        await act(owner, "timer", hours)
        r = await db.conversations.find_one({"_id": rid})
        request = {
            "uid": "creator",
            "device": "fixture",
            "client_id": str(i),
            "rid": rid,
            "epoch": r["epoch"],
            "version": r["version"],
            "kind": "text",
            "frame": secrets.token_bytes(100),
        }
        assert await persist(db, **request) == i
        assert await persist(db, **request) == i
        try:
            await persist(db, **{**request, "frame": secrets.token_bytes(100)})
            raise AssertionError("Conflicting retry accepted")
        except HTTPException as e:
            assert e.status_code == 409
    for hours, expected in [(0, 4), (2, 3), (169, 2)]:
        assert (
            await db.envelopes.count_documents(
                visible(rid, actor, 5, now() + timedelta(hours=hours))
            )
            == expected
        )
    assert await db.envelopes.count_documents({"expires_at": {"$exists": False}}) == 2
    print("Opaque storage, idempotency, conflict and immutable TTL snapshots passed")
