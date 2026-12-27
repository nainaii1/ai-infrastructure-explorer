#!/usr/bin/env python3
"""Validate the memos, keep the records honest, and write desk.js for the page.

    python3 desk/build.py

1. Validates every desk/memos/*.json and desk/memos/events/*.json. Exit 1 on
   any error.
2. Scorecard (desk/store/calls.json), derived from the LATEST memo only:
   a ticker marked "accumulate" with no open call opens one, priced from that
   memo's own snapshot; an open call no longer "accumulate" is closed at the
   latest snapshot. Calls are never edited by hand.
3. Analyst track record (desk/store/stances.json): every stance on the analyst
   board is logged once, with the price the day it was first seen, and kept
   until the analyst changes it. Marked against SMH.
4. Alert levels (desk/store/levels.json): the numeric zones from the latest
   memo, overridden by any event update since. The collector checks prices
   against these every run.
5. "What changed": latest memo against the one before, plus event updates.
6. Daily closes (desk/store/history.json) from the sheet's price_history tab,
   for the page's price charts. A failed fetch keeps the last good copy.
7. The brain (since 11 Nov 2026; money taken out 5 Dec 2026): the tide,
   freezes on a close below a break line, one signal row per name
   (desk/plan.py), the setup lab, order sheet and paper record
   (desk/setups.py), hedge chatter and roster health. Once-only Telegram lines
   go to desk/store/notices.json and the decision sheet to decision.txt.
8. The one-way feed desk/store/signals.json (since 5 Dec 2026): tide, levels,
   states, thesis lines and next events per name, for the separate portfolio
   dashboard to read. This project never reads the portfolio file; no amount,
   position or cost ever goes into the feed. Each name carries its SEC
   filings summary (desk/filings.py writes desk/store/filings.json; build only
   reads it), which also goes to the decision sheet and the Signals page.
9. The tape (since 5 Dec 2026): official factory numbers in desk/store/tape.json
   (Korea chip exports, the Taiwan panel's monthly revenue, DRAM/NAND contract
   price direction), written only by desk/tape.py. Build validates every entry
   (ISO date, numbers, a source URL; a bad entry is an ERROR) and passes the
   newest reading of each series to signals.json and the series to desk.js.
   Information only, not tested yet.
10. Writes docs/desk.js (window.DESK = {...}) so docs/index.html works from file://,
   and docs/desk-public.js, the whitelisted public slice (desk/public.py). The tape
   stays private (Mike's choice, 5 Dec 2026).
All steps are idempotent: running build twice changes nothing.
"""
import glob
import json
import re
import sys
from pathlib import Path

from common import (DESK, LATEST_PRICES, PRICES_DIR, ROOT, SIGNALS, SITE, SPLITS, STATE_FILE, STORE, load_json, now_iso,
                    calendar_weekdays, save_json, watchlist)

MEMOS = DESK / "memos"
EVENTS = MEMOS / "events"
ISSUES = MEMOS / "issues"        # the weekly issue, format 3 (since 5 Dec 2026); private like the memos
CALLS = STORE / "calls.json"
STANCE_LOG = STORE / "stances.json"
LEVELS = STORE / "levels.json"
ALERT_LOG = STORE / "alerts.json"
HISTORY = STORE / "history.json"
HISTORY_DAYS = 190            # about nine months of sessions per name
BENCH = "SMH"
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ACTIONS = {"accumulate", "watch", "trim", "avoid", "track", "holding"}   # "holding" is the pre-5 Dec 2026 word for "track"
STANCES = {"bull", "bear", "mixed"}
CONF = {"low", "medium", "high"}
VERDICTS = {"confirms", "mixed", "breaks"}
RULES_FROM = "2026-10-28"     # memos from here on need a named test on watch names and a positioning section
RULES2_FROM = "2026-11-14"    # memos from here on need sleeves, break lines, upside cases on shots, and voices
SCORE3_FROM = "2026-12-05"    # memos from here on open NEW scorecard calls on core (large-cap) rows only with "scorecard": true
TRACKED = ("track", "holding")
SCHEMA = 1                    # signals.json schemaVersion: bump only on a breaking change, and say so in AGENTS.md
# Money fields of the pre-5 Dec 2026 brain: scrubbed from any cached copy, and refused in signals.json.
NO_MONEY = {"capital", "pots", "room", "pos", "others", "bookFlags", "units", "avgCost", "sizeMYR", "shares", "lossAtStop",
            "deployable", "liquid", "netWorth", "reserve", "cashOnHand", "brokerCash"}
SLEEVES = {"fund", "shot", "core"}
DOING = {"long", "adding", "hedged", "trimming", "raising cash", "short", "mixed", "quiet"}
MILESTONE = {"pending", "hit", "missed"}
HUNT_CHECKS = ("constraint", "size", "inflection", "funding", "analyst", "missed")
FROZEN = STORE / "frozen.json"
NOTICES = STORE / "notices.json"
DECISION = STORE / "decision.txt"
# Share splits live in common.SPLITS (prices.py and ledger.py read them too). Reference prices
# recorded before a split are divided by the ratio when a return is worked out, so the scorecard
# and track record compare like with like. The stored records stay as they were.


# ---------------------------------------------------------------- validation

def _url(x):
    return str(x or "").startswith("http")


def validate_levels(lv, where):
    e = []
    if not isinstance(lv, dict):
        return ["{}: levels must be an object".format(where)]
    if not lv.get("currency"):
        e.append("{}: levels.currency missing".format(where))
    nums = {k: lv.get(k) for k in ("buyBelow", "addBelow", "stopAbove", "trimAbove")}
    for k, v in nums.items():
        if v is not None and not isinstance(v, (int, float)):
            e.append("{}: levels.{} must be a number".format(where, k))
    if not isinstance(nums["buyBelow"], (int, float)):
        e.append("{}: levels.buyBelow is required".format(where))
    elif isinstance(nums["addBelow"], (int, float)) and nums["addBelow"] > nums["buyBelow"]:
        e.append("{}: addBelow must be at or below buyBelow".format(where))
    elif isinstance(nums["stopAbove"], (int, float)) and nums["stopAbove"] < nums["buyBelow"]:
        e.append("{}: stopAbove must be at or above buyBelow".format(where))
    elif isinstance(nums["trimAbove"], (int, float)) and nums["trimAbove"] <= (nums["stopAbove"] or nums["buyBelow"]):
        e.append("{}: trimAbove must be above stopAbove".format(where))
    for k in ("breakBelow", "buyAbove", "exit1", "exit2", "buyBack"):
        if lv.get(k) is not None and not isinstance(lv[k], (int, float)):
            e.append("{}: levels.{} must be a number".format(where, k))
    low = nums["addBelow"] if isinstance(nums["addBelow"], (int, float)) else nums["buyBelow"]
    if isinstance(lv.get("breakBelow"), (int, float)) and isinstance(low, (int, float)) and lv["breakBelow"] >= low:
        e.append("{}: breakBelow must sit below the add line (or the buy line when there is no add line)".format(where))
    if isinstance(lv.get("exit1"), (int, float)) and isinstance(lv.get("exit2"), (int, float)) and lv["exit2"] >= lv["exit1"]:
        e.append("{}: exit2 must be below exit1".format(where))
    return e


