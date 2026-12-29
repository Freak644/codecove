import unittest
from datetime import timedelta

from fastapi import HTTPException
from pydantic import ValidationError

from modules.chat.envelopes import permitted
from modules.chat.policy import Change, authorize
from modules.chat.store import now


class Roles(unittest.TestCase):
    def setUp(self):
        self.owner = {"uid": "owner", "state": "active", "role": "owner", "powers": []}
        self.admin = {
            **self.owner,
            "uid": "admin",
            "role": "admin",
            "powers": ["ban", "mute", "tag", "pin", "poll"],
        }
        self.user = {**self.owner, "uid": "user", "role": "member"}
        self.room = {
            "owner": "owner",
            "group": True,
            "polls": True,
            "member_polls": False,
        }

    def test_group_photo(self):
        image = "a" * 7744
        command = Change(version=1, action="avatar", value=image)
        self.assertEqual(authorize(self.room, self.owner, self.owner, command, now()),
                         ({"avatar_pixels": image}, {}))
        for actor in (self.admin, self.user):
            with self.assertRaises(HTTPException):
                authorize(self.room, actor, actor, command, now())
        with self.assertRaises(HTTPException):
            authorize({"group":False}, self.owner, self.owner, command, now())
        for invalid in ("https://example.test", "a"*7743, "!"*7744, True):
            with self.assertRaises(HTTPException):
                authorize(self.room, self.owner, self.owner,
                          Change(version=1, action="avatar", value=invalid), now())

    def test_owner_is_immutable(self):
        for actor in (self.admin, self.owner):
            for action in ("ban", "mute", "remove", "admin", "demote"):
                command = Change(version=1, target="owner", action=action)
                with self.assertRaises(HTTPException):
                    authorize(self.room, actor, self.owner, command, now())
        with self.assertRaises(ValidationError):
            Change(version=1, action="transfer", target="other")

    def test_no_peer_or_global_changes(self):
        for action in ("ban", "mute", "demote"):
            command = Change(version=1, action=action, target="peer")
            with self.assertRaises(HTTPException):
                authorize(
                    self.room, self.admin, {**self.admin, "uid": "peer"}, command, now()
                )
        for action in ("files", "images", "polls", "member_polls", "training"):
            command = Change(version=1, action=action, value=True)
            with self.assertRaises(HTTPException):
                authorize(self.room, self.admin, self.admin, command, now())

    def test_categories_and_polls(self):
        for images in (True, False):
            for files in (True, False):
                room = {**self.room, "images": images, "files": files}
                for kind, allowed in (("image", images), ("file", files)):
                    if allowed:
                        permitted(room, self.user, kind, now())
                    else:
                        with self.assertRaises(HTTPException):
                            permitted(room, self.user, kind, now())
        permitted(self.room, self.admin, "poll", now())
        with self.assertRaises(HTTPException):
            permitted(self.room, self.user, "poll", now())
        permitted({**self.room, "member_polls": True}, self.user, "poll", now())
        with self.assertRaises(HTTPException):
            permitted({**self.room, "polls": False}, self.owner, "poll", now())
        end = now() + timedelta(minutes=1)
        muted = {**self.user, "muted_until": end}
        with self.assertRaises(HTTPException):
            permitted(self.room, muted, "text", now())
        permitted(self.room, muted, "text", end)
