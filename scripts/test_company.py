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
        return company.talk_in("dungeon", NOW, writer, number=lambda day: (1, "seed", "https://example/1"))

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

    def test_no_placeholder_is_ever_said(self):
        import github_llm
        from unittest import mock
        with mock.patch.object(github_llm, "_generate_copilot", side_effect=RuntimeError("timed out")), mock.patch.object(github_llm, "_check_budget", return_value=False):
            with self.assertRaisesRegex(RuntimeError, "daily budget exceeded"):
                github_llm.generate("You are somebody.", "Say something.")
        chat = json.loads((company.STATE / "chat.json").read_text())
        chat["messages"].append({"id": "msg-8", "author": {"id": "x", "name": "X"}, "content": github_llm._dry_run_fallback("", ""), "world": "hub", "timestamp": "2026-12-26T16:59:55Z"})
        self.write("chat.json", chat)
        lines = [{"id": "boltamp-001", "name": "BoltAmp", "says": "Hello."}]
        with mock.patch.object(company.stock, "in_force", return_value=True), mock.patch.object(company.stock, "due", return_value=[("dungeon", {"lines": lines, "kept": {"things": []}})]), \
                mock.patch.object(company, "stand"), mock.patch.object(company.deeds, "issues", return_value=[]), mock.patch.object(company, "morning_number", side_effect=OSError("down")), mock.patch.object(sys, "argv", ["company.py"]):
            self.assertEqual(0, company.main())
        self.assertEqual(["msg-7", "msg-8", "msg-9"], [m["id"] for m in json.loads((company.STATE / "chat.json").read_text())["messages"]], "the past is only added to, whatever stands in it; the page leaves it out")

    def test_a_place_remembers_its_talk_when_the_chat_has_moved_on(self):
        new, kept = self.talk(SAID)
        self.assertEqual(new, kept["talk"])
        self.write("company.json", {"places": {"dungeon": kept}})
        self.write("chat.json", {"messages": [{"id": "msg-99", "author": {"id": "other-001", "name": "Other"}, "content": "Fine day.", "world": "hub", "type": "chat", "timestamp": "2026-12-26T19:00:00Z"}]})
        self.talk(SAID)
        self.assertIn("BoltAmp: Give me the rope.", self.asked[0], "they go on from what they said last")

    def test_a_stranger_is_told_in_two_sentences_and_when_they_talk_again(self):
        self.write("company.json", {"places": {"dungeon": {"people": ["boltamp-001", "runekeeper-001"], "now": ["x"], "lastTalk": "2026-12-26T16:26:00Z"}}})
        new, kept = self.talk({**SAID, "sofar": "BoltAmp wants the only rope, and RuneKeeper has it."})
        self.assertEqual(("BoltAmp wants the only rope, and RuneKeeper has it.", 34), (kept["sofar"], kept["gap"]))
        self.assertIsNone(self.talk({**SAID, "sofar": "See https://x.y for all of it, really."})[1]["sofar"])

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
        self.assertIn("quillfall-001", company.members())
        self.assertNotIn("boltamp-001", company.members())
        self.assertIn("jazzshade-001", company.members(), "also where they haven't talked yet")

    def test_the_morning_comes_once_a_day_and_is_the_same_for_everybody(self):
        _, kept = self.talk(SAID)
        first = kept["morning"]
        self.assertEqual(("2026-12-26", "seed", "https://example/1"), (first["day"], first["number"], first["source"]))
        self.assertIn(first["text"], self.asked[0])
        self.assertEqual(kept["oil"], company.morning({}, "seed")[0]["oil"])
        self.write("company.json", {"places": {"dungeon": kept}})
        self.assertEqual((first, kept["oil"]), (lambda k: (k["morning"], k["oil"]))(self.talk(SAID)[1]))
        early = datetime(2026, 12, 27, 10, 0, tzinfo=timezone.utc)
        self.assertIs(kept, company.begin_day(kept, early, None))
        def none(day): raise OSError("down")
        self.assertIs(kept, company.begin_day(kept, datetime(2026, 12, 27, 12, tzinfo=timezone.utc), none))

    def test_no_morning_makes_oil_out_of_nothing_or_less_than_nothing(self):
        for seed in map(str, range(200)):
            for oil in (0, 1, 9):
                left = company.morning({"oil": oil}, seed)[0]["oil"]
                self.assertTrue(0 <= left <= oil + 1, (seed, oil, left))
        tried = [company.morning({"oil": 5, "tries": True}, str(i))[0]["oil"] for i in range(200)]
        plain = [company.morning({"oil": 5}, str(i))[0]["oil"] for i in range(200)]
        self.assertGreater(sum(tried), sum(plain), "going up for oil is worth it")
        self.assertFalse(company.morning({"oil": 5, "tries": True}, "1")[0]["tries"])

    def test_a_thing_stands_until_it_is_lost_and_never_comes_back(self):
        rake = {"name": "Half a rake", "looks": "tool", "about": "It has lost its teeth.", "by": ["BoltAmp", "Nobody"]}
        _, kept = self.talk({**SAID, "thing": rake})
        self.assertEqual([("Half a rake", ["BoltAmp"])], [(t["name"], t["by"]) for t in kept["things"]])
        self.write("company.json", {"places": {"dungeon": kept}})
        _, kept = self.talk({**SAID, "gone": {"name": "Half a rake", "why": "burnt"}, "thing": rake})
        self.assertEqual(([], [{"name": "Half a rake", "why": "burnt"}]), (kept["things"], kept["lost"]))
        _, kept = self.talk({**SAID, "thing": {**rake, "looks": "dragon"}, "gone": {"name": "the moon", "why": "x"}})
        self.assertEqual(len(kept["things"]), 1, "what can't be used changes nothing")

    def test_it_stands_in_the_world_on_a_free_spot(self):
        root = company.ROOT
        self.addCleanup(lambda: setattr(company, "ROOT", root))
        company.ROOT = company.STATE
        place = company.STATE / "worlds/dungeon"
        place.mkdir(parents=True)
        (place / "config.json").write_text(json.dumps({"bounds": {"x": [-12, 12], "z": [-12, 12]}}))
        arch = {"id": "arch", "type": "decoration", "position": {"x": 0, "y": 0, "z": 0}}
        (place / "objects.json").write_text(json.dumps({"objects": [arch]}))
        rake = {"name": "Half a rake", "looks": "tool", "about": "x", "by": ["BoltAmp"], "since": "2026-12-26T17:00:00Z"}
        seen = lambda: json.loads((place / "objects.json").read_text())["objects"]
        company.stand("dungeon", [rake])
        at = seen()[1]["position"]
        self.assertTrue(abs(at["x"]) + abs(at["z"]) >= 4 and max(abs(at["x"]), abs(at["z"])) <= 11)
        company.stand("dungeon", [rake, {**rake, "name": "A pot"}])
        self.assertEqual((at, 3), (seen()[1]["position"], len(seen())), "what stands stays where it is")
        company.stand("dungeon", [])
        self.assertEqual([arch], seen())

    def test_the_others_take_turns(self):
        self.write("company.json", {"places": {"hub": {"people": [], "lastTalk": "2026-12-26T12:00:00Z"}, "gallery": {"people": [], "lastTalk": "2026-12-26T11:00:00Z"},
                                               "marketplace": {"people": [], "lastTalk": "2026-12-26T13:00:00Z"}}})
        self.assertEqual(["dungeon", "gallery"], company.turn())


if __name__ == "__main__":
    unittest.main()