def validate(m, name):
    e = []
    need = ("date", "window", "headline", "picture", "accumulate", "board", "market", "pushback", "flags")
    for k in need:
        if k not in m:
            e.append("{}: missing {}".format(name, k))
    if e:
        return e
    if not ISO.match(m["date"]):
        e.append("{}: date not ISO".format(name))
    if "verdict" in m and (not isinstance(m["verdict"], str) or not 0 < len(m["verdict"]) <= 120):
        e.append("{}: verdict must be a sentence or two, 120 characters at most".format(name))
    for k in ("now", "next"):
        if not m["picture"].get(k):
            e.append("{}: picture.{} empty".format(name, k))
    for a in m["accumulate"]:
        t = a.get("ticker", "?")
        if a.get("action") not in ACTIONS:
            e.append("{}: {} action {!r} not in {}".format(name, t, a.get("action"), sorted(ACTIONS)))
        if a.get("confidence") not in CONF:
            e.append("{}: {} confidence {!r}".format(name, t, a.get("confidence")))
        for k in ("name", "thesis", "whyCheap", "catalyst", "zone", "invalidation"):
            if not a.get(k):
                e.append("{}: {} missing {}".format(name, t, k))
        v = a.get("valuation") or {}
        if not v.get("text") or not _url(v.get("source")):
            e.append("{}: {} valuation needs text and a source URL".format(name, t))
        if not a.get("sources"):
            e.append("{}: {} has no sources".format(name, t))
        if a.get("action") == "accumulate" and "levels" not in a:
            e.append("{}: {} is 'accumulate' but has no numeric levels for alerts".format(name, t))
        if "levels" in a:
            e += validate_levels(a["levels"], "{}: {}".format(name, t))
        if "test" in a or (a.get("action") == "watch" and m["date"] >= RULES_FROM):
            ts = a.get("test") or {}
            if not (ts.get("metric") and ts.get("threshold") and _url(ts.get("source"))):
                e.append("{}: {} needs a test with metric, threshold and a source URL".format(name, t))
    new = m["date"] >= RULES2_FROM
    for a in m["accumulate"]:
        t, act = a.get("ticker", "?"), a.get("action")
        if (new or "sleeve" in a) and a.get("sleeve") not in SLEEVES:
            e.append("{}: {} needs sleeve: one of {}".format(name, t, sorted(SLEEVES)))
        if new and act in ("accumulate",) + TRACKED and not isinstance((a.get("levels") or {}).get("breakBelow"), (int, float)):
            e.append("{}: {} needs levels.breakBelow (the close that freezes buying)".format(name, t))
        if a.get("sleeve") == "shot" and act in ("accumulate",) + TRACKED and (new or "upside" in a or "milestones" in a):
            up = a.get("upside") or {}
            if not (up.get("case") and isinstance(up.get("multiple"), (int, float)) and up.get("math")
                    and up.get("sources") and all(_url(u) for u in up["sources"])):
                e.append("{}: {} is a shot and needs upside: case, multiple (a number), math and source URLs".format(name, t))
            ms = a.get("milestones") or []
            if not ms or any(not x.get("what") or x.get("status", "pending") not in MILESTONE
                             or (x.get("by") and not ISO.match(x["by"])) for x in ms):
                e.append("{}: {} is a shot and needs milestones: what, by (ISO date or none), status pending|hit|missed".format(name, t))
        if "scorecard" in a and not isinstance(a["scorecard"], bool):
            e.append("{}: {} scorecard must be true or false".format(name, t))
        if "reargued" in a and not ((a["reargued"] or {}).get("text") and _url((a["reargued"] or {}).get("source"))):
            e.append("{}: {} reargued needs text (the new fact) and a source URL".format(name, t))
    if new and not m.get("voices"):
        e.append("{}: voices missing (what each seat is doing now)".format(name))
    for v in m.get("voices", []):
        if not v.get("handle") or v.get("doing") not in DOING or not v.get("note") or not _url(v.get("url")):
            e.append("{}: voices @{} needs doing (one of {}), a note and the post URL".format(name, v.get("handle"), sorted(DOING)))
    for h in m.get("hunt", []):
        ck = h.get("checks") or {}
        if not (h.get("ticker") and h.get("name") and h.get("why") and h.get("trigger") and h.get("sources")
                and all(_url(u) for u in h["sources"]) and all(ck.get(k) for k in HUNT_CHECKS)):
            e.append("{}: hunt {} needs name, why, trigger, source URLs and all six checks {}".format(name, h.get("ticker"), HUNT_CHECKS))
    pos = m["market"].get("positioning")
    if pos is None and m["date"] >= RULES_FROM:
        e.append("{}: market.positioning missing".format(name))
    for p in pos or []:
        if not p.get("text") or not _url(p.get("source")):
            e.append("{}: every positioning item needs text and a source".format(name))
    for b in m["board"]:
        for v in b.get("views", []):
            if v.get("stance") not in STANCES:
                e.append("{}: board {} @{} stance {!r}".format(name, b.get("ticker"), v.get("handle"), v.get("stance")))
            if not _url(v.get("url")):
                e.append("{}: board {} @{} needs the post URL".format(name, b.get("ticker"), v.get("handle")))
    for mv in m["market"].get("movers", []):
        if mv.get("why") and not _url(mv.get("source")):
            e.append("{}: mover {} explains why without a source".format(name, mv.get("ticker")))
    for c in m["market"].get("calendar", []):
        if not ISO.match(c.get("date", "")) or not _url(c.get("source")):
            e.append("{}: calendar item {!r} needs an ISO date and a source".format(name, c.get("event")))
    return e


def validate_event(ev, name):
    e = []
    for k in ("date", "ticker", "event", "verdict", "headline", "summary", "sources"):
        if not ev.get(k):
            e.append("{}: missing {}".format(name, k))
    if ev.get("date") and not ISO.match(ev["date"]):
        e.append("{}: date not ISO".format(name))
    if ev.get("verdict") and ev["verdict"] not in VERDICTS:
        e.append("{}: verdict {!r} not in {}".format(name, ev["verdict"], sorted(VERDICTS)))
    for n in ev.get("numbers", []):
        if not n.get("text") or not _url(n.get("source")):
            e.append("{}: every number needs text and a source".format(name))
    if not all(_url(u) for u in ev.get("sources", [])):
        e.append("{}: sources must be URLs".format(name))
    if "levels" in ev:
        e += validate_levels(ev["levels"], name)
    e += _check_resolved(ev.get("resolved"), name)
    return e


# ---------------------------------------------------------------- the weekly issue (format 3, since 5 Dec 2026)

ISSUE_KINDS = {"weekly", "monthly", "brief", "update"}   # brief: Mon/Wed pre-open copy; update: a copy with one change (the daily check)
FUND_MAX_NAME, FUND_MAX_SHORT, FUND_MAX_SHORT_BOOK, FUND_MAX_GROSS = 15, 20, 40, 130   # single-name, short-horizon, short-book, and gross caps (%)
VERDICT = {"buy", "hold", "short", "avoid", "exit"}
HORIZON = {"long", "short"}
CROWD = {"quiet", "building", "crowded"}
TEMP = {"heating", "steady", "cooling", "unknown"}
ACTION_OF = {"buy": "accumulate", "hold": "accumulate", "short": "avoid", "avoid": "avoid", "exit": "trim"}   # the old words, for plan.py and the feed


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _check_forecasts(fs, made, where):
    e = []
    for f in fs or []:
        q = (f.get("q") or "?")[:50]
        if not f.get("q") or not _num(f.get("p")) or not 0 < f["p"] < 1:
            e.append("{}: forecast {!r} needs q and a probability p strictly between 0 and 1".format(where, q))
        if f.get("base") is not None and not (_num(f["base"]) and 0 <= f["base"] <= 1):
            e.append("{}: forecast {!r} base rate must be between 0 and 1".format(where, q))
        if not ISO.match(str(f.get("by") or "")) or (made and f["by"] <= made):
            e.append("{}: forecast {!r} needs `by`, an ISO date after the issue".format(where, q))
        if not _url(f.get("source")):
            e.append("{}: forecast {!r} needs the source that will settle it".format(where, q))
    return e


def _check_resolved(rs, where):
    e = []
    for r in rs or []:
        if not (r.get("id") or r.get("q")) or not isinstance(r.get("outcome"), bool) or not _url(r.get("source")):
            e.append("{}: every resolved forecast needs id (or q), outcome true/false and a source URL".format(where))
    return e


def issue_levels(r):
    """Alert lines for an idea: one valuation ceiling, an optional exit price,
    and the operator's capped exits when the name is on the watchlist."""
    if not _num(r.get("buyUpTo")):
        return None
    lv = {"currency": r.get("currency"), "buyBelow": r["buyUpTo"]}
    if r.get("exitBelow") is not None:
        lv["breakBelow"] = r["exitBelow"]
    for k, v in (r.get("capped") or {}).items():
        if k in ("exit1", "exit2", "buyBack") and v is not None:
            lv[k] = v
    return lv


def _check_fund(x, name):
    """The model fund (Long/Short + cash): target weights in % of a paper fund."""
    f = x.get("fund")
    if f is None:
        return []
    e, w = [], "{}: fund".format(name)
    ideas = {r.get("ticker"): r for r in x.get("ideas") or []}
    if not f.get("direction"):
        e.append(w + " needs direction: one line on what to do now")
    if not _num(f.get("cash")) or not 0 <= f["cash"] <= 100:
        e.append(w + " cash must be a % from 0 to 100")
    cash_val = f.get("cash") if _num(f.get("cash")) else 0
    long_side, short_hz, short_side, seen = 0, 0, 0, set()
    for r in f.get("weights") or []:
        t, wt = r.get("ticker"), r.get("weight")
        side = (r.get("side") or "long").lower()
        if side not in ("long", "short"):
            e.append("{} {} side {!r} must be long or short".format(w, t, side))
            continue
        if t in seen:
            e.append("{} {} appears twice".format(w, t))
        seen.add(t)
        if not _num(wt) or wt <= 0:
            e.append("{} {} weight must be a % above 0".format(w, t))
            continue
        if side == "short":
            short_side += wt
        else:
            long_side += wt
        if not r.get("why"):
            e.append("{} {} needs why".format(w, t))
        if t == "SMH":
            continue
        idea = ideas.get(t)
        if side == "long":
            if not idea or idea.get("verdict") not in ("buy", "hold"):
                e.append("{} {} (long) must be SMH or an idea marked buy or hold in this issue".format(w, t))
            elif wt > FUND_MAX_NAME:
                e.append("{} {} is {}%; one name is capped at {}%".format(w, t, wt, FUND_MAX_NAME))
        else:
            if not idea or idea.get("verdict") not in ("short", "avoid", "exit"):
                e.append("{} {} (short) must be SMH or an idea marked short, avoid or exit in this issue".format(w, t))
            elif wt > FUND_MAX_NAME:
                e.append("{} {} short is {}%; one name is capped at {}%".format(w, t, wt, FUND_MAX_NAME))
        if idea and idea.get("horizon") == "short":
            short_hz += wt
    if short_hz > FUND_MAX_SHORT:
        e.append("{} short-term ideas add to {}%; the cap is {}%".format(w, short_hz, FUND_MAX_SHORT))
    if short_side > FUND_MAX_SHORT_BOOK:
        e.append("{} short book adds to {}%; the cap is {}%".format(w, short_side, FUND_MAX_SHORT_BOOK))
    gross = long_side + short_side
    if gross > FUND_MAX_GROSS:
        e.append("{} gross exposure is {}%; the cap is {}%".format(w, round(gross, 1), FUND_MAX_GROSS))
    # Valid accounting: either cash-backed (longs + shorts + cash = 100%) or pair-trade (longs + cash = 100%, shorts unfunded up to gross cap)
    cash_backed = abs((long_side + short_side + cash_val) - 100) <= 0.5
    pair_mode = short_side > 0 and abs((long_side + cash_val) - 100) <= 0.5
    if not (cash_backed or pair_mode):
        e.append("{} weights plus cash must add to 100% (or longs + cash = 100% in L/S pair mode; got {}% L, {}% S, {}% cash)".format(
            w, round(long_side, 1), round(short_side, 1), round(cash_val, 1)))
    for m in f.get("moves") or []:
        if not (m.get("ticker") and _num(m.get("from")) and _num(m.get("to")) and m.get("why")):
            e.append("{} move {!r} needs ticker, from, to (%) and why".format(w, m.get("ticker")))
    return e


