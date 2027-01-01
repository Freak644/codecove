import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from modules.chat import live, routes


class ChatStyles(unittest.IsolatedAsyncioTestCase):
    def test_profile_subscriptions_follow_membership_and_disconnect(self):
        events = {}
        first, second = object(), object()
        previous = live.watch_profiles(events, first, set(), {"a", "b"})
        live.watch_profiles(events, second, set(), {"a", "c"})
        self.assertEqual(events["style:a"], {first, second})
        current = live.watch_profiles(events, first, previous, {"a", "d"})
        self.assertNotIn("style:b", events)
        self.assertEqual(events["style:d"], {first})
        live.watch_profiles(events, first, current, set())
        self.assertEqual(events, {"style:a": {second}, "style:c": {second}})

    async def test_profile_grant_includes_active_senders_beyond_member_page(self):
        db = MagicMock()
        actor = {"uid": "u49", "role": "member", "state": "active", "powers": []}
        db.memberships.find_one = AsyncMock(return_value=actor)
        db.conversations.find_one = AsyncMock(return_value={"group": True, "owner": "u00"})
        db.policy_changes.find_one = AsyncMock(return_value=None)
        members = [{"uid": f"u{i:02}"} for i in range(50)]
        cursor = db.memberships.find.return_value
        cursor.sort.return_value.limit.return_value.to_list = AsyncMock(return_value=members[:40])
        cursor.limit.return_value.to_list = AsyncMock(return_value=members)
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(auth_redis=AsyncMock())))
        request.app.state.auth_redis.exists.return_value = 0
        ctx = {"me": {"user_id": "u49"}, "blocked": []}
        with patch.object(routes, "profile_grant") as grant:
            result = await routes.details(request, "room", auth=(db, ctx))
        self.assertEqual(result["next"], "u39")
        self.assertEqual(result["members"], members[:40])
        grant.assert_awaited_once_with(request, {m["uid"] for m in members})
        db.memberships.find.assert_called_with({"room": "room", "state": "active"}, {"uid": 1, "_id": 0})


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
            patch.object(live, "membership", return_value={"state": "active", "uid": "user", "peer": "peer"}),
            patch.object(live.asyncio, "wait", side_effect=wake),
        ):
            await live.live(ws)
        ws.send_json.assert_awaited_once_with({"type": "ready", "v": 1})
        ws.close.assert_awaited_once_with(1008)
        self.assertFalse(state.sessions or state.live_checks or state.room_events)
