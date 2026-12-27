"""Loopback authentication checks driven by the disposable Node test harness."""
import asyncio
import json
import os
import socket
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

if os.environ.get("NODE_ENV") != "test" or os.environ.get("AUTH_REDIS_URL") != (
    "redis://127.0.0.1:" + os.environ["REDIS_PORT"]
) or int(os.environ["REDIS_PORT"]) == 3224:
    raise RuntimeError("Requires the disposable Redis fixture")

from main import myApp
from src.security.chat_auth import auth_lifespan

# Exercise the actual routes and auth startup without requiring MongoDB.
myApp.router.lifespan_context = auth_lifespan
origin = "https://client.test"


async def exercise(host, token, invalid):
    headers = {"Cookie": "myAuthToken=" + token, "X-Forwarded-For": "192.0.2.241"}
    url = f"ws://{host}/api/chat/ws-test"

    def request(status, cookie=token):
        req = Request(f"http://{host}/api/chat/auth-test",
                      headers={**headers, "Cookie": "myAuthToken=" + cookie})
        try:
            with urlopen(req, timeout=3) as response:
                assert response.status == status and json.load(response)["success"]
        except HTTPError as error:
            assert error.code == status, (error.code, status)
            if status == 429:
                assert json.load(error)["code"] == "ACCOUNT_TEMPORARILY_BLOCKED"

    await asyncio.to_thread(request, 200)
    for cookie in ["", *invalid]:
        await asyncio.to_thread(request, 401, cookie)
    await asyncio.to_thread(request, 401, token[:-1] + ("0" if token[-1] != "0" else "1"))
    try:
        async with connect(url, origin="https://invalid.test", additional_headers=headers, proxy=None):
            raise AssertionError("Unexpected origin accepted")
    except InvalidStatus as error:
        assert error.response.status_code == 403
    async with connect(url, origin=origin, additional_headers=headers, proxy=None) as ws:
        await ws.send("test")
        assert json.loads(await ws.recv())["accepted"]
        print("READY", flush=True)
        action = (await asyncio.to_thread(sys.stdin.readline)).strip()
        assert action in ("blocked", "revoked")
        await asyncio.to_thread(request, 429 if action == "blocked" else 401)
        if action == "blocked":
            await ws.send("test")
        try:
            await asyncio.wait_for(ws.recv(), 3)
            raise AssertionError("Restricted socket remained active")
        except ConnectionClosed:
            assert ws.close_code == 1008
    print("PASS", flush=True)


async def main():
    fixture = json.loads(sys.stdin.readline())
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(myApp, log_level="warning", proxy_headers=False,
                                                ws="websockets-sansio"))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            while not server.started:
                if task.done():
                    await task
                    raise RuntimeError("Auth server failed to start")
                await asyncio.sleep(0.01)
            await exercise("127.0.0.1:" + str(listener.getsockname()[1]), **fixture)
        finally:
            server.should_exit = True
            await task


if __name__ == "__main__":
    asyncio.run(main())
