import asyncio
import os
import secrets
import subprocess
import sys
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError

from main import myApp
from modules.chat import live, routes
from src.security.chat_auth import auth_keys


class ApiSecurity(unittest.IsolatedAsyncioTestCase):
    async def test_device_and_socket_require_same_exact_origin(self):
        allowed = {"https://client.test", "http://localhost:8080"}
        state = SimpleNamespace(chat_origins=allowed, chat_db=object(), live_checks={})
        for origin in [*allowed, "https://client.test.example.org", "http://client.test", None]:
            request = AsyncMock()
            request.method = "POST"
            request.app = SimpleNamespace(state=state)
            request.headers = {"content-type": "application/json"}
            if origin:
                request.headers["origin"] = origin
            if origin in allowed:
                await routes.access(request, object())
            else:
                with self.assertRaises(HTTPException) as denied:
                    await routes.access(request, object())
                self.assertEqual(denied.exception.status_code, 403)
                self.assertEqual(denied.exception.detail, "Chat origin denied")
            with patch.object(live, "identify", side_effect=HTTPException(401)) as auth:
                await live.live(request)
                self.assertEqual(auth.await_count, int(origin in allowed))
                request.accept.assert_not_awaited()

    def test_production_routes(self):
        # Load the ASGI entry point with production settings before routes register.
        subprocess.run(
            [
                sys.executable, "-c",
                "from main import myApp; "
                "assert myApp.docs_url is myApp.redoc_url is myApp.openapi_url is None; "
                "assert not {'/docs','/redoc','/openapi.json','/docs/oauth2-redirect'} "
                "& {getattr(r,'path',None) for r in myApp.routes}",
            ],
            env={**os.environ, "NODE_ENV": "production"},
            check=True,
        )

    def test_independent_keys(self):
        env = dict(NODE_ENV="production", jwt_sec=secrets.token_hex(32),
                   encryption_key=secrets.token_hex(32))
        self.assertEqual(len(auth_keys(env)[0]), 32)
        for fields in (
            {"jwt_sec": "short"},
            {"jwt_sec": env["encryption_key"].upper()},
            {"SESSION_SECRET": env["jwt_sec"]},
            {"RATE_LIMIT_SECRET": env["encryption_key"]},
            {"AUTH_REDIS_URL": "redis://:" + env["jwt_sec"] + "@localhost"},
        ):
            with self.assertRaises(ValueError):
                auth_keys({**env, **fields})

    async def test_validation_error_redaction(self):
        marker = secrets.token_hex(12)
        err = RequestValidationError([{
            "type": "extra_forbidden", "input": marker,
            "loc": ("body", marker), "msg": marker,
        }], body=marker)
        response = await myApp.exception_handlers[RequestValidationError](None, err)
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(marker.encode(), response.body)
        self.assertIn("no-store", response.headers["cache-control"])

    async def test_metadata_stream_requires_room_grant_on_open_and_delivery(self):
        origin = "https://client.test"
        rid = "a" * 32
        who = SimpleNamespace(session_id="session", user_id="user", exp=time.time() + 30)
        for denied_on_open, status in ((True, 403), (False, 403), (False, 503)):
            state = SimpleNamespace(
                chat_origins={origin}, chat_db=object(), live_checks={}, sessions={}, room_events={}
            )
            ws = AsyncMock()
            ws.headers = {"origin": origin}
            ws.app = SimpleNamespace(state=state)
            waiting = asyncio.Event()

            async def receive():
                if not state.room_events:
                    return {"text": rid}
                await waiting.wait()

            async def notify(_):
                for event in state.room_events[rid]:
                    event.set()

            ws.receive.side_effect = receive
            ws.send_json.side_effect = notify
            decisions = [] if denied_on_open else [None]
            decisions.append(HTTPException(status))
            with (
                patch.object(live, "identify", return_value=who),
                patch.object(live, "verify_session"),
                patch.object(live, "membership", return_value={"state": "active", "uid": "user", "peer": "peer"}),
                patch.object(live, "social", side_effect=decisions),
            ):
                await asyncio.wait_for(live.live(ws), 2)
            if denied_on_open:
                ws.send_json.assert_not_awaited()
            else:
                ws.send_json.assert_awaited_once_with({"type": "ready", "v": 1})
            ws.close.assert_awaited_once_with(1013 if status == 503 else 1008)
            self.assertFalse(state.sessions or state.live_checks or state.room_events)
