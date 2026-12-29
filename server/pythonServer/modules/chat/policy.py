import re
import unicodedata
from datetime import timedelta
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .store import member, now, transaction


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


def clean(value, limit):
    value = unicodedata.normalize("NFKC", value).strip()
    if len(value) > limit or any(
        unicodedata.category(c)[0] == "C" or c in "<>" for c in value
    ):
        raise ValueError("Invalid public text")
    return value


def handle(value):
    value = value.strip().removeprefix("@").lower()
    if not re.fullmatch("[a-z0-9_]{6,50}", value) or value in {
        "system",
        "support",
        "echonexy",
        "official",
        "administrator",
    }:
        raise ValueError("Invalid or reserved handle")
    return value


class Group(Input):
    handle: str = Field(max_length=52)
    title: str = Field(max_length=80)
    visibility: Literal["public", "private"] = "private"

    @field_validator("handle")
    @classmethod
    def canonical(cls, value):
        return handle(value)

    @field_validator("title")
    @classmethod
    def title_text(cls, value):
        value = clean(value, 60)
        if not value:
            raise ValueError("Empty title")
        return value


Power = Literal["pin", "mute", "ban", "poll", "tag"]


class Change(Input):
    version: int = Field(ge=1, le=2**53)
    action: Literal[
        "invite",
        "join",
        "leave",
        "accept",
        "reject",
        "tab",
        "settings",
        "avatar",
        "timer",
        "images",
        "files",
        "polls",
        "member_polls",
        "training",
        "admin",
        "demote",
        "mute",
        "unmute",
        "ban",
        "unban",
        "tag",
        "remove",
    ]
    target: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    value: bool | int | str | list[Power] | Group | None = None

    @model_validator(mode="after")
    def shape(self):
        targeted = self.action in (
            "admin",
            "demote",
            "ban",
            "unban",
            "mute",
            "unmute",
            "tag",
            "remove",
        )
        if targeted != (self.target is not None):
            raise ValueError("Invalid action target")
        if (
            self.action
            in (
                "join",
                "leave",
                "reject",
                "accept",
                "unmute",
                "unban",
                "remove",
                "invite",
                "demote",
            )
            and self.value is not None
        ):
            raise ValueError("Unexpected action value")
        return self


def require(condition, status=403):
    if not condition:
        raise HTTPException(status, "Action unavailable")


def authorize(room, actor, target, change, at):
    action, value = change.action, change.value
    require(actor and actor["state"] == "active")
    owner = actor["uid"] == room.get("owner")
    admin = actor["role"] == "admin"
    if action == "timer":
        require(not room["group"] or owner)
        require(type(value) is int and 0 <= value <= 168, 422)
        return {"timer": value}, {}
    require(room["group"])
    if action == "avatar":
        require(owner)
        # 44 x 44 RGB with no headers or metadata, encoded without padding.
        require(value is None or (isinstance(value, str) and
                re.fullmatch(r"[a-zA-Z0-9+/]{7744}", value)), 422)
        return {"avatar_pixels": value}, {}
    if action == "settings":
        require(owner and isinstance(value, Group))
        return value.model_dump(), {}
    if action in ("images", "files", "polls", "member_polls", "training"):
        require(owner and type(value) is bool)
        return {action: value}, {}
    require(
        target
        and action
        in (
            "admin",
            "demote",
            "mute",
            "unmute",
            "ban",
            "unban",
            "tag",
            "remove",
            "leave",
        )
    )
    require(target["state"] == ("banned" if action == "unban" else "active"))
    same = actor["uid"] == target["uid"]
    if action == "tag":
        require(
            owner
            or (
                admin
                and "tag" in actor["powers"]
                and (same or target["role"] == "member")
            )
        )
        require(isinstance(value, str) and len(value) <= 40, 422)
        tag = value.strip()
        require(
            not tag
            or (
                re.fullmatch(r"[a-zA-Z0-9 _-]{1,24}", tag)
                and not re.search(
                    "admin|owner|moderator|official|staff",
                    re.sub("[ _-]", "", tag),
                    re.IGNORECASE,
                )
            ),
            422,
        )
        return {}, {"tag_name": tag}
    require(target["uid"] != room["owner"])
    if action == "leave":
        require(same)
        return {}, {"state": "left", "role": "member", "powers": [], "tag_name": ""}
    require(
        owner
        or (
            admin
            and target["role"] == "member"
            and action.removeprefix("un") in actor["powers"]
        )
    )
    if action in ("admin", "demote"):
        require(owner)
        if action == "admin":
            require(
                isinstance(value, list)
                and len(value) <= 5
                and len(set(value)) == len(value),
                422,
            )
        return {}, {
            "role": "admin" if action == "admin" else "member",
            "powers": value if action == "admin" else [],
        }
    if action in ("mute", "ban"):
        require(type(value) is int and 1 <= value <= 10080, 422)
        end = at + timedelta(minutes=value)
        if action == "mute":
            return {}, {"muted_until": end}
        return {}, {
            "state": "banned",
            "banned_until": end,
            "role": "member",
            "powers": [],
            "tag_name": "",
        }
    if action == "unmute":
        return {}, {"muted_until": None}
    require(owner or action == "unban")
    return {}, {
        "state": "left",
        "role": "member",
        "powers": [],
        "tag_name": "",
        "banned_until": None,
    }