def validate_issue(x, name):
    e = []
    if x.get("version") != 3:
        return ["{}: version must be 3".format(name)]
    d, kind = x.get("date", ""), x.get("kind")
    if not ISO.match(d) or not name.startswith(d):
        e.append("{}: date must be ISO and the file named after it".format(name))
    if kind not in ISSUE_KINDS:
        e.append("{}: kind {!r} not in {}".format(name, kind, sorted(ISSUE_KINDS)))
    if kind != "update":
        if not x.get("headline"):
            e.append("{}: headline missing (one sentence on the week)".format(name))
        for c in x.get("chain") or []:
            if not c.get("layer") or c.get("temp") not in TEMP or not c.get("line"):
                e.append("{}: chain row {!r} needs layer, temp ({}) and a line".format(name, c.get("layer"), sorted(TEMP)))
            elif c["temp"] != "unknown" and not _url(c.get("source")):
                e.append("{}: chain {} needs the source of its number".format(name, c["layer"]))
        if not isinstance(x.get("chain"), list) or not isinstance(x.get("opportunities"), list):
            e.append("{}: chain and opportunities must be lists (empty is fine: never force one)".format(name))
        if len(x.get("opportunities") or []) > 3:
            e.append("{}: at most 3 opportunities".format(name))
        for o in x.get("opportunities") or []:
            if not (o.get("name") and o.get("what") and ISO.match(str(o.get("by") or "")) and o.get("sources")
                    and all(_url(u) for u in o["sources"])):
                e.append("{}: opportunity {!r} needs name, what (would make it a buy), by (ISO) and source URLs".format(name, o.get("name")))
    if not isinstance(x.get("changed"), list) or not x["changed"]:
        e.append("{}: changed must list what changed (one line each)".format(name))
    if not isinstance(x.get("ideas"), list):
        return e + ["{}: ideas must be a list".format(name)]
    seen = set()
    for r in x["ideas"]:
        t = r.get("ticker", "?")
        w = "{}: {}".format(name, t)
        if t in seen:
            e.append(w + " appears twice")
        seen.add(t)
        for k in ("name", "currency", "assumes", "think", "whyNow", "exitIf"):
            if not r.get(k):
                e.append("{} missing {}".format(w, k))
        if r.get("verdict") not in VERDICT:
            e.append("{} verdict {!r} not in {}".format(w, r.get("verdict"), sorted(VERDICT)))
        if r.get("horizon") not in HORIZON:
            e.append("{} horizon {!r} not in {}".format(w, r.get("horizon"), sorted(HORIZON)))
        if r.get("confidence") not in CONF:
            e.append("{} confidence {!r} not in {}".format(w, r.get("confidence"), sorted(CONF)))
        if r.get("crowd") not in CROWD:
            e.append("{} crowd {!r} not in {}".format(w, r.get("crowd"), sorted(CROWD)))
        if r.get("horizon") == "short":
            u = str(r.get("until") or "")
            if not ISO.match(u) or u <= d or (ISO.match(d) and (__import__("datetime").date.fromisoformat(u)
                                                               - __import__("datetime").date.fromisoformat(d)).days > 183):
                e.append("{} is short-term and needs `until`, an ISO date within six months".format(w))
        nc = r.get("nextCheck") or {}
        if not (ISO.match(str(nc.get("date") or "")) and nc.get("what")):
            e.append("{} needs nextCheck: date (ISO) and what".format(w))
        if r.get("verdict") == "buy" and not _num(r.get("buyUpTo")):
            e.append("{} is a buy and needs buyUpTo, the valuation ceiling".format(w))
        if r.get("verdict") == "short" and not (_num(r.get("shortAbove")) or _num(r.get("buyUpTo"))):
            e.append("{} is a short and needs shortAbove (or buyUpTo)".format(w))
        if _num(r.get("buyUpTo")) and not r.get("buyUpToLogic"):
            e.append("{} buyUpTo needs buyUpToLogic".format(w))
        if _num(r.get("shortAbove")) and not (r.get("shortAboveLogic") or r.get("buyUpToLogic")):
            e.append("{} shortAbove needs shortAboveLogic (or buyUpToLogic)".format(w))
        if r.get("exitBelow") is not None and not (_num(r.get("exitBelow")) and _num(r.get("buyUpTo")) and r["exitBelow"] < r["buyUpTo"]):
            e.append("{} exitBelow must be a number below buyUpTo".format(w))
        if r.get("exitAbove") is not None and not _num(r.get("exitAbove")):
            e.append("{} exitAbove must be a number".format(w))
        if r.get("capped") and not _num(r.get("buyUpTo")):
            e.append("{} capped exits need a buyUpTo".format(w))
        lv = issue_levels(r)
        if lv:
            e += validate_levels(lv, w)
        if not r.get("sources") or not all(_url(u) for u in r["sources"]):
            e.append("{} needs source URLs".format(w))
        e += _check_forecasts(r.get("forecasts"), d, w)
    for a in x.get("track") or []:
        t = a.get("ticker", "?")
        if t in seen:
            e.append("{}: {} is both an idea and a track row; put its capped exits on the idea".format(name, t))
        seen.add(t)
        if a.get("action") != "track" or not a.get("name"):
            e.append("{}: track row {} needs name and action 'track'".format(name, t))
        if "levels" in a:
            e += validate_levels(a["levels"], "{}: {}".format(name, t))
    e += _check_forecasts(x.get("forecasts"), d, name)
    e += _check_resolved(x.get("resolved"), name)
    for c in x.get("calendar") or []:
        if not ISO.match(c.get("date", "")) or not c.get("event") or not _url(c.get("source")):
            e.append("{}: calendar item {!r} needs an ISO date, the event and a source".format(name, c.get("event")))
    e += _check_fund(x, name)
    bad = money_keys(x)
    if bad:
        e.append("{}: money fields are not allowed on the desk: {}".format(name, ", ".join(bad[:5])))
    return e


def issue_as_memo(iss):
    """The latest issue in the old memo shape, so levels, alerts, plan.py and the
    signals feed keep working unchanged. Never saved; never validated as a memo."""
    rows = []
    for r in iss["ideas"]:
        nc = r["nextCheck"]
        row = {"ticker": r["ticker"], "name": r["name"], "action": ACTION_OF[r["verdict"]], "verdict": r["verdict"],
               "horizon": r["horizon"], "sleeve": r.get("sleeve") or ("shot" if r["horizon"] == "short" else "core"),
               "confidence": r["confidence"], "thesis": r["think"], "whyCheap": r["assumes"], "catalyst": r["whyNow"],
               "invalidation": r["exitIf"], "zone": r.get("buyUpToLogic") or "", "crowd": r["crowd"], "sources": r["sources"],
               "test": {"metric": nc["what"], "threshold": nc.get("threshold"), "sourceName": nc.get("sourceName"),
                        "source": nc.get("source"), "by": nc["date"]}}
        lv = issue_levels(r)
        if lv:
            row["levels"] = lv
        rows.append(row)
    rows += [dict(a) for a in iss.get("track") or []]
    return {"date": iss["date"], "headline": iss.get("headline") or "", "accumulate": rows, "board": [], "voices": [], "hunt": [],
            "market": {"calendar": iss.get("calendar") or []}, "picture": {}, "pushback": [], "flags": [], "issue": True}


# ---------------------------------------------------------------- prices

def snap(day):
    """Price snapshot for a date, or the latest one on or before it."""
    files = sorted(p for p in glob.glob(str(PRICES_DIR / "*.json")) if Path(p).stem <= day)
    return load_json(files[-1], {}) if files else {}


def newest():
    """The freshest prices: the collector's latest file, else the newest memo snapshot."""
    return load_json(LATEST_PRICES, None) or snap("9999-12-31")


def px(s, t):
    return ((s.get("prices") or {}).get(t) or {}).get("price")


def cur(s, t):
    return ((s.get("prices") or {}).get(t) or {}).get("currency")


def pct(a, b):
    return round((a / b - 1) * 100, 1) if a and b else None


