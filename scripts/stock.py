#!/usr/bin/env python3
"""Talks written ahead, so that the world goes on when its writer can't be paid for a while.

Rappterbook has its days written ahead and lives through the end of a month. The Rappterverse was written talk by talk: without AI credits it fell silent at once.

    python3 scripts/stock.py build --until 2027-01-01T00:20:00Z     every place goes on from where it stands now, on a pretend clock, one talk every three hours
    python3 scripts/stock.py look                                   what is in stock

While a stock is in force, scripts/company.py plays from it, each talk at its hour, and asks no AI anything. It ends at its hour or when the file is removed; then the
writer goes on from the last talk that was played. What can't be known ahead isn't pretended: the dungeon's morning is still thrown by that day's public number.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import os
import subprocess
import sys
import threading
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

FILE = Path(os.environ.get("RAPPTERVERSE_STOCK", Path.home() / ".local/state/rappterverse/stock.json"))
RAW = "https://raw.githubusercontent.com/kody-w/rappterverse/main/state/"
EVERY = timedelta(hours=3)
NOTE = ("\n\nThis talk is written ahead and is heard at the hour THE CLOCK says. Don't say how many nights of lamp oil are left, what the weather is, or what the morning brought: "
        "nobody knows that yet.")
stamp = lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: E731
when = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731


def read() -> dict:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def in_force(now: datetime) -> bool:
    found = read()
    return bool(found.get("until")) and now < when(found["until"]) and any(found["places"].values())


# ------------------------------------------------------------------ writing ahead
def ahead(company, world: str, state: dict, start: datetime, until: datetime, answer, letters, keep) -> int:
    """One place, talk after talk. `state` is its own copy of agents, chat and company; keep(entry) is called for each talk."""
    def no_number(day):
        raise OSError("written ahead")
    now, n, missed = start, 0, 0
    while now < until and missed < 3:
        kept = state["company.json"]["places"][world]
        deed = kept.get("deed")
        if company.deeds.due(deed, now) and not kept.get("settled"):      # votes that were there when it was written count; the public number isn't needed without a tie
            try:
                kept = {**kept, "deed": None, "settled": company.deeds.settle(deed, letters(), deed["id"])}
            except (OSError, subprocess.TimeoutExpired):
                kept = {**kept, "deed": None, "settled": company.deeds.settle(deed, [], deed["id"])}
            state["company.json"]["places"][world] = kept
        try:
            new, kept = company.talk_in(world, now, lambda text: answer(text + NOTE), number=no_number, letters=letters)
        except (ValueError, RuntimeError, OSError, subprocess.TimeoutExpired) as e:
            print(f"{world} {stamp(now)}: no talk: {str(e)[:160]}", flush=True)
            missed += 1
            continue
        missed = 0
        if kept.get("deed"):
            kept["deed"]["ahead"] = True        # its next day is written already, so nobody is told that a vote decides it
        state["company.json"]["places"][world] = kept
        state["chat.json"]["messages"] = (state["chat.json"]["messages"] + new)[-100:]
        keep({"at": stamp(now), "lines": [{"id": m["author"]["id"], "name": m["author"]["name"], "says": m["content"]} for m in new], "kept": json.loads(json.dumps(kept))})
        n += 1
        now += EVERY
    return n


def build(until: datetime, company, state: dict, now: datetime, answer=None, letters=None) -> dict:
    """Every place at the same time, each on its own copy. The file grows talk by talk and is good from the first one on."""
    mine, lock = threading.local(), threading.Lock()
    real, company.load = company.load, lambda name, default: mine.state.get(name, default)
    out = {"made": stamp(now), "until": stamp(until), "places": {w: [] for w in company.PLACES}}

    def one(j):
        i, world = j
        mine.state = json.loads(json.dumps(state))

        def keep(entry):
            with lock:
                out["places"][world].append(entry)
                FILE.parent.mkdir(parents=True, exist_ok=True)
                half = FILE.with_suffix(".half")
                half.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
                half.replace(FILE)
                print(f"{world} {entry['at']}: {entry['lines'][0]['name']}: {entry['lines'][0]['says'][:90]}", flush=True)
        last = state["company.json"]["places"][world].get("lastTalk")
        start = max(now, when(last) + timedelta(minutes=60)) if last else now
        return ahead(company, world, mine.state, start + timedelta(minutes=40 * i), until, answer or company.ask, letters or company.deeds.issues, keep)
    try:
        with cf.ThreadPoolExecutor(4) as pool:
            print(sum(pool.map(one, enumerate(company.PLACES))), "talks in stock", flush=True)
    finally:
        company.load = real
    return out


# ------------------------------------------------------------------ playing
def due(now: datetime) -> list:
    """[(place, talk)] whose hour has come, and they leave the stock. When several have passed, only the latest is heard: what was missed is in what is true now."""
    found, out = read(), []
    for world, talks in found.get("places", {}).items():
        past = [t for t in talks if when(t["at"]) <= now]
        if past:
            out.append((world, past[-1]))
            found["places"][world] = talks[len(past):]
    if out:
        half = FILE.with_suffix(".half")
        half.write_text(json.dumps(found, ensure_ascii=False), encoding="utf-8")
        half.replace(FILE)
    return out


def play(company, world: str, talk: dict, now: datetime, number=None) -> tuple[list, dict]:
    """The talk as if it had been written this minute: (new messages, what is kept)."""
    messages = company.load("chat.json", {"messages": []})["messages"]
    live = company.load("company.json", {"places": {}})["places"].get(world, {})
    if world == "dungeon":
        live = company.begin_day(live, now, number or company.morning_number)
    new = company.spoken([(x["id"], x["name"], x["says"]) for x in talk["lines"]], messages, world, now)
    gone = {t["name"] for t in live.get("lost", [])}
    kept = {**talk["kept"], **{k: live[k] for k in ("morning", "oil") if k in live}, "lastTalk": new[-1]["timestamp"], "talk": new, "gap": round(EVERY.total_seconds() / 60)}
    kept["things"] = [t for t in kept.get("things", []) if t["name"] not in gone]
    kept["lost"] = live.get("lost", []) + [t for t in kept.get("lost", []) if t["name"] not in gone]
    return new, kept


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("--until", required=True)
    sub.add_parser("look")
    args = ap.parse_args()
    if args.cmd == "look":
        found = read()
        print("in force until %s: %s" % (found["until"], ", ".join("%s %d, next %s" % (w, len(t), t[0]["at"]) for w, t in found["places"].items() if t)) if in_force(datetime.now(timezone.utc)) else "no stock in force")
        return 0
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import company
    state = {}
    for name in ("agents.json", "chat.json", "company.json"):
        with urllib.request.urlopen(RAW + name, timeout=60) as answer:
            state[name] = json.load(answer)
    out = build(when(args.until), company, state, datetime.now(timezone.utc))
    return 0 if all(out["places"].values()) else 1


if __name__ == "__main__":
    sys.exit(main())
