"""Isolated synthetic intake. No HTTP endpoint, transcript reader or training client."""

from dataclasses import dataclass
from time import monotonic


@dataclass(frozen=True)
class Window:
    room: str
    epoch: int
    policy: int
    permissions: tuple[tuple[str, int, bool], ...]
    allowed: bool
    disappearing: bool
    roster: frozenset[str]
    all_adults: bool = False

    def eligible(self, author):
        return (
            self.allowed
            and self.all_adults is True
            and self.roster == {uid for uid, _, _ in self.permissions}
            and len(self.roster) == len(self.permissions)
            and not self.disappearing
            and any(uid == author for uid, _, _ in self.permissions)
            and all(version > 0 and enabled for _, version, enabled in self.permissions)
        )


class SyntheticIntake:
    """Single-process test model. Only accepts pre-redacted, fixed test strings."""

    def __init__(self):
        self.pending = {}
        self.queue = {}
        self.seen = set()

    def authorize(self, message, author, device, kind, composing, acceptance):
        if message in self.seen:
            return False
        self.seen.add(message)
        if (
            kind != "new_online_text"
            or composing != acceptance
            or not acceptance.eligible(author)
        ):
            return False
        self.pending[message] = (author, device, acceptance, monotonic() + 30)
        return True

    def submit(self, message, author, device, current, copy):
        grant = self.pending.pop(message, None)
        if (
            not grant
            or grant[:3] != (author, device, current)
            or grant[3] <= monotonic()
        ):
            return False
        if copy != "Synthetic [redacted]":
            return False
        self.queue[message] = (current, copy)
        return True

    def invalidate(self, room):
        for bucket, index in ((self.pending, 2), (self.queue, 0)):
            for mid, row in list(bucket.items()):
                if row[index].room == room:
                    del bucket[mid]

    def take(self, message, current):
        row = self.queue.pop(message, None)
        return row[1] if row and current == row[0] else None