def split_adj(t, price, start, end):
    """A price recorded on `start`, restated in shares as they stood on `end`."""
    f = 1.0
    for day, ratio in SPLITS.get(t, []):
        if start < day <= end:
            f *= ratio
    return price / f if price and f != 1.0 else price


# ---------------------------------------------------------------- scorecard

def opens_call(a, memo_date):
    """Does this row open a NEW scorecard call? Accumulate rows do, except that
    from SCORE3_FROM a core (large-cap) row needs an explicit "scorecard": true.
    Open calls already on the record are never touched by this rule."""
    if a.get("action") != "accumulate":
        return False
    return not (memo_date >= SCORE3_FROM and a.get("sleeve") == "core" and a.get("scorecard") is not True)


def update_calls(latest, calls):
    changes = []
    s_memo, s_now = snap(latest["date"]), newest()
    want = {a["ticker"] for a in latest["accumulate"] if a["action"] == "accumulate"}
    open_by = {c["ticker"]: c for c in calls if not c.get("closed")}
    for a in latest["accumulate"]:
        t = a["ticker"]
        if opens_call(a, latest["date"]) and t not in open_by:
            c = {"ticker": t, "name": a["name"], "opened": latest["date"],
                 "refPrice": px(s_memo, t), "currency": cur(s_memo, t),
                 "benchRef": px(s_memo, BENCH), "zone": a["zone"],
                 "invalidation": a["invalidation"], "closed": None}
            calls.append(c)
            changes.append("opened {} at {}".format(t, c["refPrice"]))
    for t, c in open_by.items():
        if t not in want:
            c["closed"] = {"date": latest["date"], "price": px(s_now, t), "benchPrice": px(s_now, BENCH)}
            changes.append("closed {}".format(t))
    return changes


def mark(calls, s):
    out = []
    for c in calls:
        end = c["closed"]["price"] if c.get("closed") else px(s, c["ticker"])
        bend = c["closed"]["benchPrice"] if c.get("closed") else px(s, BENCH)
        ref = split_adj(c["ticker"], c.get("refPrice"), c["opened"], c["closed"]["date"] if c.get("closed") else "9999-12-31")
        r = dict(c, lastPrice=end, ret=pct(end, ref), benchRet=pct(bend, c.get("benchRef")))
        if ref != c.get("refPrice"):
            r["refAdj"] = round(ref, 4)            # split-adjusted reference, for the page's charts
        out.append(r)
    return out


# ---------------------------------------------------------------- analyst track record

def update_stances(memos, log):
    """One record per (analyst, ticker, stance) run. Opened the first memo a
    stance appears, priced from that memo's snapshot; closed when a later memo
    shows a different stance. A memo that doesn't mention the pair leaves the
    record open (no news is not a change of mind)."""
    by_key = {}
    for r in log:
        if not r.get("ended"):
            by_key[(r["handle"], r["ticker"])] = r
    for m in sorted(memos, key=lambda x: x["date"]):
        s = snap(m["date"])
        for b in m["board"]:
            for v in b["views"]:
                key = (v["handle"], b["ticker"])
                r = by_key.get(key)
                if r and r["stance"] == v["stance"]:
                    r["lastSeen"] = max(r["lastSeen"], m["date"])
                    continue
                if r:
                    if r["since"] >= m["date"]:
                        continue            # already recorded from this or a later memo
                    r["ended"] = {"date": m["date"], "price": px(s, b["ticker"]), "benchPrice": px(s, BENCH)}
                if any(x for x in log if (x["handle"], x["ticker"]) == key and x["since"] == m["date"]):
                    continue
                r = {"handle": v["handle"], "ticker": b["ticker"], "stance": v["stance"],
                     "since": m["date"], "lastSeen": m["date"], "note": v.get("note"), "url": v["url"],
                     "price": px(s, b["ticker"]), "currency": cur(s, b["ticker"]),
                     "benchPrice": px(s, BENCH), "ended": None}
                log.append(r)
                by_key[key] = r
    return log


def score_analysts(log, roster, s_now):
    """Excess return vs SMH, signed by stance: a bull call earns the stock's
    move minus SMH's, a bear call earns SMH's minus the stock's. Mixed calls
    are listed but not scored. Unpriced tickers are listed, not scored."""
    out = []
    for a in roster:
        h = a["handle"]
        rows, scored = [], []
        for r in [x for x in log if x["handle"] == h]:
            if r.get("excluded"):                  # its price row failed a data check: listed, never scored
                rows.append(dict(r, ret=None, benchRet=None, edge=None))
                continue
            end = r["ended"]["price"] if r.get("ended") else px(s_now, r["ticker"])
            bend = r["ended"]["benchPrice"] if r.get("ended") else px(s_now, BENCH)
            start = split_adj(r["ticker"], r.get("price"), r["since"], r["ended"]["date"] if r.get("ended") else "9999-12-31")
            ret, bret = pct(end, start), pct(bend, r.get("benchPrice"))
            edge = None
            if ret is not None and bret is not None and r["stance"] != "mixed":
                edge = round(ret - bret if r["stance"] == "bull" else bret - ret, 1)
                scored.append(edge)
            row = dict(r, ret=ret, benchRet=bret, edge=edge)
            adj = split_adj(r["ticker"], r.get("price"), r["since"], "9999-12-31")
            if adj != r.get("price"):
                row["priceAdj"] = round(adj, 4)    # in today's shares, for the page's charts
            rows.append(row)
        rows.sort(key=lambda x: x["since"], reverse=True)
        out.append({"handle": h, "name": a.get("name"), "calls": len(rows), "scored": len(scored),
                    "avgEdge": round(sum(scored) / len(scored), 1) if scored else None,
                    "hitRate": round(100 * sum(1 for x in scored if x > 0) / len(scored)) if scored else None,
                    "rows": rows})
    out.sort(key=lambda x: (x["avgEdge"] is None, -(x["avgEdge"] or 0)))
    return out


# ---------------------------------------------------------------- levels + what changed

def current_levels(latest, events, plans=None):
    """Levels from the latest memo, then event updates since, then the operator's
    own standing plans in book.json (for names the memo does not carry)."""
    lv = {}
    for a in latest["accumulate"]:
        if a.get("levels"):
            lv[a["ticker"]] = dict(a["levels"], ticker=a["ticker"], name=a["name"], action=a["action"],
                                   source=("issue " if latest.get("issue") else "memo ") + latest["date"], reargued=bool(a.get("reargued")))
    for ev in sorted(events, key=lambda x: x["date"]):
        if ev["date"] >= latest["date"] and ev.get("levels"):
            base = lv.get(ev["ticker"], {"ticker": ev["ticker"], "name": ev["ticker"], "action": "watch"})
            lv[ev["ticker"]] = dict(base, **ev["levels"], source="event " + ev["date"])
    for t, pl in (plans or {}).items():
        if t not in lv and isinstance(pl.get("buyBelow"), (int, float)):
            lv[t] = dict({k: v for k, v in pl.items() if k != "source"}, ticker=t, action="plan", source="your plan", planSource=pl.get("source"))
    return {"memo": latest["date"], "built": now_iso(), "levels": lv}


def frozen_errors(memos, frozen):
    """A frozen name's lines may not move down unless the memo re-argues the case."""
    if len(memos) < 2:
        return []
    new, old = memos[0], {a["ticker"]: a for a in memos[1]["accumulate"]}
    e = []
    for a in new["accumulate"]:
        fz, o = frozen.get(a["ticker"]), old.get(a["ticker"])
        if fz and o and new["date"] > fz["since"] and a.get("levels") and o.get("levels") \
                and a["levels"]["buyBelow"] < o["levels"]["buyBelow"] and not a.get("reargued"):
            e.append("{}.json: {} closed below its break line on {} and is frozen; its buy line cannot move down ({} -> {}) without "
                     "`reargued` (a new sourced fact, not a lower price)".format(new["date"], a["ticker"], fz["since"],
                                                                                o["levels"]["buyBelow"], a["levels"]["buyBelow"]))
    return e


def what_changed(memos, calls, events):
    latest = memos[0]
    prev = memos[1] if len(memos) > 1 else None
    items = []
    opened = [c for c in calls if c["opened"] == latest["date"]]
    closed = [c for c in calls if c.get("closed") and c["closed"]["date"] == latest["date"]]
    for c in opened:
        items.append({"kind": "open", "text": "Opened call: {} at {} {}".format(
            c["ticker"], "{:,.2f}".format(c["refPrice"]).rstrip("0").rstrip("."), c.get("currency") or "") if c.get("refPrice") else
            "Opened call: {} (no price in the sheet)".format(c["ticker"])})
    for c in closed:
        items.append({"kind": "close", "text": "Closed call: {}".format(c["ticker"])})
    if prev:
        pa = {a["ticker"]: a for a in prev["accumulate"]}
        la = {a["ticker"]: a for a in latest["accumulate"]}
        for t, a in la.items():
            if t not in pa:
                items.append({"kind": "new", "text": "New on the list: {} ({})".format(a["name"], a["action"])})
            elif pa[t]["action"] != a["action"]:
                items.append({"kind": "move", "text": "{}: {} → {}".format(a["name"], pa[t]["action"], a["action"])})
            elif (pa[t].get("levels") or {}) != (a.get("levels") or {}):
                items.append({"kind": "move", "text": "{}: zone levels changed".format(a["name"])})
        for t, a in pa.items():
            if t not in la:
                items.append({"kind": "drop", "text": "Dropped from the list: {}".format(a["name"])})
        pv = {(v["handle"], b["ticker"]): v["stance"] for b in prev["board"] for v in b["views"]}
        for b in latest["board"]:
            for v in b["views"]:
                old = pv.get((v["handle"], b["ticker"]))
                if old and old != v["stance"]:
                    items.append({"kind": "flip", "text": "@{} flipped on {}: {} → {}".format(
                        v["handle"], b["ticker"], old, v["stance"])})
    else:
        items.append({"kind": "new", "text": "First memo: the list, the board and the scorecard start here."})
    since = prev["date"] if prev else latest["date"]          # events between the last memo and now
    for ev in sorted(events, key=lambda x: x["date"]):
        if ev["date"] >= since:
            items.append({"kind": "event", "text": "{} {}: {} ({})".format(ev["date"], ev["ticker"], ev["headline"], ev["verdict"])})
    return items


