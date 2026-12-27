"""Tests for scripts/stock.py: the writer is a stand-in, the stock lies in a temporary folder."""
import json
import unittest
from datetime import datetime, timedelta, timezone

import company
import stock
import test_company

NOW = datetime(2026, 12, 28, 1, 0, tzinfo=timezone.utc)
ASK = {"to": "BoltAmp", "ask": "Who gets the only rope tonight, him or me?", "choices": ["BoltAmp", "RuneKeeper"]}
PLAYED = {"scenes": [[{"who": "BoltAmp", "says": "Line."}] * 5] * 2, "after": [[{"who": "BoltAmp", "says": "Later."}] * 3] * 2}


class Stock(unittest.TestCase):
    write = test_company.Company.write

    def setUp(self):
        test_company.Company.setUp(self)
        self.old_file, stock.FILE = stock.FILE, company.STATE / "stock/stock.json"
        self.addCleanup(lambda: setattr(stock, "FILE", self.old_file))
        places, self.places = company.PLACES, {"dungeon": company.PLACES["dungeon"]}
        company.PLACES = self.places
        self.addCleanup(lambda: setattr(company, "PLACES", places))
        self.start = {"people": ["boltamp-001", "runekeeper-001"], "now": ["x"], "oil": 5, "things": [{"name": "the lamp", "about": "old"}]}
        self.write("company.json", {"places": {"dungeon": self.start}})

    def build(self, hours, fail=False):
        self.asked, n = [], [0]

        def writer(text):
            self.asked.append(text)
            if fail:
                raise RuntimeError("no answer from the writer")
            if "The visitor can answer" in text:
                return json.dumps(PLAYED)
            n[0] += 1
            return json.dumps({**test_company.SAID, "lines": [{"who": "BoltAmp", "says": f"Talk {n[0]}."}, *test_company.SAID["lines"][1:]], "now": [f"True after {n[0]}."], "deed": ASK, "came": "He has it and the other one minds."})
        state = {name: json.loads((company.STATE / name).read_text()) for name in ("agents.json", "chat.json", "company.json")}
        return stock.build(NOW + timedelta(hours=hours), company, state, NOW, writer, lambda: [])["places"]["dungeon"]

    def test_talks_go_on_from_each_other_on_a_pretend_clock_and_change_nothing_real(self):
        before = (company.STATE / "company.json").read_text()
        made = self.build(15)
        self.assertEqual(5, len(made))
        self.assertEqual(before, (company.STATE / "company.json").read_text())
        talks = [t for t in self.asked if "The visitor can answer" not in t]
        self.assertIn("True after 1.", talks[1], "the second goes on from the first")
        self.assertIn("It is Monday", talks[4])
        self.assertIn("written ahead", talks[0])
        self.assertTrue(made[0]["kept"]["deed"]["ahead"])
        self.assertEqual(("dungeon-2026-12-28", "dungeon-2026-12-29"), (made[0]["kept"]["deed"]["id"], made[-1]["kept"]["deed"]["id"]), "the question of one day is settled and the next one asked")
        self.assertEqual("load", company.load.__name__)

    def test_each_is_played_at_its_hour_and_the_dice_stay_real(self):
        self.build(12)
        self.assertTrue(stock.in_force(NOW))
        self.assertFalse(stock.in_force(NOW + timedelta(hours=13)), "it ends by itself")
        self.assertEqual([], stock.due(NOW - timedelta(minutes=1)))
        [(world, talk)] = stock.due(NOW + timedelta(hours=6, minutes=5))
        self.assertEqual("Talk 3.", talk["lines"][0]["says"], "after a pause only the latest is heard")
        self.assertEqual([], stock.due(NOW + timedelta(hours=6, minutes=5)), "and nothing twice")
        at = NOW + timedelta(hours=10, minutes=5)
        new, kept = stock.play(company, "dungeon", talk, at, number=lambda day: (7, "seed", "https://example/7"))
        self.assertEqual(["msg-8", "msg-9", "msg-10"], [m["id"] for m in new])
        self.assertEqual([None, "msg-8", "msg-9"], [m.get("replyTo") for m in new])
        self.assertLessEqual(new[-1]["timestamp"], stock.stamp(at))
        self.assertEqual((new, 180, new[-1]["timestamp"]), (kept["talk"], kept["gap"], kept["lastTalk"]))
        self.assertEqual(company.begin_day(self.start, at, lambda day: (7, "seed", "https://example/7"))["morning"], kept["morning"])

    def test_what_the_dice_took_is_gone_from_what_was_written_ahead(self):
        talk = {"lines": [{"id": "boltamp-001", "name": "BoltAmp", "says": "Hello."}], "kept": {**self.start, "lost": []}}
        self.write("company.json", {"places": {"dungeon": {**self.start, "things": [], "lost": [{"name": "the lamp", "why": "it fell"}]}}})
        kept = stock.play(company, "dungeon", talk, NOW)[1]
        self.assertEqual(([], ["the lamp"]), (kept["things"], [t["name"] for t in kept["lost"]]))

    def test_without_a_writer_there_is_no_stock_and_it_gives_up(self):
        self.assertEqual([], self.build(30, fail=True))
        self.assertEqual(3, len(self.asked))
        self.assertFalse(stock.in_force(NOW))


if __name__ == "__main__":
    unittest.main()
