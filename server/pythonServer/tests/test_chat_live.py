import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from modules.chat import live


class LiveExpiry(unittest.IsolatedAsyncioTestCase):
    async def test_early_timer_wakeup_does_not_send_a_sync(self):
        origin = "http://localhost:8080"
        state = SimpleNamespace(
            chat_origins={origin}, chat_db=object(), live_checks={}, sessions={}, room_events={}
        )
        ws = AsyncMock()
        ws.headers = {"origin": origin}
        ws.app = SimpleNamespace(state=state)
        ws.receive.return_value = {"text": "a" * 32}
        who = SimpleNamespace(user_id="user", session_id="session", exp=time.time() + 30)

        async def wake(tasks, **options):
            # The timeout completes just before the wall clock reaches exp.
            # The next iteration reaches the actual deadline.
            if wake.called:
                who.exp = 0
            wake.called = True
            return set(), set(tasks)

        wake.called = False
        with (
            patch.object(live, "identify", return_value=who),
            patch.object(live, "verify_session"),
            patch.object(live, "social"),
            patch.object(live, "membership", return_value={"state": "active"}),
            patch.object(live.asyncio, "wait", side_effect=wake),
        ):
            await live.live(ws)
        ws.send_json.assert_awaited_once_with({"type": "ready", "v": 1})
        ws.close.assert_awaited_once_with(1008)
        self.assertFalse(state.sessions or state.live_checks or state.room_events)