# ---------------------------------------------------------------- price history

def load_bars():
    """Daily bars from the sheet's price_history tab, supplemented by free yfinance
    bars (desk/store/yf_bars.json) for any global/TPEx ticker the sheet omits or
    returns #N/A on (preserving historical sheet closes for existing ledger ideas)."""
    data = {}
    try:
        import support
        data = support.load()
    except Exception as ex:
        print("WARNING: price history not read ({}); charts, tide, freezes and the setup lab keep their last copy".format(ex))
    yf_store = load_json(STORE / "yf_bars.json", {})
    for t, rows in (yf_store.get("bars") or {}).items():
        if t in data and len(data[t]) >= 20:
            continue
        parsed = []
        for r in rows:
            try:
                parsed.append((__import__("datetime").date.fromisoformat(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4])))
            except Exception:
                continue
        if parsed:
            data[t] = parsed
    return data


def tested_levels(data):
    """Back-tested support lines (desk/ta.py); the cached copy if the sheet can't be read."""
    if not data:
        return load_json(STORE / "ta.json", {})
    import ta
    res = ta.analyse(data)
    save_json(STORE / "ta.json", res)
    return res


def price_history(data):
    """{ticker: [[date, close], ...]} for every block in the price_history tab."""
    if not data:
        return load_json(HISTORY, {})
    hist = {t: [[b[0].isoformat(), b[3]] for b in bars[-HISTORY_DAYS:]] for t, bars in data.items() if bars}
    save_json(HISTORY, hist)
    return hist


def scrub(obj):
    """Drop any money field from a cached brain (one written before 5 Dec 2026)."""
    if isinstance(obj, dict):
        return {k: scrub(v) for k, v in obj.items() if k not in NO_MONEY and not (k == "risk" and "sizeMYR" in obj)}
    if isinstance(obj, list):
        return [scrub(v) for v in obj]
    return obj


def money_keys(obj, path=""):
    """Paths of any money field left in a structure (must be none)."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in NO_MONEY:
                out.append(path + "." + k)
            out += money_keys(v, path + "." + k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out += money_keys(v, "{}[{}]".format(path, i))
    return out


def brain(memos, events, levels, calls, track, roster, s_now, data, book, watch, filed=None):
    """Everything the Signals tab shows above the memo: the tide, freezes, one
    row per name, the setup lab, notices and the voices. No money."""
    import plan
    import setups
    import support
    latest = memos[0]
    sleeves = plan.sleeve_map(book, latest)
    prices = s_now.get("prices") or {}
    for t, lv in levels.items():
        sw = support.swing(data[t]) if data.get(t) else None
        if sw:
            lv["swing"] = round(sw, 4)
    prev = load_json(FROZEN, {})
    cached = scrub(load_json(STORE / "brain.json", {}))
    if not data:                                   # no bars: keep the last picture rather than guess
        return cached, prev
    frozen = plan.freeze_state(levels, data, prev)
    save_json(FROZEN, frozen)
    tide = plan.tide(data, list(levels))
    names = {t: lv.get("name", t).split(" (")[0] for t, lv in levels.items()}
    names.update({c["ticker"]: c["name"] for c in calls})
    calendar = (latest.get("market") or {}).get("calendar", [])
    st = setups.build(data, prices, names, calendar, tide["state"] if tide["state"] != "unknown" else "turning", frozen)
    rows = plan.rows(levels, prices, data, frozen, plan.close_triggers(levels, data), latest, sleeves, watch)
    notes = plan.notices(rows, prev, frozen, st["orders"])
    save_json(NOTICES, notes)
    DECISION.write_text(plan.decision_text(rows, tide, st["orders"], filed), encoding="utf-8")
    mine = set(watch) | set(sleeves) | set(book.get("plans") or {})
    out = {"tide": tide, "plan": rows, "frozen": frozen, "setups": st, "notices": notes,
           "chatter": plan.chatter(roster), "rosterHealth": plan.roster_health(roster, track, mine),
           "voices": latest.get("voices") or [], "hunt": latest.get("hunt") or []}
    save_json(STORE / "brain.json", out)
    return out, prev


# ---------------------------------------------------------------- the one-way feed for the portfolio dashboard

def crowding(tickers, sec_names=None):
    """Each name's crowd read for signals.json, from desk/store/scan.json (desk/scan.py counts; build only reads).
    A name is looked up under its own symbol and under the US symbol the SEC radar matched by company name
    (a renamed listing, an ADR), and the busier read is kept. A name the scan can count but nobody mentioned
    reads quiet with zeros; a name it cannot count (no cashtag form, no written-out name in scan.ALIASES) gets
    None. namesCounted says whether written-out names counted too, or cashtags only (watchlist names stay out of
    scan.ALIASES, a tracked file). Information only, not tested (Rule 9)."""
    import scan
    cr = (load_json(STORE / "scan.json", None) or {}).get("crowd") or {}
    if not cr.get("asOf"):
        return {}
    rows = {r["ticker"]: r for r in cr.get("rows") or []}
    out = {}
    for t in tickers:
        sec = ((sec_names or {}).get(t) or {}).get("secTicker")
        syms = [t] + ([sec] if sec and sec != t else [])
        seen = [s for s in syms if s in rows]
        countable = [s for s in syms if s in scan.ALIASES or (scan.CASHTAG.fullmatch("$" + s) and s not in scan.NOT_TICKERS)]
        if seen:
            sym = max(seen, key=lambda s: (rows[s]["accounts14"], rows[s]["mentions14"]))
            r = rows[sym]
        elif countable:
            sym, r = countable[0], {"read": "quiet", "accounts14": 0, "mentions14": 0, "before14": 0.0, "new": False}
        else:
            continue
        out[t] = {"read": r["read"], "accounts14": r["accounts14"], "mentions14": r["mentions14"],
                  "before14": r["before14"], "new": bool(r.get("new")), "symbol": sym, "namesCounted": sym in scan.ALIASES,
                  "roster": cr.get("roster"), "asOf": cr["asOf"], "tested": False}
    return out


def signals_feed(latest, think, levels, s_now, watch, fil=None, tape_rows=None, fund=None, sec_names=None):
    """desk/store/signals.json: what the separate portfolio dashboard may read.
    Prices, lines, states and the memo's words only. The contract is in AGENTS.md."""
    import plan
    today = __import__("datetime").date.today().isoformat()
    calendar = (latest.get("market") or {}).get("calendar", [])
    rows = {r["ticker"]: r for r in think.get("plan") or []}
    memo_rows = {a["ticker"]: a for a in latest["accumulate"]}
    order = [r["ticker"] for r in think.get("plan") or []] + [t for t in memo_rows if t not in rows]
    crowd = crowding(order, sec_names)
    tickers = {}
    for t in order:
        r, a, lv = rows.get(t) or {}, memo_rows.get(t) or {}, levels.get(t) or {}
        action = a.get("action") or lv.get("action")
        price = r.get("price") if r else px(s_now, t)
        state = r.get("state") or ("noprice" if price is None else "watch")
        tickers[t] = {
            "name": a.get("name") or lv.get("name") or t,
            "action": "track" if action in TRACKED + ("plan",) else action,
            "sleeve": a.get("sleeve") or r.get("sleeve"),
            "onWatchlist": t in watch,
            "state": state, "stateText": plan.STATE_TEXT.get(state, state),
            "price": price, "priceFrom": r.get("priceFrom") or ("sheet" if price is not None else None),
            "currency": r.get("currency") or lv.get("currency") or cur(s_now, t),
            "distBuyPct": r.get("distBuy"),
            "frozen": r.get("frozen"),
            "levels": r.get("levels") or {},
            "levelsFrom": lv.get("source"),
            "conviction": a.get("confidence"),
            "thesis": a.get("thesis"),
            "invalidation": a.get("invalidation"),
            "test": a.get("test"),
            "verdict": a.get("verdict"), "horizon": a.get("horizon"),
            "nextEvent": r.get("next") if r else plan._next_date(a or {"ticker": t}, calendar, today),
            "health": None, "filings": (fil or {}).get(t), "crowding": crowd.get(t),
        }
    td = think.get("tide") or {}
    return {
        "schemaVersion": SCHEMA, "built": now_iso(), "pricesAsOf": s_now.get("asOf"), "memoDate": latest["date"],
        "tide": {k: td.get(k) for k in ("state", "bench", "price", "asOf", "ma50", "ma200", "above50", "counted", "text", "rule")},
        "tickers": tickers, "tape": tape_rows or [], "bottleneckMap": None,
        "fund": None if not fund else {
            "from": fund["date"], "direction": fund["fund"].get("direction"), "cash": fund["fund"].get("cash"),
            "weights": {w["ticker"]: w["weight"] for w in fund["fund"].get("weights", []) if (w.get("side") or "long") != "short"},
            "shorts": {w["ticker"]: w["weight"] for w in fund["fund"].get("weights", []) if w.get("side") == "short"},
        },
        "notices": [{"date": n.get("date"), "ticker": n.get("ticker"), "kind": n["key"].split("|")[0], "text": n.get("text")}
                    for n in think.get("notices") or []],
    }


