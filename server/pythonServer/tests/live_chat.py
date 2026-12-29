"""Local gateway test with real session issuance and a temporary MySQL schema."""

import asyncio
import json
import os
import socket
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from secrets import token_bytes
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

import uvicorn
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

NODE_ENVIRONMENT = os.environ.copy()

from main import myApp
from modules.chat.envelopes import persist, visible
from modules.chat.store import key, now
from src.config.settings import settings

ORIGIN = "http://localhost:8080"
GATE = "http://127.0.0.1:8080"
WS = "ws://127.0.0.1:8080/api/chat/v1/live"
SERVER = Path(__file__).resolve().parents[2]


async def request(
    actor, path, body=None, status=200, recipient="", origin=ORIGIN, short=False
):
    headers = {
        "Origin": origin,
        "Cookie": "myAuthToken=" + actor["short" if short else "cookie"],
    }
    if path.startswith("/api/chat/v1/") and path.split("/")[-1] not in (
        "capabilities",
        "consent",
    ):
        ticket = await request(
            actor, "/myServer/readUser/chatDirectory?recipient=" + recipient
        )
        headers["X-Chat-Directory"] = ticket["ticket"]

    def send():
        data = None if body is None else json.dumps(body).encode()
        url = (f"http://127.0.0.1:{actor['chatPort']}" if actor.get("chatPort") else GATE) + path
        if actor.get("testPort") and path.startswith("/myServer/"):
            url = f"http://127.0.0.1:{actor['testPort']}" + path.removeprefix("/myServer")
        req = Request(
            url,
            data=data,
            headers={**headers, "Content-Type": "application/json"},
        )
        try:
            with build_opener(ProxyHandler({})).open(req, timeout=8) as r:
                assert r.status == status, (path, r.status, status)
                return json.load(r)
        except HTTPError as e:
            assert e.code == status, (path, e.code, status)

    return await asyncio.to_thread(send)


