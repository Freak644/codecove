"""Run through tests/chat.sh with disposable loopback ports only."""

import asyncio
import json
import os
import secrets
from pathlib import Path
from time import perf_counter, time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException
from pymongo import AsyncMongoClient
from redis.asyncio import Redis

from modules.chat.devices import Proof, challenge, register
from modules.chat.policy import Change, Group, change_room
from modules.chat.routes import Consent, groups, inbox, report_snapshot, save_consent
from modules.chat.store import create, indexes


def user(name):
    return {"me": {"user_id": name, "username": name}, "peer": None, "blocked": []}


async def check_enrollment(db, cache):
    # Reproduce a browser left pending by a previous release. Exercise the
    # legacy record with a login cookie issued well over ten minutes ago.
    who = SimpleNamespace(session_id=secrets.token_hex(12), user_id="returning", device_id="browser")
    state = SimpleNamespace(auth_redis=cache, auth_secret=secrets.token_hex(32),
                            auth_cipher=AESGCM(secrets.token_bytes(32)))
    now = int(time())
    label = jwt.encode({"sub": who.device_id, "iss": "echonexy-auth", "aud": "echonexy-device",
                        "iat": now - 3600, "exp": now + 86400}, state.auth_secret, algorithm="HS256")
    iv = secrets.token_bytes(12)
    data = state.auth_cipher.encrypt(iv, label.encode(), b"echonexy:myDeviceToken:v1")
    cookie = ":".join(x.hex() for x in (iv, data[:-16], data[-16:]))
    req = SimpleNamespace(app=SimpleNamespace(state=state), headers={"origin": "https://client.test"},
                          cookies={"myDeviceToken": cookie})
    private = ec.generate_private_key(ec.SECP256R1())
    public = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private.public_key()))
    thumb = secrets.token_urlsafe(32)
    await db.devices.insert_many([
        {"uid": who.user_id, "session": "old", "device": "abc", "thumb": thumb,
         "proof": public, "state": "pending"},
        {"uid": who.user_id, "session": "another", "device": "def", "thumb": secrets.token_urlsafe(32),
         "state": "pending"},
    ])
    rid = await create(db, user(who.user_id), Group(title="Return", handle="returning", visibility="private"), 24)

    async def proof(fingerprint=thumb):
        nonce = (await challenge(req, (db, who)))["nonce"]
        claims = {"sub": who.user_id, "aud": "echonexy-device", "iat": now, "exp": now+45,
                  "device": "abc", "thumb": fingerprint, "jti": nonce}
        return Proof(token=jwt.encode(claims, private, algorithm="ES256", headers={"jwk": public}))

    async def denied(body):
        try:
            await register(body, req, (db, who))
        except HTTPException as exc:
            assert exc.status_code == 403
        else:
            raise AssertionError("Invalid registration accepted")

    await denied(await proof(secrets.token_urlsafe(32)))
    before = (await db.conversations.find_one({"_id": rid}))["epoch"]
    signed = await proof()
    assert (await register(signed, req, (db, who)))["state"] == "active"
    await denied(signed)
    assert (await register(await proof(), req, (db, who)))["state"] == "active"
    assert (await db.conversations.find_one({"_id": rid}))["epoch"] == before + 1
    assert (await db.devices.find_one({"device": "def"}))["state"] == "pending"
    print("Legacy pending browser activated once, replay and mismatched fingerprint rejected")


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
        async with Redis(port=rp, decode_responses=True) as session_cache:
            await check_enrollment(db, session_cache)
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
        assert await db.memberships.find_one({"room":ids[0],"uid":"second","state":"pending","tab":"Requests"})
        # Changing a preference must not auto-accept an existing request.
        assert await create(db, {**pair, "direct": True}, None, 24) == ids[0]
        assert await db.memberships.find_one({"room":ids[0],"uid":"second","state":"pending"})
        direct = await create(db, {**owner, "peer":c["me"], "direct":True}, None, 24)
        assert await db.memberships.find_one({"room":direct,"uid":"third","state":"active","tab":"General"})
        request = SimpleNamespace(
            app=SimpleNamespace(state=SimpleNamespace(auth_redis=cache)),
            state=SimpleNamespace(chat_session="directory-test"),
        )
        assert len((await groups(request, auth=(db, b)))["items"]) == 1
        assert not (await groups(request, auth=(db, {**b, "blocked": ["creator"]})))["items"]

        assert await report_snapshot(rid, request, (db, b)) == {"ready": True}
        snapshot = json.loads(await cache.get("public-group:directory-test:" + rid))
        assert snapshot["publicGroup"] and snapshot["target"] == rid

        async def listed():
            page = await inbox(request, tab="All", auth=(db, owner))
            return {item["id"] for item in page["items"]}

        before = await listed()
        assert rid in before
        await cache.set("policy:group:" + rid, "1")
        assert not (await groups(request, auth=(db, b)))["items"]
        assert await listed() == before - {rid}
        try:
            await report_snapshot(rid, request, (db, b))
        except HTTPException as exc:
            assert exc.status_code == 404
        else:
            raise AssertionError("Hidden group returned a report snapshot")
        await cache.delete("policy:group:" + rid)
        assert await listed() == before
        assert len((await groups(request, auth=(db, b)))["items"]) == 1
        print("Group reporting, discovery, inbox hiding and restoration passed")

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
        assert not (await groups(request, auth=(db, c)))["items"]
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
                request=SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(
                    auth_redis=AsyncMock(hget=AsyncMock(return_value="1"))))),
                auth=(db, SimpleNamespace(user_id="creator", session_id="test")),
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