def write_signals(feed):
    """Write signals.json; leave the file alone when only `built` would change.
    Returns 'written', 'unchanged' or an error string."""
    bad = money_keys(feed)
    if bad:
        return "NOT written: money fields found at " + ", ".join(bad[:5])
    old = load_json(SIGNALS, None)
    if isinstance(old, dict) and {k: v for k, v in old.items() if k != "built"} == \
            json.loads(json.dumps({k: v for k, v in feed.items() if k != "built"})):
        return "unchanged"
    save_json(SIGNALS, feed)
    return "written"


def issue_changes(iss, record, events):
    """The issue's own lines, then ideas the record opened or closed on its date, then events since."""
    items = [{"kind": "issue", "text": t} for t in iss["changed"]]
    for i in (record or {}).get("ideas", []):
        if i["opened"] == iss["date"] and len(i["steps"]) == 1:
            items.append({"kind": "open", "text": "Opened: {} ({}, {})".format(i["name"], i["verdict"], i["horizon"])})
        if i.get("closedOn") == iss["date"]:
            items.append({"kind": "close", "text": "Closed: {} ({})".format(i["name"], i["reason"])})
    for ev in sorted(events, key=lambda x: x["date"]):
        if ev["date"] >= iss["date"]:
            items.append({"kind": "event", "text": "{} {}: {} ({})".format(ev["date"], ev["ticker"], ev["headline"], ev["verdict"])})
    return items


def scan_for_page():
    """The discovery scan (desk/scan.py writes desk/store/scan.json; build only reads it)."""
    sc = load_json(STORE / "scan.json", None)
    if not sc:
        return None
    tw, cr = sc.get("taiwan") or {}, sc.get("crowd") or {}
    return {"built": sc.get("built"), "months": tw.get("months"), "partial": tw.get("partial"), "layers": tw.get("layers"),
            "industries": tw.get("industries"), "leads": (tw.get("leads") or [])[:25], "leadCount": len(tw.get("leads") or []),
            "early": tw.get("early"), "memory": sc.get("memory"), "source": tw.get("source"),
            "crowd": [r for r in cr.get("rows", []) if r["read"] != "quiet"],
            "crowdAll": cr.get("rows", [])[:40],
            "crowdBar": cr.get("crowdBar", 5), "healthyRoster": cr.get("healthyRoster", cr.get("roster", 11)),
            "degraded": cr.get("degraded") or [],
            "crowdRule": cr.get("rule"),
            "hype": sc.get("hype")}


def bar_audit(hist, issues):
    """Audit daily history.json bars for unexplained >50% single-session jumps
    (not in common.SPLITS) and staleness (>10 days old on active ideas/SMH)."""
    today_d = __import__("datetime").date.today()
    active = {BENCH} | ({r["ticker"] for r in (issues[-1].get("ideas") or [])} if issues else set())
    flags = []
    for t, bars in (hist or {}).items():
        if not bars or len(bars) < 2:
            continue
        splits = {d for d, _ in SPLITS.get(t, [])}
        # Check last 60 sessions for unexplained >50% 1-day jumps
        recent = bars[-60:]
        for i in range(1, len(recent)):
            d0, p0 = recent[i - 1]
            d1, p1 = recent[i]
            if p0 and p1 and d1 not in splits:
                ratio = p1 / p0
                if ratio >= 1.5 or ratio <= 0.5:
                    flags.append({"ticker": t, "date": d1, "kind": "jump",
                                  "reason": "1-day bar jump {:+.0f}% ({} -> {})".format((ratio - 1) * 100, p0, p1)})
                    break
        if t in active:
            last_d = __import__("datetime").date.fromisoformat(bars[-1][0])
            age = (today_d - last_d).days
            if age > 10:
                flags.append({"ticker": t, "date": bars[-1][0], "kind": "stale",
                              "reason": "daily bar {} days old (last {})".format(age, bars[-1][0])})
    return flags


def tech_metrics(data, hist, s_now, bench=BENCH):
    """Live technical indicators from daily bars: 1D/5D/20D return, ATR(14) %,
    RSI(14), 20D relative strength vs SMH (pts), and % distance vs SMA50/200."""
    def closes_of(t):
        h = list((hist or {}).get(t) or [])
        q = ((s_now or {}).get("prices") or {}).get(t) or {}
        qd = ((s_now or {}).get("asOf") or "")[:10]
        if h and q.get("price") is not None and qd and qd > h[-1][0] and abs(float(q["price"]) - float(h[-1][1])) > 1e-6:
            h.append([qd, q["price"]])
        return h

    b_cls = closes_of(bench)
    b_ret20 = (b_cls[-1][1] / b_cls[-21][1] - 1) * 100 if len(b_cls) >= 21 and b_cls[-21][1] else None
    out = {}
    for t in set(hist or {}) | set(data or {}):
        cs = closes_of(t)
        if len(cs) < 2:
            continue
        vs = [x[1] for x in cs if x[1]]
        if len(vs) < 2:
            continue
        last = vs[-1]
        c1 = round((last / vs[-2] - 1) * 100, 1) if vs[-2] else None
        c5 = round((last / vs[-6] - 1) * 100, 1) if len(vs) >= 6 and vs[-6] else None
        c20 = round((last / vs[-21] - 1) * 100, 1) if len(vs) >= 21 and vs[-21] else None
        rs20 = round(c20 - b_ret20, 1) if (c20 is not None and b_ret20 is not None and t != bench) else None
        # Wilder RSI(14)
        rsi = None
        if len(vs) >= 15:
            diffs = [vs[i] - vs[i - 1] for i in range(-14, 0)]
            gains = sum(d for d in diffs if d > 0) / 14.0
            losses = sum(-d for d in diffs if d < 0) / 14.0
            rsi = round(100.0 if losses == 0 else 100.0 - 100.0 / (1.0 + gains / losses), 0)
        # True Range / ATR(14) from full OHLC bars when available, else close-to-close range
        atr = atr_pct = None
        ohlc = (data or {}).get(t) or []
        if len(ohlc) >= 15:
            trs = []
            for i in range(-14, 0):
                _, hi, lo, cl = ohlc[i][0], ohlc[i][2], ohlc[i][3] if len(ohlc[i]) > 4 else ohlc[i][2], ohlc[i][3]
                prev_c = ohlc[i - 1][3]
                # support.py bar tuple: (date, high, low, close) or (date, open, high, low, close)
                if len(ohlc[i]) >= 5:
                    hi, lo, prev_c = ohlc[i][2], ohlc[i][3], ohlc[i - 1][4]
                else:
                    hi, lo, prev_c = ohlc[i][1], ohlc[i][2], ohlc[i - 1][3]
                trs.append(max(hi - lo, abs(hi - prev_c), abs(lo - prev_c)))
            atr = round(sum(trs) / len(trs), 2)
            atr_pct = round(100.0 * atr / last, 1) if last else None
        elif len(vs) >= 15:
            trs = [abs(vs[i] - vs[i - 1]) for i in range(-14, 0)]
            atr = round(sum(trs) / len(trs), 2)
            atr_pct = round(100.0 * atr / last, 1) if last else None
        sma50 = sum(vs[-50:]) / 50.0 if len(vs) >= 50 else None
        sma200 = sum(vs[-200:]) / 200.0 if len(vs) >= 200 else None
        out[t] = {
            "chg1d": c1, "chg5d": c5, "chg20d": c20, "rs20": rs20,
            "rsi14": int(rsi) if rsi is not None else None,
            "atr14": atr, "atr14Pct": atr_pct,
            "dist50": round((last / sma50 - 1) * 100, 1) if sma50 else None,
            "dist200": round((last / sma200 - 1) * 100, 1) if sma200 else None,
        }
    return out


