"""Account-scoped change hints. The directory grant still controls every inbox read."""
import asyncio

from pymongo.errors import PyMongoError
from redis.exceptions import RedisError

from .store import key, now

FOLDERS = ("General", "Primary", "Requests")


async def revision(cache, uid):
    name = "chat:inbox:" + uid
    current = await cache.get(name)
    if current:
        return current
    initial = key()
    return await cache.set(name, initial, nx=True, get=True, ex=86400) or initial


# Keep one predecessor so subscribers can apply a single activity change
# without rereading every folder. Gaps always require a fresh directory grant.
ACTIVITY = """
local prior = redis.call('GET', KEYS[1])
redis.call('SET', KEYS[1], ARGV[1], 'EX', 86400)
if prior then
    redis.call('SET', KEYS[2], ARGV[1] .. ':' .. prior .. ':' .. ARGV[2], 'EX', 30)
end
redis.call('PUBLISH', 'chat:changed', ARGV[3])
"""


async def notify(app, users, activity=None):
    try:
        async with app.state.auth_redis.pipeline(transaction=False) as pipe:
            for uid in set(users):
                if activity:
                    pipe.eval(ACTIVITY, 2, "chat:inbox:" + uid, "chat:activity:" + uid,
                              key(), activity, "inbox:" + uid)
                    continue
                pipe.set("chat:inbox:" + uid, key(), ex=86400)
                pipe.publish("chat:changed", "inbox:" + uid)
            await pipe.execute()
    except RedisError:
        pass  # The durable membership index is authoritative on resync.


async def changed(app, db, rid, *extra, activity=False):
    try:
        users = {uid for uid in extra if uid}
        async for row in db.memberships.find(
            {"room": rid, "state": {"$in": ["active", "pending"]}}, {"uid": 1}
        ):
            users.add(row["uid"])
            if len(users) >= 128:
                await notify(app, users, rid if activity else None)
                users.clear()
        if users:
            await notify(app, users, rid if activity else None)
    except PyMongoError:
        pass  # A committed send must not become a failed acknowledgement.


async def folder(db, uid, tab, after):
    selector = {"uid": uid, "tab": tab, "state": {"$in": ["pending", "active"]}}
    if after:
        anchor = await db.memberships.find_one({**selector, "room": after}, {"touched": 1})
        if not anchor:
            return [], None
        at = anchor.get("touched")
        selector["$or"] = [{"touched": at, "room": {"$lt": after}}]
        if at:
            selector["$or"].extend([{"touched": {"$lt": at}}, {"touched": None}])
    rows = await db.memberships.find(selector).sort([("touched", -1), ("room", -1)]).limit(41).to_list()
    return rows[:40], rows[39]["room"] if len(rows) > 40 else None


def activity_fields(last, membership, read, at):
    if (last and membership["state"] == "active"
            and last["epoch"] >= membership.get("joined_epoch", 1)
            and (not last.get("expires") or last["expires"] > at)):
        return dict(at=last["at"], seq=last["seq"], expires=last.get("expires"),
                    unread=last["uid"] != membership["uid"] and read < last["seq"])
    return {}


async def listing(db, ctx, tab, after):
    uid = ctx["me"]["user_id"]
    tabs = FOLDERS if tab == "All" else (tab,)
    pages = await asyncio.gather(*(folder(db, uid, t, after) for t in tabs))
    cursors = {t: page[1] for t, page in zip(tabs, pages)}
    rows = [m for page, _ in pages for m in page]
    ids = [row["room"] for row in rows]
    rooms = {r["_id"]: r async for r in db.conversations.find(
        {"_id": {"$in": ids}}, {"title": 1, "handle": 1, "group": 1, "owner": 1,
                                "created": 1, "avatar_pixels": 1, "latest": 1})}
    reads = {r["room"]: r.get("read", 0) async for r in db.receipts.find(
        {"uid": uid, "room": {"$in": ids}}, {"room": 1, "read": 1})}
    items = []
    at = now()
    for m in rows:
        r = rooms.get(m["room"])
        if not r:
            continue
        peer = m.get("peer")
        blocked = bool(peer and peer in ctx.get("blocked_by_me", []))
        if (peer or r.get("owner")) in ctx["blocked"] and not blocked:
            continue
        item = {"id": m["room"], "name": r.get("title") or m.get("handle"),
                "handle": r.get("handle") or m.get("handle"), "group": r["group"],
                "tab": m["tab"], "peer": peer, "avatar_pixels": r.get("avatar_pixels"),
                "blocked": blocked, "at": r.get("created")}
        if blocked:
            item["handle"] = item["name"] = ctx["blocked_by_me"][peer]
        if not blocked:
            item.update(activity_fields(r.get("latest"), m, reads.get(m["room"], 0), at))
        items.append(item)
    return {"uid": uid, "items": items, "cursors": cursors, "next": cursors.get(tab)}
