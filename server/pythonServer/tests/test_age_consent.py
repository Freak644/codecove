import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from redis.exceptions import RedisError
from modules.chat.routes import Consent, consent, save_consent


class AgeConsent(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.cache = AsyncMock()
        self.request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(auth_redis=self.cache)))
        self.db = SimpleNamespace(consents=AsyncMock(), consent_changes=AsyncMock())
        self.auth = (self.db, SimpleNamespace(user_id="user", session_id="session"))

    async def test_default_deny_and_withdraw(self):
        self.db.consents.find_one.return_value = {"enabled": True, "version": 1}
        for flag in (None, "0", b"0"):
            self.cache.hget.return_value = flag
            result = await consent(self.request, self.auth)
            self.assertTrue(result["can_withdraw"])
            self.assertFalse(result["enabled"])
            with self.assertRaises(HTTPException) as failed:
                await save_consent(Consent(enabled=True, version=1), self.request, self.auth)
            self.assertEqual(failed.exception.status_code, 403)
        self.db.consents.update_one.assert_not_called()
        self.assertFalse((await self.save(False, 1))["enabled"])

    async def save(self, enabled, version):
        async def transaction(db, action):
            return await action(None)
        with patch("modules.chat.routes.transaction", transaction):
            return await save_consent(Consent(enabled=enabled, version=version), self.request, self.auth)

    async def test_adult_requires_explicit_choice_and_cache(self):
        self.db.consents.find_one.return_value = None
        self.cache.hget.return_value = b"1"
        self.assertFalse((await consent(self.request, self.auth))["enabled"])
        self.assertTrue((await self.save(True, 0))["enabled"])
        self.cache.hget.assert_called_with("auth:session:session", "adult")
        self.cache.hget.side_effect = RedisError()
        with self.assertRaises(HTTPException) as failed:
            await self.save(True, 0)
        self.assertEqual(failed.exception.status_code, 503)
