import unittest
from dataclasses import replace

from modules.chat.contribution import SyntheticIntake, Window


class Contribution(unittest.TestCase):
    def test_windows(self):
        intake = SyntheticIntake()
        window = Window(
            "old",
            1,
            1,
            (("a", 1, True), ("b", 1, True)),
            True,
            False,
            frozenset(("a", "b")),
            all_adults=True,
        )
        declined = replace(window, permissions=(("a", 1, True), ("b", 2, False)))
        changed = replace(window, epoch=2)
        fresh = replace(window, permissions=(("a", 1, True), ("b", 3, True)))

        def grant(mid, start=window, end=window, kind="new_online_text"):
            return intake.authorize(mid, "a", "device", kind, start, end)

        def send(mid, current=window):
            return intake.submit(mid, "a", "device", current, "Synthetic [redacted]")

        self.assertFalse(grant("old", declined, window))
        self.assertFalse(grant("old"))
        self.assertFalse(grant("declined", declined, declined))
        for index, invalid in enumerate(
            (
                replace(window, allowed=False),
                replace(window, all_adults=False),
                replace(window, disappearing=True),
                replace(window, roster=frozenset(("a", "b", "c"))),
            )
        ):
            self.assertFalse(grant(str(index), invalid, invalid))
        self.assertFalse(grant("joined", window, changed))
        self.assertFalse(grant("forward", kind="forward"))
        self.assertTrue(grant("once"))
        self.assertTrue(send("once"))
        self.assertFalse(send("once"))
        self.assertIsNone(intake.take("once", declined))
        self.assertTrue(grant("upload"))
        intake.invalidate("old")
        self.assertFalse(send("upload", fresh))
        self.assertTrue(grant("new", fresh, fresh))
        self.assertTrue(send("new", fresh))
        self.assertEqual(intake.take("new", fresh), "Synthetic [redacted]")
