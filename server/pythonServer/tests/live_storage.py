"""Verify existing MongoDB without touching any records outside the random fixture."""

import asyncio
from datetime import timedelta
from secrets import token_bytes

from pymongo.errors import DuplicateKeyError

from main import myApp
from modules.chat.store import indexes, key, now, transaction
from src.config.settings import settings
from src.lifespan import lifespan


async def verify(db):
    await indexes(db)
    names = {
        "conversations",
        "memberships",
        "policy_changes",
        "consent_changes",
        "consents",
        "devices",
        "receipts",
        "envelopes",
        "mls_groups",
        "parts",
        "key_packages",
        "votes",
    }
    assert names <= set(await db.list_collection_names())
    total = 0
    for name in sorted(names):
        indexes_by_name = await db[name].index_information()
        total += len(indexes_by_name)
        for spec in indexes_by_name.values():
            if spec.get("expireAfterSeconds") is not None:
                assert name in ("envelopes", "parts", "key_packages", "votes") and spec[
                    "key"
                ] == [("expires_at", 1)]
                assert spec["expireAfterSeconds"] == 0
    print("Collections", len(names), "indexes including _id", total, flush=True)
    uid, room, trace = key(), key(), key()
    rows = {
        "conversations": [{"handle": "probe_" + trace}, {"pair": uid + ":" + room}],
        "memberships": [{"uid": uid, "room": room}],
        "receipts": [{"uid": uid, "room": room}],
        "devices": [{"uid": uid, "device": trace}],
        "mls_groups": [{"room": room, "epoch": 1}],
        "parts": [{"uid": uid, "device": trace, "client_id": trace, "index": 0}],
        "votes": [{"room": room, "poll": 1, "uid": uid}],
        "policy_changes": [{"room": room, "version": 1}],
        "consent_changes": [{"uid": uid, "version": 1}],
        "envelopes": [
            {"room": room, "seq": 1, "uid": uid, "device": trace, "client_id": trace}
        ],
    }
    count = 0
    for name, docs in rows.items():
        for doc in docs:
            for collision in (
                [{"client_id": key()}, {"seq": 2}] if name == "envelopes" else [{}]
            ):
                async with db.client.start_session() as s:
                    try:
                        async with await s.start_transaction():
                            await db[name].insert_one(dict(doc), session=s)
                            await db[name].insert_one({**doc, **collision}, session=s)
                            raise AssertionError("Missing unique constraint: " + name)
                    except DuplicateKeyError:
                        count += 1
    print("Rejected duplicate writes in aborted transactions", count, flush=True)
    first, second = key(), key()

    async def commit(s):
        await db.receipts.insert_one(
            {"_id": first, "uid": uid, "room": room}, session=s
        )
        await db.devices.insert_one(
            {"_id": second, "uid": uid, "device": trace}, session=s
        )

    class Abort(Exception):
        pass

    async def rollback(s):
        await db.receipts.delete_one({"_id": first, "uid": uid}, session=s)
        await db.devices.delete_one({"_id": second, "uid": uid}, session=s)
        raise Abort()

    expired = {
        "_id": trace,
        "room": room,
        "seq": 1,
        "uid": uid,
        "device": trace,
        "client_id": trace,
        "frame": token_bytes(80),
        "expires_at": now() - timedelta(seconds=1),
    }
    try:
        await transaction(db, commit)
        for stage in ("commit", "rollback"):
            if stage == "rollback":
                try:
                    await transaction(db, rollback)
                except Abort:
                    pass
            assert await db.receipts.find_one({"_id": first, "uid": uid})
            assert await db.devices.find_one({"_id": second, "uid": uid})
            print("Verified", stage, flush=True)
        await db.envelopes.insert_one(expired)
        async with asyncio.timeout(130):
            while await db.envelopes.find_one({"_id": trace}):
                await asyncio.sleep(1)
        print("MongoDB TTL monitor physically deleted expired test envelope")
    finally:
        for name, ident in (
            ("receipts", first),
            ("devices", second),
            ("envelopes", trace),
        ):
            await db[name].delete_one({"_id": ident, "uid": uid})
            assert not await db[name].find_one({"_id": ident})
        print("Storage fixture cleanup verified")


async def main():
    assert (
        settings.MONGO_HOST in {"localhost", "127.0.0.1"}
        and settings.chat_database == "echonexy_chat"
    )
    async with lifespan(myApp):
        await verify(myApp.state.chat_db)


if __name__ == "__main__":
    asyncio.run(main())
