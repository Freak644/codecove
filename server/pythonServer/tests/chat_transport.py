import asyncio
import json
import os
import secrets
import socket
import time
import uuid
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed

from src.config.settings import settings
from src.security.enforcement import digest


async def exercise_transport(db, cache, port):
    origin = "https://client.test"
    secret = secrets.token_hex(32)
    os.environ.update(
        NODE_ENV="test",
        AUTH_REDIS_URL=f"redis://127.0.0.1:{port}",
        CHAT_ALLOWED_ORIGINS=origin,
        RATE_LIMIT_SECRET=secret,
        jwt_sec=secrets.token_hex(32),
        encryption_key=secrets.token_hex(32),
        TRUSTED_PROXY_IPS="127.0.0.1",
        RATE_LIMIT_OVERRIDES="{}",
    )
    from main import myApp

    marker = digest(bytes.fromhex(secret), "control", "blocks")
    await cache.set(
        "enx:control:ready:" + marker, (await cache.info("server"))["run_id"]
    )
    credentials = {
        "user_id": "viewer",
        "session_id": "session",
        "device_id": "browser",
        "expires_at": int(time.time()) + 900,
    }
    await cache.hset("auth:session:session", mapping=credentials)
    code = """import {signAccess} from '../nodeServer/API/Login/accessTokens.js';
    console.log(encodeURIComponent((await signAccess(JSON.parse(process.argv[1]))).cookie))"""
    child = await asyncio.create_subprocess_exec(
        "node",
        "--input-type=module",
        "-e",
        code,
        json.dumps(credentials),
        stdout=asyncio.subprocess.PIPE,
    )
    token = (await child.communicate())[0].decode().strip()
    assert token and child.returncode == 0
    settings.MONGO_DATABASE = "practice_test"
    settings.CHAT_DATABASE = db.name
    settings.MONGO_HOST = "127.0.0.1"
    settings.MONGO_PORT = int(os.environ["TEST_MONGO_PORT"])
    settings.MONGO_DIRECT_CONNECTION = True
    settings.MONGO_REPLICA_SET = "chat"
    settings.MONGO_AUTH_DATABASE = db.name
    settings.MONGO_USERNAME = "fixture"
    settings.MONGO_PASSWORD = secrets.token_hex(32)
    await db.command(
        "createUser",
        settings.MONGO_USERNAME,
        pwd=settings.MONGO_PASSWORD,
        roles=[
            {"role": "readWrite", "db": db.name},
            {"role": "read", "db": settings.MONGO_DATABASE},
        ],
    )
    headers = {"Cookie": "myAuthToken=" + token}
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        address = "127.0.0.1:" + str(sock.getsockname()[1]) + "/api/chat/v1/"
        server = uvicorn.Server(
            uvicorn.Config(
                myApp,
                access_log=False,
                log_level="warning",
                ws="websockets-sansio",
                proxy_headers=False,
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))

        async def call(path, data=None, status=200, source=origin):
            ticket = str(uuid.uuid4())
            await cache.set(
                "chat:directory:session:" + ticket,
                json.dumps(
                    {
                        "me": {"user_id": "viewer", "username": "testuser"},
                        "peer": None,
                        "blocked": [],
                    }
                ),
                ex=10,
            )

            def send():
                req = Request(
                    "http://" + address + path,
                    data=json.dumps(data).encode() if data else None,
                    headers={
                        **headers,
                        "Origin": source,
                        "X-Chat-Directory": ticket,
                        "Content-Type": "application/json",
                    },
                )
                try:
                    with urlopen(req, timeout=3) as response:
                        assert response.status == status
                        return json.load(response)
                except HTTPError as err:
                    assert err.code == status, (path, err.code, status)

            return await asyncio.to_thread(send)

        try:
            async with asyncio.timeout(8):
                while not server.started:
                    if task.done():
                        raise RuntimeError("Full lifespan failed")
                    await asyncio.sleep(0.02)
            assert (await call("capabilities"))["storage"] is True
            saved_db = myApp.state.chat_db
            del myApp.state.chat_db
            try:
                assert (await call("capabilities"))["storage"] is False
                await call("groups?q=loser_3221", status=503)
            finally:
                myApp.state.chat_db = saved_db
            body = {"handle": "transport", "title": "Transport"}
            await call("groups", body, 403, "https://invalid.test")
            await call("groups", {**body, "owner": "another"}, 422)
            rid = (await call("groups", body))["id"]
            path = "rooms/" + rid
            assert (await call("inbox"))["items"][0]["id"] == rid
            assert (await call(path))["me"]["role"] == "owner"
            await call("consent", {"enabled": True, "version": 0})
            await call("consent", {"enabled": True, "version": 0}, 409)
            await call(path, {"action": "send", "version": 1}, 422)
            async with connect(
                "ws://" + address + "live",
                origin=origin,
                additional_headers=headers,
                proxy=None,
            ) as ws:
                await ws.send(rid)
                assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
                    "type": "ready",
                    "v": 1,
                }
                await asyncio.sleep(0.1)
                await call(path, {"action": "files", "version": 1, "value": True})
                assert (
                    json.loads(await asyncio.wait_for(ws.recv(), 3))["type"]
                    == "invalidate"
                )
                assert (await call(path))["room"]["files"]
                samples = []
                for burst in range(2):

                    async def open_tab():
                        tab = await connect(
                            "ws://" + address + "live",
                            origin=origin,
                            additional_headers=headers,
                            proxy=None,
                        )
                        await tab.send(rid)
                        assert json.loads(await asyncio.wait_for(tab.recv(), 3)) == {
                            "type": "ready",
                            "v": 1,
                        }
                        return tab

                    start = time.perf_counter()
                    tabs = await asyncio.gather(*(open_tab() for _ in range(8)))
                    print(
                        "8 simultaneous connections, handshake ms",
                        round((time.perf_counter() - start) * 1000, 2),
                    )
                    try:
                        await asyncio.sleep(0.55)
                        for j in range(3):
                            start = time.perf_counter()
                            await call(
                                path,
                                {
                                    "action": "images",
                                    "version": 2 + burst * 3 + j,
                                    "value": bool(j % 2),
                                },
                            )

                            async def measure(tab, start=start):
                                assert (
                                    json.loads(await asyncio.wait_for(tab.recv(), 3))[
                                        "type"
                                    ]
                                    == "invalidate"
                                )
                                samples.append((time.perf_counter() - start) * 1000)

                            await asyncio.gather(*(measure(tab) for tab in tabs + [ws]))
                            await asyncio.sleep(0.55)
                    finally:
                        await asyncio.gather(*(tab.close() for tab in tabs))
                samples.sort()
                print(
                    "Invalidation samples",
                    len(samples),
                    "p95/p99 ms",
                    round(samples[int(len(samples) * 0.95)], 2),
                    round(samples[int(len(samples) * 0.99)], 2),
                )
                await cache.delete("auth:session:session")
                await cache.publish("auth:revoked", "session")
                try:
                    await asyncio.wait_for(ws.recv(), 3)
                    raise AssertionError("Still active")
                except ConnectionClosed:
                    assert ws.close_code == 1008
            await call(path, status=401)
            from modules.chat.policy import Change, change_room

            await cache.hset("auth:session:session", mapping=credentials)
            owner = {
                "me": {"user_id": "creator", "username": "creator"},
                "blocked": [],
                "peer": None,
            }
            viewer = {
                "me": {"user_id": "viewer", "username": "viewer"},
                "blocked": [],
                "peer": None,
            }
            public = await db.conversations.find_one({"handle": "example"})
            rid = public["_id"]
            path = "rooms/" + rid
            await change_room(
                db, viewer, rid, Change(action="join", version=public["version"])
            )
            await call(path)
            async with connect(
                "ws://" + address + "live",
                origin=origin,
                additional_headers=headers,
                proxy=None,
            ) as ws:
                await ws.send(rid)
                assert json.loads(await asyncio.wait_for(ws.recv(), 3))["type"] == "ready"
                await cache.set("policy:group:" + rid, "1")
                await cache.publish("chat:changed", rid)
                await asyncio.wait_for(ws.wait_closed(), 3)
                assert ws.close_code == 1008
                await call(path, status=403)
            await cache.delete("policy:group:" + rid)
            await call(path)
            print("Group hide closed live subscription, denied HTTP and restored access")
            async with connect(
                "ws://" + address + "live",
                origin=origin,
                additional_headers=headers,
                proxy=None,
            ) as ws:
                await ws.send(rid)
                assert json.loads(await asyncio.wait_for(ws.recv(), 3)) == {
                    "type": "ready",
                    "v": 1,
                }
                await asyncio.sleep(0.1)
                await change_room(
                    db,
                    owner,
                    rid,
                    Change(
                        action="remove", target="viewer", version=public["version"] + 1
                    ),
                )
                await cache.publish("chat:changed", rid)
                try:
                    await asyncio.wait_for(ws.recv(), 3)
                    raise AssertionError("Removed member still subscribed")
                except ConnectionClosed:
                    assert ws.close_code == 1008
            await call(path, status=403)
            print("Removed membership blocked HTTP and closed live subscription")
            print(
                "Node cookie, HTTP, origin, schema, live invalidation and idle logout passed"
            )
        finally:
            server.should_exit = True
            await task