@asynccontextmanager
async def accounts(db):
    node = await asyncio.create_subprocess_exec(
        "node",
        "scripts/liveChatAccounts.js",
        cwd=SERVER,
        env={**NODE_ENVIRONMENT, "CHAT_LIVE_TEST": "loopback"},
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    users = []
    try:
        line = await asyncio.wait_for(node.stdout.readline(), 30)
        if not line:
            raise RuntimeError("Node test account startup failed")
        users = json.loads(line)
        yield users
    finally:
        node.stdin.close()
        rc = await asyncio.wait_for(node.wait(), 20)
        if users:
            ids = [x["uid"] for x in users]
            pair = ":".join(sorted(ids))
            owned = {"$or": [{"owner": {"$in": ids}}, {"pair": pair}]}
            rooms = [
                row["_id"] async for row in db.conversations.find(owned, {"_id": 1})
            ]
            for name, query in [
                ("envelopes", {"room": {"$in": rooms}, "uid": {"$in": ids}}),
                ("memberships", {"room": {"$in": rooms}, "uid": {"$in": ids}}),
                ("policy_changes", {"room": {"$in": rooms}, "actor": {"$in": ids}}),
                ("devices", {"uid": {"$in": ids}}),
                ("device_accounts", {"_id": {"$in": ids}}),
                ("key_packages", {"uid": {"$in": ids}}),
                ("mls_groups", {"room": {"$in": rooms}}),
                ("parts", {"room": {"$in": rooms}}),
                ("receipts", {"room": {"$in": rooms}}),
                ("votes", {"room": {"$in": rooms}}),
                ("consents", {"_id": {"$in": ids}}),
                ("consent_changes", {"uid": {"$in": ids}}),
                ("conversations", owned),
            ]:
                await db[name].delete_many(query)
                assert not await db[name].find_one(query)
            for x in users:
                assert not await myApp.state.auth_redis.exists(
                    "auth:session:" + x["sid"], "auth:user:" + x["uid"] + ":sessions"
                )
            print("Scoped Mongo and session cleanup verified", flush=True)
        assert rc == 0, rc


async def closed(ws, seconds=4):
    try:
        frame = await asyncio.wait_for(ws.recv(), seconds)
        raise AssertionError(f"Unexpected socket event: {json.loads(frame)['type']}")
    except ConnectionClosed:
        assert ws.close_code == 1008, ws.close_code


def socket_for(user, short=False, origin=ORIGIN):
    return connect(
        f"ws://127.0.0.1:{user['chatPort']}/api/chat/v1/live" if user.get("chatPort") else WS,
        origin=origin,
        additional_headers={
            "Cookie": "myAuthToken=" + user["short" if short else "cookie"]
        },
        proxy=None,
        open_timeout=6,
    )


async def exercise(db, a, b):
    api = "/api/chat/v1/"
    assert (await request(a, api + "capabilities"))["storage"]
    assert (await request(b, api + "capabilities"))["storage"]
    assert (await request(a, "/myServer/readUser/chatDirectory?q=" + b["username"]))[
        "users"
    ][0]["user_id"] == b["uid"]
    for sender, recipient, expected in [(a, b, False), (b, a, True)]:
        grant = await request(sender, "/myServer/readUser/chatDirectory?recipient=" + recipient["username"])
        raw = await myApp.state.auth_redis.getdel("chat:directory:" + sender["sid"] + ":" + grant["ticket"])
        assert json.loads(raw)["direct"] is expected
    print("Everyone and Requests produce distinct session-bound grants", flush=True)
    group = "test_" + key()[:15]
    body = {"title": "Integration check", "handle": group, "visibility": "private"}
    await request(a, api + "groups", body, 403, origin="https://untrusted.invalid")
    rid = (await request(a, api + "groups", body))["id"]
    path = api + "rooms/" + rid
    # Both metadata and device subscriptions require a current room grant.
    await request(a, path)
    async with socket_for(a, short=True) as ws:
        await ws.send(rid)
        assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
            "type": "ready",
            "v": 1,
        }
        await closed(ws, 10)
    await request(a, api + "capabilities", status=401, short=True)
    print("Short JWT expired on WebSocket and REST", flush=True)
    try:
        async with socket_for(a, origin="https://untrusted.invalid"):
            raise AssertionError("Unexpected WebSocket origin accepted")
    except InvalidStatus as e:
        assert e.response.status_code == 403
    await request(a, api + "groups", {**body, "handle": group.upper()}, 409)
    await request(b, path, status=403)
    assert not (await request(b, api + "groups?q=" + group))["items"]
    await request(a, path, {"action": "invite", "version": 1}, recipient=b["username"])
    await request(b, path, {"action": "accept", "version": 2})
    await request(b, path, {"action": "files", "version": 3, "value": True}, 403)
    await request(a, path, {"action": "leave", "version": 3}, 403)
    await request(
        a,
        path,
        {"action": "admin", "version": 3, "target": b["uid"], "value": ["mute"]},
    )
    await request(
        b, path, {"action": "mute", "version": 4, "target": a["uid"], "value": 10}, 403
    )
    await request(a, path, {"action": "demote", "version": 4, "target": b["uid"]})
    await request(b, path, {"action": "timer", "version": 4, "value": 1}, 409)
    await request(b, path)
    async with socket_for(b) as ws:
        await ws.send(rid)
        assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
            "type": "ready",
            "v": 1,
        }
        await asyncio.sleep(0.2)
        await request(a, path, {"action": "images", "version": 5, "value": True})
        assert json.loads(await asyncio.wait_for(ws.recv(), 4))["type"] == "invalidate"
        assert (await request(b, path))["room"]["files"] is False
        await request(
            a, path, {"action": "ban", "version": 6, "target": b["uid"], "value": 1}
        )
        await closed(ws)
    await request(b, path, status=403)
    print(
        "CSRF, group owner, stale versions, independent category settings and ban passed",
        flush=True,
    )
    await request(a, path, {"action": "unban", "version": 7, "target": b["uid"]})
    await request(a, path, {"action": "invite", "version": 8}, recipient=b["username"])
    await request(b, path, {"action": "accept", "version": 9})
    assert (await request(b, path))["me"]["role"] == "member"
    dms = await asyncio.gather(
        *(request(a, api + "direct", {}, recipient=b["username"]) for _ in range(3))
    )
    assert len({d["id"] for d in dms}) == 1
    dm = dms[0]["id"]
    dp = api + "rooms/" + dm
    assert any(
        r["id"] == dm for r in (await request(b, api + "inbox?tab=Requests"))["items"]
    )
    await request(b, dp, {"action": "accept", "version": 1})
    assert (await request(b, dp))["me"]["state"] == "active"
    print(
        "Two accounts, concurrent DM uniqueness, request inbox and acceptance passed",
        flush=True,
    )
    for p in (dp, path):
        for action in ("send", "upload", "vote"):
            await request(a, p, {"action": action, "version": 1}, 422)
        for route in ("messages", "attachments", "polls"):
            await request(a, p + "/" + route, {}, 422 if route == "messages" else 404)
    async with socket_for(b) as ws:
        await ws.send(dm)
        assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
            "type": "ready",
            "v": 1,
        }
        await ws.send(json.dumps({"action": "send"}))
        await closed(ws)
    print("Invalid DM and group payloads, invalid send frame rejected", flush=True)
    for i, hours in enumerate((0, 1, 168, 0)):
        await request(b, dp, {"action": "timer", "version": i + 2, "value": hours})
        room = (await request(a, dp))["room"]
        params = {
            "uid": a["uid"],
            "device": key(),
            "client_id": key(),
            "rid": dm,
            "epoch": room["epoch"],
            "version": room["version"],
            "kind": "text",
            "frame": token_bytes(128),
        }
        assert (await persist(db, **params)) == i + 1
        assert (await persist(db, **params)) == i + 1
    actor = await db.memberships.find_one({"room": dm, "uid": a["uid"]})
    for hours, n in ((0, 4), (2, 3), (169, 2)):
        assert (
            await db.envelopes.count_documents(
                visible(dm, actor, 5, now() + timedelta(hours=hours))
            )
            == n
        )
    before = await db.envelopes.find({"room": dm}).sort("seq").to_list()
    assert [x["timer"] for x in before] == [0, 1, 168, 0]
    for user in (a, b):
        assert not (await request(user, api + "consent"))["enabled"]
    for i, enabled in enumerate((True, False, True)):
        await request(a, api + "consent", {"enabled": enabled, "version": i})
    await request(a, api + "consent", {"enabled": False, "version": 1}, 409)
    assert not (await request(b, api + "consent"))["enabled"]
    await request(b, path, {"action": "training", "value": True, "version": 10}, 403)
    for i, enabled in enumerate((True, False, True)):
        await request(
            a, path, {"action": "training", "value": enabled, "version": 10 + i}
        )
        assert (await request(b, path))["room"]["training"] == enabled
        assert not (await request(b, api + "consent"))["enabled"]
    assert before == await db.envelopes.find({"room": dm}).sort("seq").to_list()
    print(
        "DM timer transitions, random-byte persistence, deduplication and consent/history isolation passed",
        flush=True,
    )
    if os.getenv("CHAT_BROWSER_TEST") == "1":
        process = await asyncio.create_subprocess_exec(
            "node",
            "tests/chat.live.mjs",
            cwd=SERVER.parent / "client",
            stdin=asyncio.subprocess.PIPE,
        )
        marker = "echo-private-" + key()
        await process.communicate(
            json.dumps([{**a, "marker": marker, "rid": rid, "dm": dm}, b]).encode()
        )
        assert process.returncode == 0, process.returncode
        assert (
            await db.devices.count_documents(
                {"uid": {"$in": [a["uid"], b["uid"]]}, "state": "active"}
            )
            == 2
        )
        real = await db.envelopes.find(
            {"room": {"$in": [rid, dm]}, "gid": {"$exists": True}}
        ).to_list()
        assert all(
            x["frame"].startswith(b"\0\1\0\2") and marker not in repr(x) for x in real
        )
        assert {"text", "file", "image", "poll", "vote"} <= {x["kind"] for x in real}
        for name in (
            "mls_groups",
            "devices",
            "key_packages",
            "receipts",
            "votes",
            "parts",
            "policy_changes",
        ):
            async for doc in db[name].find(
                {
                    "$or": [
                        {"uid": {"$in": [a["uid"], b["uid"]]}},
                        {"room": {"$in": [rid, dm]}},
                    ]
                }
            ):
                assert marker not in repr(doc)
        for room_id in (dm, rid):
            typing = await myApp.state.auth_redis.get("chat:typing:" + room_id)
            assert typing in (None, a["uid"], b["uid"])
        assert not await db.parts.count_documents({"room": {"$in": [rid, dm]}})
        print(
            "Verified MLS frames, scoped Mongo records, Redis typing state and staging cleanup",
            len(real),
            flush=True,
        )
        assert await db.envelopes.count_documents({"room": {"$in": [rid, dm]}}) >= 6
    await request(a, dp)
    async with socket_for(a) as ws:
        await ws.send(dm)
        assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
            "type": "ready",
            "v": 1,
        }
        await asyncio.sleep(0.2)
        await request(a, "/myServer/user/Logout", {})
        await closed(ws)
    await request(a, api + "capabilities", status=401)
    await request(b, api + "capabilities")
    await request(b, dp)
    async with socket_for(b) as ws:
        await ws.send(dm)
        assert json.loads(await asyncio.wait_for(ws.recv(), 3))["type"] == "ready"
        # No PUBLISH. Force Redis TTL alone to exercise the missed-event fallback.
        await myApp.state.auth_redis.expire("auth:session:" + b["sid"], 1)
        await closed(ws, 30)
    print("Idle socket closed after Redis expiry without a logout event", flush=True)
    await request(b, api + "capabilities", status=401)
    await request(b, "/myServer/readUser/chatDirectory", status=401)
    print(
        "Node logout closed Python socket, Redis expiry rejected by both services",
        flush=True,
    )


async def main():
    assert settings.chat_database == "echonexy_chat" and settings.MONGO_HOST in (
        "localhost",
        "127.0.0.1",
    )
    isolated = os.getenv("CHAT_ISOLATED") == "1"
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("127.0.0.1", 0 if isolated else 3223))
        server = uvicorn.Server(
            uvicorn.Config(
                myApp,
                access_log=False,
                proxy_headers=False,
                ws_max_size=4096,
                ws_max_queue=4,
                log_level="warning",
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            async with asyncio.timeout(20):
                while not server.started:
                    if task.done():
                        raise RuntimeError("FastAPI failed to start")
                    await asyncio.sleep(0.05)
            db = myApp.state.chat_db
            async with accounts(db) as actors:
                if isolated:
                    for actor in actors:
                        actor["chatPort"] = sock.getsockname()[1]
                await exercise(db, *actors)
        finally:
            server.should_exit = True
            await task


if __name__ == "__main__":
    asyncio.run(main())