def trust_for_page(state, s_now, tape_store, radar_store, roster, issues, hist=None, record=None):
    """Live feed health & data-integrity summary for the Data Trust Bar."""
    integ = load_json(STORE / "integrity.json", {"rows": {}})
    open_suspects = [{"ticker": t, "date": r.get("date"), "reason": r.get("reason")}
                     for t, r in (integ.get("rows") or {}).items()
                     if r.get("status") == "open" and r.get("level") == "suspect"]
    b_flags = bar_audit(hist, issues) if hist else []
    fails = state.get("failures") or {}
    health = state.get("health") or {}
    handles = [a["handle"] for a in roster]
    failed_now = [h for h in handles if (fails.get(h) or 0) > 0]
    ok_now = len(handles) - len(failed_now)
    x_status = "ok" if not failed_now else ("warn" if len(failed_now) <= 3 else "err")
    latest_pass = (state.get("passHistory") or [{}])[-1]

    tw_entries = [e for e in (tape_store.get("entries") or []) if str(e.get("series", "")).startswith("tw.rev.")]
    tw_periods = sorted({e.get("period") for e in tw_entries if e.get("period")})
    tw_latest = tw_periods[-1] if tw_periods else None
    tw_in = len({e["series"] for e in tw_entries if e.get("period") == tw_latest}) if tw_latest else 0
    tw_total = len(tape_store.get("panel") or [])
    cutoff_48h = (__import__("datetime").datetime.now(__import__("datetime").timezone.utc)
                  - __import__("datetime").timedelta(hours=48)).strftime("%Y-%m-%dT%H:%M:%SZ")
    tw_recent_probs = [p for p in (tape_store.get("problems") or []) if (p.get("at") or "") >= cutoff_48h]
    tw_status = "err" if tw_recent_probs else ("ok" if tw_total and tw_in >= tw_total else "warn")

    kr_entries = sorted([e for e in (tape_store.get("entries") or []) if str(e.get("series", "")).startswith("kr.")],
                        key=lambda x: x.get("date") or "")
    kr_last = kr_entries[-1] if kr_entries else None

    sec_names = radar_store.get("names") or {}
    sec_covered = sum(1 for v in sec_names.values() if v.get("covered"))
    sec_pending = sum(int(v.get("insiderPending") or 0) for v in sec_names.values())
    sec_status = "ok" if radar_store.get("lastRun") and sec_pending == 0 else ("warn" if radar_store.get("lastRun") else "err")

    hunt_store = load_json(STORE / "hunter.json", None)
    gh_ok = sum(1 for g in ((hunt_store or {}).get("github") or []) if g.get("stars"))
    hunt_status = "ok" if (hunt_store and (hunt_store.get("tickerCount") or 0) >= 20 and gh_ok >= 2) else ("warn" if hunt_store else "err")

    px_count = len((s_now or {}).get("prices") or {})
    tampered = (record or {}).get("tampered") or []
    px_status = "err" if (tampered or any(f["kind"] == "stale" for f in b_flags)) else ("warn" if (open_suspects or b_flags) else ("ok" if px_count else "err"))

    return {
        "built": now_iso(),
        "prices": {"status": px_status, "asOf": (s_now or {}).get("asOf"), "count": px_count,
                   "suspects": open_suspects, "barFlags": b_flags, "tampered": tampered,
                   "hashedIssues": (record or {}).get("hashedCount", 0)},
        "x": {"status": x_status, "lastRun": latest_pass.get("at", state.get("lastRun")), "ok": ok_now, "total": len(handles),
              "failed": failed_now, "lastAdded": latest_pass.get("added", state.get("lastAdded")),
              "handles": {h: health.get(h) or {"fails": fails.get(h, 0)} for h in handles},
              "passes": (state.get("passHistory") or [])[-8:]},
        "tape": {"status": tw_status, "lastRun": tape_store.get("lastRun"), "period": tw_latest,
                 "in": tw_in, "total": tw_total, "recentProblems": len(tw_recent_probs),
                 "koreaLast": {"period": kr_last.get("period"), "date": kr_last.get("date"), "yoy": kr_last.get("yoy")} if kr_last else None},
        "sec": {"status": sec_status, "lastRun": radar_store.get("lastRun"), "covered": sec_covered, "pending": sec_pending},
        "hunter": {"status": hunt_status, "asOf": (hunt_store or {}).get("asOf"),
                   "tickers": (hunt_store or {}).get("tickerCount", 0),
                   "counts": (hunt_store or {}).get("counts") or {},
                   "githubOk": gh_ok, "githubTotal": len((hunt_store or {}).get("github") or [])},
        "issue": {"date": issues[-1]["date"], "kind": issues[-1]["kind"]} if issues else None,
    }


# Thin baskets (<4 names) are NOT valid layer proxies for US/global stocks (avoids plotting NVDA/AMD on 2 Taiwan ASIC names)
PROXY_LAYERS = {"systems", "optics", "memory", "foundry", "materials", "power", "robotics"}


def quadrant_for_page(sc, issues, s_now, tech=None):
    """Quiet vs. Loud Quadrant points using ONE unified Y-axis metric (3-month
    vs prior-3-month growth multiple in %) and aligned healthy-roster crowding
    threshold. Separates direct company MOPS proof from multi-name layer proxies
    and excludes thin 1-2 name baskets (accelerators, networking) as US proxies."""
    if not sc:
        return []
    tw, cr_obj = sc.get("taiwan") or {}, sc.get("crowd") or {}
    layer_by = {l["layer"]: l for l in (tw.get("layers") or []) if l.get("change") is not None}
    lead_by = {r["code"]: r for r in (tw.get("leads") or [])}
    crowd_by = {r["ticker"]: r for r in cr_obj.get("rows", [])}
    roster_n = cr_obj.get("healthyRoster") or cr_obj.get("roster") or 11
    crowd_bar = cr_obj.get("crowdBar") or 5

    guide_text = (SITE / "data.js").read_text(encoding="utf-8")
    guide = json.loads(guide_text[guide_text.index("{"):].rstrip().rstrip(";"))
    latest_issue = issues[-1] if issues else {}
    idea_by = {i["ticker"]: i for i in (latest_issue.get("ideas") or [])}
    opp_by = {o.get("ticker"): o for o in (latest_issue.get("opportunities") or []) if o.get("ticker")}

    pts, seen = [], set()
    cands = []
    for c in guide.get("companies", []):
        if c.get("listed") is False:
            continue
        cands.append({"ticker": c["ticker"], "name": c["name"], "layer": c["layer"], "hq": c.get("hq", "")})
    for t, idea in idea_by.items():
        if not any(x["ticker"] == t for x in cands):
            cands.append({"ticker": t, "name": idea["name"], "layer": idea.get("layer") or "", "hq": ""})
    for t, opp in opp_by.items():
        if not any(x["ticker"] == t for x in cands):
            cands.append({"ticker": t, "name": opp["name"], "layer": opp.get("layer") or "", "hq": ""})

    for c in cands:
        t, lid = c["ticker"], c["layer"]
        if t in seen:
            continue
        code = t.split(".")[0] if t.endswith((".TW", ".TWO")) else None
        lead = lead_by.get(code) if code else None
        lay = layer_by.get(lid) if lid in PROXY_LAYERS else None
        if lead:
            accel = lead.get("change") if lead.get("change") is not None else lead["accel"]
            basis = "company"
            g3 = lead["g3"]
        elif lay:
            accel, basis = lay["change"], "layer"
            g3 = lay.get("g3")
        else:
            continue
        cr = crowd_by.get(t) or {"accounts14": 0, "mentions14": 0, "mentions72h": 0, "before14": 0.0, "read": "quiet", "polarity": "neutral"}
        acc = cr["accounts14"]
        is_loud = acc >= crowd_bar
        if accel >= 5 and not is_loud:
            quad = "hunt"
        elif accel >= 5 and is_loud:
            quad = "crowd-hot"
        elif accel < 5 and is_loud:
            quad = "crowd-fade"
        else:
            quad = "quiet-cool"
        verdict = idea_by[t]["verdict"] if t in idea_by else ("opp" if t in opp_by else None)
        px_info = (s_now.get("prices") or {}).get(t) or {}
        tm = (tech or {}).get(t) or {}
        # Live divergence flag: stock up >= +5% over 5 sessions while factory tape is cooling/flat (< 0)
        div = "ripping vs cooling tape" if (tm.get("chg5d") or 0) >= 5.0 and accel < 0 else (
            "pulling back vs heating tape" if (tm.get("chg5d") or 0) <= -5.0 and accel >= 10 else None)
        pts.append({
            "ticker": t, "name": c["name"], "layer": lid, "hq": c["hq"],
            "isUS": "." not in t, "verdict": verdict,
            "accel": round(float(accel), 1), "g3": round(float(g3), 1) if g3 is not None else None,
            "basis": basis, "accounts14": acc, "mentions14": cr["mentions14"],
            "mentions72h": cr.get("mentions72h", 0), "polarity": cr.get("polarity", "neutral"),
            "before14": cr["before14"], "crowd": cr["read"], "roster": roster_n, "crowdBar": crowd_bar,
            "quad": quad, "price": px_info.get("price"), "currency": px_info.get("currency"),
            "chg5d": tm.get("chg5d"), "rs20": tm.get("rs20"), "divergence": div,
        })
        seen.add(t)
    pts.sort(key=lambda x: (-x["accel"], x["accounts14"]))
    return pts


def weekly_moves():
    """True % moves between the two newest dated snapshots (split-adjusted, suspect rows left out)."""
    import prices
    files = sorted(p.stem for p in PRICES_DIR.glob("2*.json"))
    if len(files) < 2:
        return None
    out, frm, to = prices.moves(files[-2], files[-1])
    return {"from": frm, "to": to, "pct": out}


# ---------------------------------------------------------------- main

