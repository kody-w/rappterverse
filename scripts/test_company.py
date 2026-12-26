"""Tests for scripts/company.py: the writer is a stand-in, nothing real is changed."""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import company

NOW = datetime(2026, 12, 26, 17, 0, tzinfo=timezone.utc)
SAID = {"lines": [{"who": "BoltAmp", "says": "Give me  the rope."}, {"who": "RuneKeeper", "says": "No."}, {"who": "BoltAmp", "says": "Then hold the lamp."}],
        "now": ["RuneKeeper has the rope."], "wants": {"BoltAmp": "the rope", "Nobody": "x"}, "joins": "QuillFall"}


class Company(unittest.TestCase):
    def setUp(self):
        self.old, folder = company.STATE, tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.addCleanup(lambda: setattr(company, "STATE", self.old))
        company.STATE = Path(folder.name)
        where = {"boltamp-001": "dungeon", "runekeeper-001": "dungeon", "sage-001": "hub", "quillfall-001": "dungeon"}
        names = {"boltamp-001": "BoltAmp", "runekeeper-001": "RuneKeeper", "sage-001": "Sage", "quillfall-001": "QuillFall"}
        self.write("agents.json", {"agents": [{"id": i, "name": names[i], "world": w} for i, w in where.items()]})
        self.write("chat.json", {"messages": [{"id": "msg-7", "author": {"id": "boltamp-001", "name": "BoltAmp"}, "content": "Anyone?",
                                              "world": "dungeon", "type": "chat", "timestamp": "2026-12-26T16:59:50Z"}]})

    def write(self, name, data):
        (company.STATE / name).write_text(json.dumps(data), encoding="utf-8")

    def talk(self, *answers):
        self.asked, left = [], list(answers)
        def writer(text):
            self.asked.append(text)
            return left.pop(0) if isinstance(left[0], str) else json.dumps(left.pop(0))
        return company.talk_in("dungeon", NOW, writer)

    def test_a_talk_is_a_chain_of_new_lines_and_is_kept(self):
        new, kept = self.talk(SAID)
        self.assertEqual(["msg-8", "msg-9", "msg-10"], [m["id"] for m in new])
        self.assertEqual([None, "msg-8", "msg-9"], [m.get("replyTo") for m in new])
        self.assertEqual("Give me the rope.", new[0]["content"])
        times = [m["timestamp"] for m in new]
        self.assertEqual(times, sorted(times))
        self.assertGreater(times[0], "2026-12-26T16:59:50Z")
        self.assertLessEqual(times[-1], "2026-12-26T17:00:10Z")
        self.assertEqual((["RuneKeeper has the rope."], {"BoltAmp": "the rope"}), (kept["now"], kept["wants"]))
        self.assertIn("quillfall-001", kept["people"], "a neighbour who comes in and stays belongs to it")

    def test_whoever_is_away_does_not_speak(self):
        away = {**SAID, "lines": SAID["lines"] + [{"who": "Sage", "says": "I'm here!"}]}
        new, _ = self.talk(away, SAID)
        self.assertIn("Sage is away, in the hub", self.asked[0])
        self.assertIn("Sage isn't here", self.asked[1])
        with self.assertRaises(ValueError):
            self.talk(away, away)

    def test_what_cannot_be_used_is_refused(self):
        names = {"BoltAmp", "RuneKeeper"}
        for wrong in ("no", json.dumps({**SAID, "now": []}), json.dumps({**SAID, "lines": SAID["lines"][:2]}),
                      json.dumps({**SAID, "lines": SAID["lines"][:2] + [{"who": "BoltAmp", "says": "see https://x.y"}]}),
                      json.dumps({**SAID, "lines": [SAID["lines"][0]] * 3})):
            with self.assertRaises(ValueError):
                company.read(wrong, names)

    def test_the_clock_keeps_them_from_skipping_a_night(self):
        self.assertIn("ended 30 minutes ago", company.clock(NOW, "2026-12-26T16:30:00Z"))
        self.assertNotIn("asleep", company.clock(NOW, None))
        self.assertIn("asleep", company.clock(datetime(2026, 12, 26, 8, 0, tzinfo=timezone.utc), None))

    def test_the_rest_of_the_world_leaves_them_alone(self):
        self.assertIn("boltamp-001", company.members())
        self.write("company.json", {"places": {"dungeon": {"people": ["quillfall-001"]}}})
        self.assertEqual({"quillfall-001"}, company.members())


if __name__ == "__main__":
    unittest.main()
