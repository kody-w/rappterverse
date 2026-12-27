#!/usr/bin/env python3
"""What visitors settle: one real question in each place, open until the next morning.

The people of a place leave a question open that two of them can't agree on (scripts/company.py). Whoever is signed in to GitHub
answers it by opening an issue that the page has filled in: that is their own session, so there is no server and no token in the page
(rapp-static-api/1.0 section 9). While it is open they can change it (edit the issue) or take it back (close it). In the morning the
most votes win, the public number of that morning breaks a tie, and when nobody came they settle it among themselves. It stays on
record in state/company.json for anybody to read, with the names of those who chose it.

Only three things are ever read from an issue: which question, which of its answers, and whose issue it is. What a visitor writes
reaches nobody here.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
from datetime import datetime, timedelta, timezone

REPO = "kody-w/rappterverse"
BLOCK = re.compile(r"```json\s*(\{.*?\})\s*```", re.S)
LIST = """query($o:String!,$n:String!,$after:String){repository(owner:$o,name:$n){issues(first:100,after:$after,states:OPEN,
  orderBy:{field:CREATED_AT,direction:DESC}){pageInfo{hasNextPage endCursor} nodes{id number title body updatedAt author{login __typename}}}}}"""
KEEP = 12       # settled questions a place remembers


def graphql(query: str, **values) -> dict:
    args = ["gh", "api", "graphql", "-f", f"query={query}"]
    for k, v in values.items():
        if v is not None:
            args += ["-f", f"{k}={v}"]
    out = subprocess.run(args, capture_output=True, text=True, timeout=60)
    data = json.loads(out.stdout or "{}")
    if out.returncode or data.get("errors") or not data.get("data"):
        raise OSError(f"GitHub did not answer: {(out.stderr or str(data.get('errors')))[:160]}")
    return data["data"]


def issues() -> list:
    """Every open deed, the newest first."""
    owner, name = REPO.split("/")
    found, after = [], None
    for _ in range(10):
        page = graphql(LIST, o=owner, n=name, after=after)["repository"]["issues"]
        found += [i for i in page["nodes"] if i["title"].startswith("[deed]")]
        if not page["pageInfo"]["hasNextPage"]:
            break
        after = page["pageInfo"]["endCursor"]
    return found


def read(issue: dict) -> tuple:
    """(question, answer number, whose), or None. Nothing else in the issue is looked at."""
    who = issue.get("author") or {}
    block = BLOCK.search(issue.get("body") or "")
    if who.get("__typename") != "User" or not re.fullmatch(r"[A-Za-z0-9-]{1,39}", who.get("login") or "") or not block:
        return None
    try:
        data = json.loads(block[1])
    except ValueError:
        return None
    deed, choice = data.get("deed"), data.get("choice")
    if data.get("action") != "deed" or not isinstance(deed, str) or not re.fullmatch(r"[a-z]+-\d{4}-\d{2}-\d{2}", deed) or type(choice) is not int:
        return None
    return deed, choice, who["login"]


def votes(deed: dict, found: list) -> dict:
    """login -> answer number. One account, one vote: the issue they touched last counts."""
    out = {}
    for issue in sorted(found, key=lambda i: i["updatedAt"]):
        got = read(issue)
        if got and got[0] == deed["id"] and 1 <= got[1] <= len(deed["choices"]):
            out[got[2]] = got[1]
    return out


def next_morning(now: datetime) -> datetime:
    """A quarter to eleven UTC, when the public number comes out; at least six hours to answer."""
    at = now.replace(hour=10, minute=46, second=0, microsecond=0)
    while at < now + timedelta(hours=6):
        at += timedelta(days=1)
    return at


def usable(world: str, deed, names: set, now: datetime) -> dict | None:
    """The question a talk leaves for visitors, as it is kept, or None when it can't be used."""
    if not isinstance(deed, dict) or deed.get("to") not in names or not isinstance(deed.get("ask"), str) or not isinstance(deed.get("choices"), list):
        return None
    ask, choices = " ".join(deed["ask"].split()), [" ".join(str(c).split()) for c in deed["choices"]]
    if not 10 <= len(ask) <= 240 or not 2 <= len(choices) <= 3 or len({c.lower() for c in choices}) < len(choices) or not all(1 <= len(c) <= 70 for c in choices):
        return None
    if re.search(r"https?://|www\.|@\w|[<>`]", ask + " ".join(choices)):
        return None
    until = next_morning(now)
    return {"id": f"{world}-{until:%Y-%m-%d}", "to": deed["to"], "ask": ask, "choices": choices, "until": until.strftime("%Y-%m-%dT%H:%M:%SZ")}


def settle(deed: dict, found: list, seed: str) -> dict:
    """What it came to. The same votes and the same public number always give the same answer."""
    cast = votes(deed, found)
    count = [sum(v == n + 1 for v in cast.values()) for n in range(len(deed["choices"]))]
    best = [n for n, c in enumerate(count) if c == max(count)]
    out = {**deed, "votes": count, "by": [], "how": "themselves"}
    if cast:
        won = best[0] if len(best) == 1 else best[int(hashlib.sha256(f"{seed}/{deed['id']}".encode()).hexdigest(), 16) % len(best)]
        out.update(chosen=won + 1, how="visitors" if len(best) == 1 else "dice", by=sorted((who for who, v in cast.items() if v == won + 1), key=str.lower))
    return out


def due(deed: dict | None, now: datetime) -> bool:
    return bool(deed) and now >= datetime.fromisoformat(deed["until"].replace("Z", "+00:00"))


def answer_letters(places: dict, found: list, say=graphql) -> int:
    """Everybody whose question is settled is told what came of it, and their issue is closed. Only what the world has already
    published counts, so nobody is told something that never happened. Safe to run again."""
    done = {d["id"]: d for p in places.values() for d in p.get("deeds", []) if d.get("came")}
    told = 0
    for issue in found:
        got = read(issue)
        if not got or got[0] not in done or told >= 40:
            continue
        d = done[got[0]]
        mine = got[1] == d.get("chosen")
        how = {"visitors": "The visitors settled it", "dice": "It was a tie, and the public number of that morning settled it", "themselves": "They settled it among themselves"}[d["how"]]
        text = (f"{how}: **{d['choices'][d['chosen'] - 1]}**." if d.get("chosen") else f"{how}.") + f"\n\n{d['came']}\n\n" + (
            "Your name stays on it. " if mine else "") + "There is another question in every place each day: https://kody-w.github.io/rappterverse/"
        say("mutation($i:ID!,$b:String!){addComment(input:{subjectId:$i,body:$b}){clientMutationId}}", i=issue["id"], b=text)
        say("mutation($i:ID!){closeIssue(input:{issueId:$i,stateReason:COMPLETED}){clientMutationId}}", i=issue["id"])
        told += 1
    return told