def load_dir(folder, check):
    items, errors = [], []
    for f in sorted(glob.glob(str(folder / "*.json"))):
        try:
            x = json.loads(Path(f).read_text(encoding="utf-8"))
        except json.JSONDecodeError as ex:
            errors.append("{}: not valid JSON: {}".format(Path(f).name, ex))
            continue
        errors += check(x, Path(f).name)
        items.append(x)
    return items, errors


def main():
    memos, e1 = load_dir(MEMOS, validate)
    events, e2 = load_dir(EVENTS, validate_event)
    memos.sort(key=lambda m: m["date"], reverse=True)
    e3 = frozen_errors(memos, load_json(FROZEN, {})) if not e1 else []
    import tape                                      # the tape (Phase 3): reads desk/store/tape.json only, no fetching
    tape_store = load_json(tape.TAPE, {})
    e4 = tape.problems(tape_store)
    issues, e5 = load_dir(ISSUES, validate_issue)
    issues.sort(key=lambda x: x["date"])
    if e1 or e2 or e3 or e4 or e5:
        print("ERRORS:\n  " + "\n  ".join(e1 + e2 + e3 + e4 + e5))
        return 1
    for m in memos:                                # old memos say "holding"; everything downstream says "track"
        for a in m["accumulate"]:
            if a.get("action") == "holding":
                a["action"] = "track"
    for e in events:                               # and so do a few event files' level blocks
        if isinstance(e.get("levels"), dict) and e["levels"].get("action") == "holding":
            e["levels"]["action"] = "track"
    events.sort(key=lambda m: m["date"], reverse=True)
    s_now = newest()
    roster = load_json(DESK / "analysts.json", {"analysts": []})["analysts"]

    import ledger
    calls = load_json(CALLS, [])
    if issues:                                     # the new record runs; the Sep-Dec one is frozen, once, at the 5 Dec snapshot
        changes = []
        log = load_json(STANCE_LOG, [])
        if not load_json(ledger.LEDGER, {}).get("legacyFrozen"):
            changes = ledger.freeze_legacy(calls, log, snap(ledger.FREEZE))
            save_json(CALLS, calls)
            save_json(STANCE_LOG, log)
            ledger.note_frozen(ledger.FREEZE)
    else:
        changes = update_calls(memos[0], calls) if memos else []
        save_json(CALLS, calls)
        log = update_stances(memos, load_json(STANCE_LOG, []))
        save_json(STANCE_LOG, log)
    # what the levels, the brain and the feed read: the latest issue (in memo shape) when it is newer, else the latest memo
    led = [issue_as_memo(issues[-1])] + memos if issues and (not memos or issues[-1]["date"] >= memos[0]["date"]) else memos
    board_handles = {r["handle"] for r in log}
    track = score_analysts(log, roster + [{"handle": h} for h in sorted(board_handles - {a["handle"] for a in roster})], s_now)

    book = load_json(STORE / "book.json", {})        # lanes, ticker aliases, standing plans: no money since 5 Dec 2026
    watch = watchlist()
    levels = current_levels(led[0], events, book.get("plans")) if led else {"levels": {}}
    data = load_bars()
    import filings as radar                          # SEC radar (Phase 2): reads desk/store/filings.json only, no SEC calls
    radar_store = load_json(radar.FILINGS, {})
    fil = radar.summaries(radar_store)
    week = (radar.today_myt() - __import__("datetime").timedelta(days=7)).isoformat()
    filed = [x for x in radar.recent(week, radar_store) if x["notable"] or x["cls"] in ("holder", "late")] if radar_store.get("names") else None
    think, _ = brain(led, events, levels["levels"], calls, track, roster, s_now, data, book, watch, filed) if led else ({}, {})
    save_json(LEVELS, levels)
    fed = write_signals(signals_feed(led[0], think, levels["levels"], s_now, set(watch), fil, tape.latest(tape_store),
                                     next((x for x in reversed(issues) if x.get("fund")), None) if issues else None,
                                     radar_store.get("names"))) if led else "no memo yet"

    hist = price_history(data)
    record = ledger.update(issues, events, hist, s_now) if issues else None
    wanted = set(levels["levels"]) | {c["ticker"] for c in calls} | {r["ticker"] for r in log} | {BENCH, "QQQ"} \
        | {a["ticker"] for a in (led[0]["accumulate"] if led else [])}
    quotes = {t: {"price": px(s_now, t), "currency": cur(s_now, t)} for t in sorted(wanted) if px(s_now, t) is not None}

    state = load_json(STATE_FILE, {})
    sc_raw = load_json(STORE / "scan.json", None)
    tech = tech_metrics(data, hist, s_now, BENCH)
    # Display copies only. The ledger above always sees the original issue.
    issues = [dict(x, changed=[calendar_weekdays(line) for line in x["changed"]])
              if x.get("changed") else x for x in issues]
    issue_hist = [{k: x.get(k) for k in ("date", "kind", "headline", "changed", "fund", "ideas", "opportunities", "chain", "calendar")
                   if k in x} for x in issues]
    desk = {"quotes": quotes, "built": now_iso(), "pricesAsOf": s_now.get("asOf"), "collectorLastRun": state.get("lastRun"),
            "analysts": roster, "memos": memos, "events": events, "calls": mark(calls, s_now), "bench": BENCH,
            "changes": issue_changes(issues[-1], record, events) if led and led[0].get("issue") else
                       (what_changed(memos, calls, events) if memos else []),
            "track": track, "levels": levels["levels"], "exposures": load_json(STORE / "exposures.json", {}), "history": hist, "ta": tested_levels(data),
            "tech": tech,
            "brain": think,
            "alerts": load_json(ALERT_LOG, [])[-20:][::-1],
            "filings": {"names": fil, "lastRun": radar_store.get("lastRun"),
                        "recent": radar.recent((radar.today_myt() - __import__("datetime").timedelta(days=14)).isoformat(), radar_store)},
            "tape": tape.for_page(tape_store),
            "issue": issues[-1] if issues else None,
            "weekly": next((x for x in reversed(issues) if x["kind"] in ("weekly", "monthly")), None),   # chain and opportunities live here
            "issues": [{"date": x["date"], "kind": x["kind"], "headline": x.get("headline")} for x in issues][::-1],
            "issueHistory": issue_hist,
            "trust": trust_for_page(state, s_now, tape_store, radar_store, roster, issues, hist=hist, record=record),
            "hunter": load_json(STORE / "hunter.json", None),
            "quadrant": quadrant_for_page(sc_raw, issues, s_now, tech=tech),
            "record": record, "moves": weekly_moves(), "scan": scan_for_page()}
    (SITE / "desk.js").write_text(
        "// Generated by desk/build.py from desk/memos and desk/store. Do not edit by hand.\n"
        "window.DESK = " + json.dumps(desk, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8")

    import public
    dropped = public.write_public(memos, desk["calls"], track, BENCH, s_now.get("asOf"))
    for x in dropped:
        print("WARNING: left off the public page (looks private): " + x)

    print("{} memo(s), {} event(s), {} call(s) ({} open), {} stance record(s), {} alert level(s)".format(
        len(memos), len(events), len(calls), sum(1 for c in calls if not c.get("closed")),
        len(log), len(levels["levels"])))
    for ch in changes:
        print("scorecard:", ch)
    if record:
        sm, fs, nv = record["summary"]["all"], record["forecastScore"], record["list"]
        pend = [i["ticker"] for i in record["ideas"] if not i.get("entry") and not i.get("note")]
        print("record: {} idea(s) open, {} closed; {} awaiting their first close; forecasts {} made, {} settled{}".format(
            sm["open"], sm["closed"], len(pend), fs["made"], fs["resolved"],
            "; list {:+.1f}% vs SMH {:+.1f}% (worst fall {}% vs {}%)".format(nv["ret"], nv["benchRet"], nv["worst"], nv["benchWorst"])
            if nv.get("days") else ""))
        if record.get("tampered"):
            print("WARNING: {} historical issue(s) changed after being hash-locked: {}".format(
                len(record["tampered"]), ", ".join(x["date"] for x in record["tampered"])))
        due = [f for f in record["forecasts"] if f["outcome"] is None and f["by"] < __import__("datetime").date.today().isoformat()]
        if due:
            print("WARNING: {} forecast(s) past their date and not settled: {}".format(len(due), "; ".join(f["q"][:60] for f in due[:3])))
    unpriced = [c["ticker"] for c in calls if not c.get("closed") and c.get("refPrice") is None]
    if unpriced:
        print("WARNING: open calls with no price in the sheet:", ", ".join(unpriced))
    if think.get("tide"):
        print("brain: tide {}, {} name(s), {} frozen, {} order(s) on the sheet".format(
            think["tide"]["state"], len(think.get("plan") or []), len(think.get("frozen") or {}), len((think.get("setups") or {}).get("orders") or [])))
    if fed.startswith("NOT"):
        print("ERRORS:\n  signals.json " + fed)
        return 1
    print("signals.json {} ({} names, {} tape series)".format(fed, len(load_json(SIGNALS, {}).get("tickers", {})),
                                                             len(load_json(SIGNALS, {}).get("tape") or [])))
    print("wrote desk.js and desk-public.js")
    return 0


if __name__ == "__main__":
    sys.exit(main())