async def change_room(db, ctx, rid, change):
    uid = ctx["me"]["user_id"]
    action = change.action

    async def write(s):
        at = now()
        room = await db.conversations.find_one({"_id": rid}, session=s)
        require(room and room.get("owner") not in ctx["blocked"])
        query = {"room": rid, "uid": uid}
        actor = await db.memberships.find_one(query, session=s)
        require(not actor or actor.get("peer") not in ctx["blocked"])
        require(room["version"] == change.version, 409)
        updates = {}
        target = uid
        if action == "invite":
            peer = ctx["peer"]
            require(
                room.get("owner") == uid
                and peer
                and peer["user_id"] not in ctx["blocked"]
            )
            target = peer["user_id"]
            query["uid"] = target
            previous = await db.memberships.find_one(query, session=s)
            require(
                not previous
                or previous["state"] == "left"
                or (previous["state"] == "banned" and previous["banned_until"] <= at)
            )
            invitation = member(rid, peer, state="pending", tab="Requests")
            await db.memberships.replace_one(query, invitation, upsert=True, session=s)
            patch = {}
        elif action == "join":
            require(room.get("visibility") == "public" and room["group"])
            require(
                not actor
                or actor["state"] == "left"
                or (actor["state"] == "banned" and actor["banned_until"] <= at)
            )
            row = member(rid, ctx["me"])
            row["joined_epoch"] = room["epoch"] + 1
            await db.memberships.replace_one(query, row, upsert=True, session=s)
            patch = {}
        elif action in ("accept", "reject"):
            require(actor and actor["state"] == "pending")
            patch = {
                "state": "active" if action == "accept" else "rejected",
                "tab": "General",
            }
            patch["joined_epoch"] = room["epoch"] + 1
        elif action == "tab":
            require(
                actor
                and actor["state"] == "active"
                and change.value in ("Primary", "General")
            )
            await db.memberships.update_one(
                query, {"$set": {"tab": change.value}}, session=s
            )
            return
        else:
            target = uid if action == "leave" else change.target or uid
            query["uid"] = target
            other = (
                actor
                if target == uid
                else await db.memberships.find_one(query, session=s)
            )
            updates, patch = authorize(room, actor, other, change, at)
        if patch:
            await db.memberships.update_one(query, {"$set": patch}, session=s)
        if action in ("images", "files") and change.value is False:
            await db.parts.delete_many({"room": rid, "kind": action[:-1]}, session=s)
        inc = {"version": 1}
        if action in ("join", "leave", "ban", "remove", "accept", "reject"):
            inc["epoch"] = 1
        await db.conversations.update_one(
            {"_id": rid}, {"$set": updates, "$inc": inc}, session=s
        )
        event = {
            "room": rid,
            "version": change.version + 1,
            "action": action,
            "actor": uid,
            "target": target,
            "at": at,
            "until": patch.get("muted_until") or patch.get("banned_until"),
        }
        if action in ("timer", "training"):
            event["value"] = change.value
        await db.policy_changes.insert_one(event, session=s)

    await transaction(db, write)
