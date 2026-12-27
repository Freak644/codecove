"""Run through tests/chat.sh with disposable loopback ports only."""

import asyncio
import os
from pathlib import Path
from time import perf_counter
from types import SimpleNamespace

from fastapi import HTTPException
from pymongo import AsyncMongoClient
from redis.asyncio import Redis

from modules.chat.policy import Change, Group, change_room
from modules.chat.routes import Consent, groups, save_consent
from modules.chat.store import create, indexes


def user(name):
    return {"me": {"user_id": name, "username": name}, "peer": None, "blocked": []}


async def main():
    mp, rp = int(os.environ["TEST_MONGO_PORT"]), int(os.environ["TEST_CACHE_PORT"])
    assert min(mp, rp) > 10000
    async with (
        AsyncMongoClient(
            "127.0.0.1", mp, directConnection=True, tz_aware=True
        ) as client,
        Redis(port=rp) as cache,
    ):
        for _ in range(30):
            if (await client.admin.command("hello")).get("isWritablePrimary"):
                break
            await asyncio.sleep(0.3)
        db = client.chat_test
        await indexes(db)
        await indexes(db)
        owner, b, c = map(user, ["creator", "second", "third"])
        group = Group(title="Same", handle="@Example", visibility="public")
        results = await asyncio.gather(
            *(create(db, owner, group, 24) for _ in range(6)), return_exceptions=True
        )
        assert (
            sum(isinstance(x, HTTPException) and x.status_code == 409 for x in results)
            == 5
        ), results
        rid = next(x for x in results if isinstance(x, str))
        await create(db, owner, Group(title="Same", handle="hidden"), 24)
        pair = {**owner, "peer": b["me"]}
        ids = await asyncio.gather(*(create(db, pair, None, 24) for _ in range(5)))
        assert len(set(ids)) == 1
        assert len((await groups(auth=(db, b)))["items"]) == 1
        assert not (await groups(auth=(db, {**b, "blocked": ["creator"]})))["items"]

        async def act(who, action, value=None, target=None, expected=200, version=None):
            current = await db.conversations.find_one({"_id": rid})
            cmd = Change(
                action=action,
                target=target,
                version=version or current["version"],
                value=value,
            )
            try:
                await change_room(db, who, rid, cmd)
                assert expected == 200, cmd
            except HTTPException as e:
                assert e.status_code == expected, (cmd, e)

        other = user("invited")
        await change_room(
            db, {**owner, "peer": other["me"]}, rid, Change(action="invite", version=1)
        )
        await act(other, "accept")
        await act(owner, "remove", target="invited")
        await act(owner, "leave", expected=403)
        await act(b, "join")
        await act(c, "join")
        await act(owner, "admin", ["mute", "tag"], "second")
        await act(b, "ban", 60, "third", 403)
        await act(b, "mute", 60, "creator", 403)
        await act(b, "mute", 60, "third")
        await act(b, "tag", "Developer", "third")
        await act(b, "tag", "Owner", "third", 422)
        await act(owner, "demote", target="second")
        await act(b, "mute", 60, "third", 409, 1)
        await act(b, "mute", 60, "third", 403)
        await act(owner, "ban", 1, "third")
        await act(c, "join", expected=403)
        assert not (await groups(auth=(db, c)))["items"]
        await act(owner, "unban", target="third")
        await act(c, "join")
        for images, files in [
            (False, False),
            (True, False),
            (True, True),
            (False, True),
        ]:
            await act(owner, "images", images)
            await act(owner, "files", files)
            await act(b, "files", not files, expected=403)
            row = await db.conversations.find_one({"_id": rid})
            assert (row["images"], row["files"]) == (images, files)
        from tests.retention import check

        await check(db, rid, act, owner)
        for i in range(4):
            await save_consent(
                Consent(enabled=bool(i % 2), version=i),
                auth=(db, SimpleNamespace(user_id="creator")),
            )
        assert await db.consent_changes.count_documents({}) == 4
        print(
            "Mongo governance, discovery, consent, duplicate handles and direct pair passed"
        )
        plan = await db.memberships.find({"room": rid, "uid": "third"}).explain()
        print("membership docs examined", plan["executionStats"]["totalDocsExamined"])
        script = cache.register_script(
            Path("src/security/chat_message.lua").read_text()
        )

        async def attempt(i):
            start = perf_counter()
            result = await script(keys=[f"test:{i}:{j}" for j in range(4)])
            return result[0], (perf_counter() - start) * 1000

        assert (await attempt(1))[0] == 1
        assert (await attempt(2))[0] == 1
        for _ in range(20):
            code, _ = await attempt(1)
            assert code == 0
        assert await cache.ttl("test:1:2") > 3500
        timings = []
        start = perf_counter()
        for n in range(10):
            times = await asyncio.gather(
                *(attempt(100 + n * 50 + i) for i in range(50))
            )
            timings.extend(t for _, t in times)
        timings.sort()
        print(
            "500 limiter calls, concurrency 50, ops/s",
            round(500 / (perf_counter() - start)),
            "p95/p99 ms",
            round(timings[474], 2),
            round(timings[494], 2),
        )
        print("Redis account isolation and cooldown passed")
        from tests.chat_transport import exercise_transport

        await exercise_transport(db, cache, rp)


if __name__ == "__main__":
    asyncio.run(main())
