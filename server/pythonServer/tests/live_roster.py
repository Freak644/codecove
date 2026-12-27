"""Exercise device readiness against local MongoDB and Redis without taking app ports."""

import asyncio
from types import SimpleNamespace

from fastapi import HTTPException

from main import myApp
from modules.chat.devices import Setup, participants, session, setup
from modules.chat.policy import Change, change_room
from modules.chat.store import create, key
from src.config.settings import settings
from src.lifespan import lifespan


async def verify(app):
    db = app.state.chat_db
    redis = app.state.auth_redis
    users = [{"user_id": key(), "username": "test_" + key()[:10]} for _ in range(2)]
    sender, peer = users
    rid = await create(db, {"me": sender, "peer": peer, "blocked": []}, None, 0)
    who = SimpleNamespace(user_id=sender["user_id"], session_id=key())
    request = SimpleNamespace(app=app)
    access = f"chat:access:{who.user_id}:{rid}"
    fixtures = [
        {
            "_id": key(),
            "device": key()[:16],
            "uid": user["user_id"],
            "thumb": key(),
            "state": "active",
            "session": key(),
        }
        for user in users
    ]
    fixtures[0]["session"] = session(who)

    async def check_waiting(status, epoch):
        result = await participants(request, rid, (db, who))
        assert result == {"status": status, "epoch": epoch, "members": []}
        try:
            await setup(request, rid, Setup(epoch=epoch), (db, who))
        except HTTPException as exc:
            assert exc.status_code == 409
        else:
            raise AssertionError("Incomplete roster was allowed to set up MLS")
        assert not await db.mls_groups.find_one({"room": rid})

    try:
        await redis.set(access, "0", ex=60)
        await db.devices.insert_one(fixtures[0])
        await check_waiting("awaiting_acceptance", 1)
        await change_room(
            db, {"me": peer, "blocked": []}, rid, Change(action="accept", version=1)
        )
        await check_waiting("waiting_for_devices", 2)
        await db.devices.insert_one(fixtures[1])
        ready = await participants(request, rid, (db, who))
        assert ready["status"] == "ready" and ready["epoch"] == 2
        assert {m["thumb"] for m in ready["members"]} == {d["thumb"] for d in fixtures}
        print(
            "Pending DM, accepted DM without peer keys, full device roster and setup protection passed"
        )
    finally:
        await redis.delete(access)
        await db.devices.delete_many({"_id": {"$in": [d["_id"] for d in fixtures]}})
        await db.policy_changes.delete_many({"room": rid})
        await db.memberships.delete_many({"room": rid})
        await db.conversations.delete_one({"_id": rid})
        assert not await db.memberships.find_one({"room": rid})
        assert not await db.devices.find_one(
            {"_id": {"$in": [d["_id"] for d in fixtures]}}
        )
        print("Roster fixture cleanup verified")


async def main():
    assert (
        settings.MONGO_HOST in {"localhost", "127.0.0.1"}
        and settings.chat_database == "echonexy_chat"
    )
    async with lifespan(myApp):
        await verify(myApp)


if __name__ == "__main__":
    asyncio.run(main())
