#!/usr/bin/env python3
"""The tape: official supply-chain numbers on the day they print (Round 3, Phase 3, 5 Dec 2026).

Three series, all from primary sources:

  Korea chip exports      first 10 days (out on the 11th), first 20 days (the 21st),
                          full month (the 1st). Korea Customs Service or the trade
                          ministry, or Yonhap relaying them. The daily digest logs
                          them on those days with `tape.py add`.
  Taiwan panel revenue    monthly revenue of a fixed panel of supply-chain firms
                          (the panel lives in desk/store/tape.json; Mike approved
                          it on 5 Dec 2026). Plain Python reads the exchange's
                          official monthly revenue table (MOPS) on every collector
                          run; the table fills in the day each company reports.
                          The exchanges' open-data feeds (TWSE, TPEx) refresh about
                          mid-month and check every number: a difference is
                          corrected to the feed and the old figure is kept.
  Memory contract prices  DRAM and NAND contract price direction from TrendForce's
                          public press notes. The digest logs them with `tape.py add`.

Nothing is estimated. A figure that is not out yet is not written; the due list
says "not out yet". Information only (Rule 9): nothing here freezes a name or
moves a line, and the page says "not tested yet".

Private: the panel and every entry live in desk/store/tape.json (gitignored).
This file names no company.

    python3 desk/tape.py taiwan [--dry-run]    read the Taiwan tables now (the collector calls run())
    python3 desk/tape.py backfill --months 24   one-off history from the official monthly tables
    python3 desk/tape.py add --series kr.chips.10d --period 2026-12 --value 5.1 --yoy 12.3 --source URL
    python3 desk/tape.py due                    what the digest should look for today, and what is not out yet
    python3 desk/tape.py show --days 14         the newest prints (digest, memo)
    python3 desk/tape.py check                  validate desk/store/tape.json
"""
import argparse
import json
import re
import ssl
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone

from common import STORE, UA, _ssl_context, load_json, now_iso, save_json

TAPE = STORE / "tape.json"
# Python 3.13+ adds a strict check that refuses the Taiwan exchanges' certificates (they lack a Subject
# Key Identifier; curl and browsers accept them). Certificates and host names are still verified in
# full; only that one extra rule is relaxed, and only for the Taiwan hosts this file reads.
TW_CTX = _ssl_context()
TW_CTX.verify_flags &= ~getattr(ssl, "VERIFY_X509_STRICT", 0)
MOPS = "https://mopsov.twse.com.tw/nas/t21/{board}/t21sc03_{roc}_{month}_{part}.html"   # part 0 local, 1 foreign ("-KY")
FEEDS = {"sii": ("https://openapi.twse.com.tw/v1/opendata/t187ap05_L", "TWSE open data"),
         "otc": ("https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O", "TPEx open data")}
BOARD = {"sii": "TWSE", "otc": "TPEx"}
FIXED = {   # every series that is not a Taiwan panel name
    "kr.chips.10d": {"label": "Korea chip exports, first 10 days", "short": "first 10 days", "group": "korea", "kind": "flow", "unit": "US$ bn"},
    "kr.chips.20d": {"label": "Korea chip exports, first 20 days", "short": "first 20 days", "group": "korea", "kind": "flow", "unit": "US$ bn"},
    "kr.chips.month": {"label": "Korea chip exports, full month", "short": "full month", "group": "korea", "kind": "flow", "unit": "US$ bn"},
    "dram.contract": {"label": "DRAM contract prices (TrendForce)", "short": "DRAM", "group": "memory", "kind": "price", "unit": None},
    "nand.contract": {"label": "NAND contract prices (TrendForce)", "short": "NAND", "group": "memory", "kind": "price", "unit": None},
}
DIRECTIONS = ("up", "flat", "down")
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
QUARTER = re.compile(r"^\d{4}Q[1-4]$")
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
FAIL_ALERT_AFTER = 4      # collector runs in a row (about two days) before the collector's problem message
BUDGET = 100              # seconds of fetching per collector run


# ---------------------------------------------------------------- small helpers

def today_myt():
    return datetime.now(timezone(timedelta(hours=8))).date()


def prev_month(d):
    first = date(d.year, d.month, 1) - timedelta(days=1)
    return first.year, first.month


def ym(y, m):
    return "{}-{:02d}".format(y, m)


def month_words(period):
    """'2026-11' -> 'Nov 2026'; '2027Q1' -> '1Q27'."""
    if MONTH.match(period or ""):
        return "{} {}".format(MONTHS[int(period[5:7]) - 1], period[:4])
    if QUARTER.match(period or ""):
        return "{}Q{}".format(period[-1], period[2:4])
    return str(period)


def nice_date(iso):
    try:
        return date.fromisoformat(iso[:10]).strftime("%-d %b %Y")
    except (TypeError, ValueError):
        return str(iso)


def _num(s):
    s = str(s if s is not None else "").replace(",", "").strip()
    if s in ("", "-", "--", "N/A", "不適用"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _r(v, n=2):
    return None if v is None else round(v, n)


def _norm(s):
    return re.sub(r"\s+", "", str(s or ""))


def fetch(url, tries=2, timeout=40):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout, context=TW_CTX) as r:
                return r.read()
        except Exception as ex:          # one retry: the TPEx feed drops the odd connection
            last = ex
            if i + 1 < tries:
                time.sleep(2)
    raise last


def panel_map(store):
    return {p["code"]: p for p in (store or {}).get("panel") or [] if p.get("code")}


def series_info(sid, store=None):
    if sid in FIXED:
        return FIXED[sid]
    if str(sid).startswith("tw.rev."):
        p = panel_map(store).get(sid[7:])
        if p:
            return {"label": "{} monthly revenue".format(p["name"]), "short": p["name"], "group": "taiwan", "kind": "flow",
                    "unit": "NT$ m", "layer": p.get("layer"), "role": p.get("role"), "code": p["code"]}
    return None


def fmt_value(e):
    """A plain-words figure: 'NT$586.9bn', 'US$15.10bn', 'up 8 to 13% QoQ'."""
    if e.get("direction"):
        lo, hi, v = e.get("low"), e.get("high"), e.get("value")
        if lo is not None and hi is not None:
            a, b = sorted((abs(lo), abs(hi)))
            rng = "{:g} to {:g}".format(a, b) if a != b else "{:g}".format(a)
        else:
            rng = "{:g}".format(abs(v)) if v is not None else ""
        unit = e.get("unit") or ""
        rng = rng + ("" if not rng else unit[:1] if unit.startswith("%") else " " + unit if unit else "") + \
            (" " + unit[1:].strip() if rng and unit.startswith("%") and unit[1:].strip() else "")
        return e["direction"] + (" " + rng if rng else " (no range given)")
    v, u = e.get("value"), e.get("unit") or ""
    if v is None:
        return "not given"
    if u == "NT$ m":
        return "NT${:,.1f}bn".format(v / 1000) if v >= 1000 else "NT${:,.0f}m".format(v)
    if u == "US$ bn":
        return "US${:,.2f}bn".format(v)
    return "{:g} {}".format(v, u)


def signed(v, unit="%"):
    return "" if v is None else "{}{:.1f}{}".format("+" if v >= 0 else "", v, unit)


# ---------------------------------------------------------------- validation

def entry_problems(e, store, today=None):
    sid = e.get("series")
    info = series_info(sid or "", store)
    tag = "tape.json {} {}".format(sid, e.get("period"))
    if not info:
        return ["tape.json: unknown series {!r} (Korea, TrendForce, or a panel name)".format(sid)]
    out = []
    per = str(e.get("period") or "")
    if info["kind"] == "flow" and not MONTH.match(per):
        out.append(tag + ": period must be YYYY-MM")
    if info["kind"] == "price" and not (MONTH.match(per) or QUARTER.match(per)):
        out.append(tag + ": period must be YYYY-MM or YYYYQn")
    d = str(e.get("date") or "")
    if not ISO.match(d):
        out.append(tag + ": date must be YYYY-MM-DD")
    else:
        try:
            if date.fromisoformat(d) > (today or today_myt()) + timedelta(days=1):
                out.append(tag + ": date is in the future")
        except ValueError:
            out.append(tag + ": date is not a real day")
    if not str(e.get("source") or "").startswith(("https://", "http://")):
        out.append(tag + ": source must be a URL")
    if not e.get("unit"):
        out.append(tag + ": unit missing")
    for k in ("value", "yoy", "mom", "low", "high"):
        v = e.get(k)
        if v is not None and (isinstance(v, bool) or not isinstance(v, (int, float)) or v != v):
            out.append("{}: {} must be a number".format(tag, k))
    if info["kind"] == "flow":
        if not isinstance(e.get("value"), (int, float)) or isinstance(e.get("value"), bool):
            out.append(tag + ": value must be a number")
        elif e["value"] < 0:
            out.append(tag + ": value cannot be negative")
    else:
        if e.get("direction") not in DIRECTIONS:
            out.append("{}: direction must be one of {}".format(tag, ", ".join(DIRECTIONS)))
        lo, hi = e.get("low"), e.get("high")     # signed: a 0-5% fall is low -5, high 0. A note may give direction only.
        if (lo is None) != (hi is None):
            out.append(tag + ": give both low and high, or neither")
        if e.get("direction") == "down" and any(isinstance(x, (int, float)) and x > 0 for x in (lo, hi, e.get("value"))):
            out.append(tag + ": a fall is written as negative numbers")
        if e.get("direction") == "up" and any(isinstance(x, (int, float)) and x < 0 for x in (lo, hi, e.get("value"))):
            out.append(tag + ": a rise is written as positive numbers")
        if isinstance(lo, (int, float)) and isinstance(hi, (int, float)) and lo > hi:
            out.append(tag + ": low is above high")
    return out


def problems(store, today=None):
    """Everything wrong with tape.json (must be none for the build to pass)."""
    out, codes, seen = [], set(), set()
    for p in store.get("panel") or []:
        for k in ("code", "name", "zh", "board", "layer", "why"):
            if not p.get(k):
                out.append("tape.json panel {}: {} missing".format(p.get("code") or "?", k))
        if p.get("board") not in FEEDS:
            out.append("tape.json panel {}: board must be sii (TWSE) or otc (TPEx)".format(p.get("code")))
        if p.get("code") in codes:
            out.append("tape.json panel {}: listed twice".format(p.get("code")))
        codes.add(p.get("code"))
    for e in store.get("entries") or []:
        out += entry_problems(e, store, today)
        key = (e.get("series"), e.get("period"))
        if key in seen:
            out.append("tape.json: {} {} logged twice".format(*key))
        seen.add(key)
    return out


# ---------------------------------------------------------------- Taiwan: the official tables

def mops_url(board, y, m, part="0"):
    return MOPS.format(board=board, roc=y - 1911, month=m, part=part)


def part_of(p):
    """Foreign-registered companies (names ending "-KY") sit in a separate table."""
    return "1" if _norm(p.get("zh")).upper().endswith("-KY") else "0"


def tables(panel):
    """(board, part) pairs the panel needs, in a fixed order."""
    return [(b, part) for b in FEEDS for part in ("0", "1") if any(p["board"] == b and part_of(p) == part for p in panel)]


def _cells(row):
    return [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c)).replace("&nbsp;", " ").strip()
            for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S | re.I)]


def parse_mops(raw, y, m):
    """The monthly revenue table for one board and month -> {code: row}. Refuses a
    page that is not that month's table or not in NT$ thousands."""
    text = raw.decode("cp950", "replace")
    if "{}年{}月份".format(y - 1911, m) not in text:
        raise ValueError("not the {} table".format(month_words(ym(y, m))))
    if "單位：千元" not in text:
        raise ValueError("unit is not NT$ thousands")
    out = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        c = _cells(row)
        if len(c) >= 10 and re.fullmatch(r"\d{4,6}[A-Z]?", c[0]):
            out[c[0]] = {"zh": c[1], "cur": _num(c[2]), "mom": _num(c[5]), "yoy": _num(c[6])}
    if not out:
        raise ValueError("no company rows found")
    return out


def parse_feed(rows):
    """An exchange open-data feed (one month, every company) -> {code: row}."""
    out = {}
    for r in rows if isinstance(rows, list) else []:
        stamp = str(r.get("資料年月") or "")
        if not re.fullmatch(r"\d{4,5}", stamp):
            continue
        y, m = int(stamp[:-2]) + 1911, int(stamp[-2:])
        if not 1 <= m <= 12:
            continue
        out[str(r.get("公司代號"))] = {"period": ym(y, m), "zh": r.get("公司名稱"), "cur": _num(r.get("營業收入-當月營收")),
                                    "mom": _num(r.get("營業收入-上月比較增減(%)")), "yoy": _num(r.get("營業收入-去年同月增減(%)"))}
    return out


def tw_entry(p, period, row, source, via, today, backfill=False):
    e = {"series": "tw.rev." + p["code"], "period": period, "date": today, "value": round(row["cur"] / 1000.0, 3),
         "unit": "NT$ m", "yoy": _r(row["yoy"]), "mom": _r(row["mom"]), "source": source, "via": via}
    if via == "feed":
        e["checked"] = {"on": today, "by": dict(FEEDS.values()).get(source, "open data")}
    if backfill:
        e["backfill"] = True
    return e


def upsert(store, e, by, today):
    """Add or reconcile one official reading. Returns new / revised / corrected /
    checked / filled / kept / None (nothing changed)."""
    entries = store.setdefault("entries", [])
    old = next((x for x in entries if x.get("series") == e["series"] and x.get("period") == e["period"]), None)
    if old is None:
        entries.append(e)
        return "new"
    same = isinstance(old.get("value"), (int, float)) and abs(old["value"] - e["value"]) <= max(0.0005 * abs(e["value"]), 0.001)
    if same:
        changed = None
        for k in ("yoy", "mom"):
            if old.get(k) is None and e.get(k) is not None:
                old[k], changed = e[k], "filled"
        if by == "feed" and not old.get("checked"):
            old["checked"] = e["checked"]
            changed = "checked"
        return changed
    if old.get("checked") and by != "feed":
        return "kept"                      # the feed has the last word on a month it has checked
    old.setdefault("revised", []).append({"on": today, "from": old.get("value"), "source": old.get("source"), "by": by})
    old.update(value=e["value"], yoy=e.get("yoy"), mom=e.get("mom"), source=e["source"], via=by)
    old.pop("checked", None)
    if e.get("checked"):
        old["checked"] = e["checked"]
    return "corrected" if by == "feed" else "revised"


def taiwan(store, today=None, dry=False, log=print, deadline=None):
    """Read the reporting month's official tables (and the month before, while a
    panel name is missing from it), then the open-data feeds to check them."""
    today = today or today_myt()
    tday = today.isoformat()
    panel = store.get("panel") or []
    rep = {"new": [], "revised": [], "corrected": [], "checked": [], "kept": [], "problems": [], "read": 0}
    if not panel:
        return rep
    have = {(e.get("series"), e.get("period")) for e in store.get("entries") or []}
    ry, rm = prev_month(today)
    months = [(ry, rm), prev_month(date(ry, rm, 1))]
    boards = [b for b in FEEDS if any(p["board"] == b for p in panel)]

    def note(kind, p, period, e=None):
        extra = "" if e is None else " " + fmt_value(e) + (" ({} y/y)".format(signed(e["yoy"])) if e.get("yoy") is not None else "")
        rep[kind].append("{} {}{}".format(p["name"], month_words(period), extra))

    for y, m in months:
        per = ym(y, m)
        for b, part in tables(panel):
            names = [p for p in panel if p["board"] == b and part_of(p) == part]
            missing = [p for p in names if ("tw.rev." + p["code"], per) not in have]
            if not missing and not ((y, m) == (ry, rm) and today.day <= 15):
                continue                                   # all in, and past the window for revisions
            if deadline and time.time() > deadline:
                rep["problems"].append("{} table {}: out of time this run".format(BOARD[b], month_words(per)))
                continue
            url = mops_url(b, y, m, part)
            try:
                rows = parse_mops(fetch(url), y, m)
            except Exception as ex:
                rep["problems"].append("{} monthly revenue table{} {} not read ({})".format(
                    BOARD[b], " (foreign companies)" if part == "1" else "", month_words(per), ex))
                continue
            rep["read"] += 1
            for p in names:
                row = rows.get(p["code"])
                if not row or row["cur"] is None:
                    continue                               # not out yet: write nothing
                if _norm(row["zh"]) != _norm(p["zh"]):
                    rep["problems"].append("{} {}: the table names {!r}, the panel expects {!r}; not logged".format(
                        p["code"], p["name"], row["zh"], p["zh"]))
                    continue
                e = tw_entry(p, per, row, url, "mops", tday, backfill=(y, m) != (ry, rm))
                got = upsert(store, e, "mops", tday)
                if got in ("new", "revised", "kept"):
                    note(got, p, per, e)

    tw = [e for e in store.get("entries") or [] if str(e.get("series", "")).startswith("tw.rev.")]
    floor = ym(*months[-1])
    have = {(e["series"], e["period"]) for e in tw}
    need = any(not e.get("checked") and e["period"] >= floor for e in tw) or \
        any(("tw.rev." + p["code"], floor) not in have for p in panel)
    for b in boards if need else []:
        if deadline and time.time() > deadline:
            rep["problems"].append("{}: out of time this run".format(FEEDS[b][1]))
            continue
        url, label = FEEDS[b]
        try:
            rows = parse_feed(json.loads(fetch(url).decode("utf-8")))
        except Exception as ex:
            rep["problems"].append("{} not read ({})".format(label, ex))
            continue
        rep["read"] += 1
        for p in (p for p in panel if p["board"] == b):
            row = rows.get(p["code"])
            if not row or row["cur"] is None:
                continue
            if _norm(row["zh"]) != _norm(p["zh"]):
                rep["problems"].append("{} {}: {} names {!r}, the panel expects {!r}; not logged".format(
                    p["code"], p["name"], label, row["zh"], p["zh"]))
                continue
            e = tw_entry(p, row["period"], row, url, "feed", tday, backfill=row["period"] < ym(ry, rm))
            got = upsert(store, e, "feed", tday)
            if got in ("new", "corrected", "checked"):
                note(got, p, row["period"], None if got == "checked" else e)
    return rep


def backfill(store, months=24, today=None, log=print, pause=1.0):
    """One-off: fill the panel's history from the official monthly tables, oldest
    gaps included. Adds only what is missing; marks each entry backfill."""
    today = today or today_myt()
    tday = today.isoformat()
    panel = store.get("panel") or []
    have = {(e.get("series"), e.get("period")) for e in store.get("entries") or []}
    y, m = prev_month(date(*prev_month(today), 1))      # the month before the live one (taiwan() reads that)
    added, failed = 0, []
    for _ in range(months):
        per = ym(y, m)
        for b, part in tables(panel):
            missing = [p for p in panel if p["board"] == b and part_of(p) == part and ("tw.rev." + p["code"], per) not in have]
            if not missing:
                continue
            url = mops_url(b, y, m, part)
            try:
                rows = parse_mops(fetch(url), y, m)
            except Exception as ex:
                failed.append("{} {}: {}".format(BOARD[b], month_words(per), ex))
                continue
            for p in missing:
                row = rows.get(p["code"])
                if row and row["cur"] is not None and _norm(row["zh"]) == _norm(p["zh"]):
                    store.setdefault("entries", []).append(tw_entry(p, per, row, url, "mops", tday, backfill=True))
                    added += 1
            time.sleep(pause)
        y, m = prev_month(date(y, m, 1))
    log("backfill: {} reading(s) added over {} month(s){}".format(
        added, months, "; not read: " + "; ".join(failed) if failed else ""))
    return added, failed


# ---------------------------------------------------------------- what is due, what printed

def next_korea(today):
    """The next Korea chip-export print and what it covers."""
    if today.day < 11:
        return {"date": date(today.year, today.month, 11).isoformat(), "series": "kr.chips.10d", "period": ym(today.year, today.month)}
    if today.day < 21:
        return {"date": date(today.year, today.month, 21).isoformat(), "series": "kr.chips.20d", "period": ym(today.year, today.month)}
    nxt = date(today.year + (today.month == 12), today.month % 12 + 1, 1)
    return {"date": nxt.isoformat(), "series": "kr.chips.month", "period": ym(today.year, today.month)}


def due(store, today=None):
    """What should have printed by today. status: in / not out yet / late / check.
    agent=True means the digest looks for it and logs it with `tape.py add`."""
    today = today or today_myt()
    have = {(e.get("series"), e.get("period")) for e in store.get("entries") or []}
    out = []
    cm = ym(today.year, today.month)
    pm = ym(*prev_month(today))
    korea = []
    if today.day <= 10:
        korea.append(("kr.chips.month", pm, "released on the 1st, 09:00 Korea time (08:00 MYT)"))
    if 11 <= today.day <= 20:
        korea.append(("kr.chips.10d", cm, "released on the 11th, or the next working day"))
    if today.day >= 21:
        korea.append(("kr.chips.20d", cm, "released on the 21st, or the next working day"))
    for sid, per, when in korea:
        out.append({"series": sid, "period": per, "label": "{}, {}".format(FIXED[sid]["label"], month_words(per)),
                    "status": "in" if (sid, per) in have else "not out yet", "when": when, "agent": True})
    for p in store.get("panel") or []:
        sid = "tw.rev." + p["code"]
        status = "in" if (sid, pm) in have else "not out yet" if today.day <= 10 else "late"
        out.append({"series": sid, "period": pm, "label": "{} revenue, {}".format(p["name"], month_words(pm)),
                    "status": status, "when": "due by the 10th; read from the exchange table on every collector run", "agent": False})
    if today.weekday() == 0 or today.day <= 3 or today.day >= 28:
        out.append({"series": "dram.contract", "period": None, "label": "TrendForce DRAM and NAND contract price notes",
                    "status": "check", "when": "Monday mornings and month turns: trendforce.com/presscenter/news", "agent": True})
    return out


def recent(store, since, include_backfill=False):
    rows = [e for e in store.get("entries") or [] if (e.get("date") or "") >= since and (include_backfill or not e.get("backfill"))]
    return sorted(rows, key=lambda e: (e.get("date") or "", e.get("series")), reverse=True)


def line(e, store):
    info = series_info(e["series"], store) or {}
    bits = [fmt_value(e)]
    if e.get("yoy") is not None:
        bits.append("{} y/y".format(signed(e["yoy"])))
    if e.get("mom") is not None:
        bits.append("{} m/m".format(signed(e["mom"])))
    what = info.get("label", e["series"])
    if info.get("group") == "taiwan":
        what = "{} ({}) revenue".format(info["short"], info.get("role") or info.get("layer") or "panel")
    chk = " [checked by {}]".format(e["checked"]["by"]) if e.get("checked") else ""
    return "{} · {}, {}: {}{} {}".format(nice_date(e["date"]), what, month_words(e["period"]), ", ".join(bits), chk, e["source"])


# ---------------------------------------------------------------- for the page and the signals feed

def ordered_series(store):
    ids = ["kr.chips.10d", "kr.chips.20d", "kr.chips.month"]
    ids += ["tw.rev." + p["code"] for p in store.get("panel") or []]
    return ids + ["dram.contract", "nand.contract"]


def _point(e):
    keep = ("period", "date", "value", "yoy", "mom", "direction", "low", "high", "unit", "source", "note", "via", "backfill")
    pt = {k: e[k] for k in keep if e.get(k) is not None}
    if e.get("checked"):
        pt["checked"] = e["checked"].get("by")
    if e.get("revised"):
        pt["revised"] = [{"on": r.get("on"), "from": r.get("from")} for r in e["revised"]]
    return pt


def for_page(store, today=None, keep=25):
    """desk.js `tape`: every series with its recent points, the due list, the next Korea print."""
    today = today or today_myt()
    by = {}
    for e in store.get("entries") or []:
        by.setdefault(e.get("series"), []).append(e)
    series = []
    for sid in ordered_series(store):
        info = series_info(sid, store) or {}
        pts = sorted(by.get(sid, []), key=lambda e: e.get("period") or "")[-keep:]
        series.append(dict({k: v for k, v in info.items()}, id=sid, points=[_point(e) for e in pts]))
    return {"panel": [{k: p.get(k) for k in ("code", "name", "board", "layer", "role", "why")} for p in store.get("panel") or []],
            "approved": store.get("approved"), "series": series, "due": due(store, today), "next": next_korea(today),
            "lastRun": store.get("lastRun"), "problems": (store.get("problems") or [])[-3:]}


def latest(store):
    """signals.json `tape`: the newest reading of each series that has one."""
    out = []
    by = {}
    for e in store.get("entries") or []:
        by.setdefault(e.get("series"), []).append(e)
    for sid in ordered_series(store):
        rows = sorted(by.get(sid, []), key=lambda e: e.get("period") or "")
        if not rows:
            continue
        e, info = rows[-1], series_info(sid, store) or {}
        out.append({"series": sid, "label": info.get("label"), "group": info.get("group"), "layer": info.get("layer"),
                    "period": e["period"], "date": e.get("date"), "value": e.get("value"), "unit": e.get("unit"),
                    "yoy": e.get("yoy"), "mom": e.get("mom"), "direction": e.get("direction"), "low": e.get("low"),
                    "high": e.get("high"), "source": e.get("source"), "checked": bool(e.get("checked"))})
    return out


# ---------------------------------------------------------------- the collector's entry point

def run(state=None, dry=False, log=print):
    """Called by desk/collect.py on every run. Returns problem lines for the
    collector's own Telegram message (only after FAIL_ALERT_AFTER failed runs)."""
    store = load_json(TAPE, {})
    if not store.get("panel"):
        log("tape: no panel yet (desk/store/tape.json)")
        return []
    rep = taiwan(store, dry=dry, log=log, deadline=time.time() + BUDGET)
    fails = store.setdefault("fails", {})
    fails["taiwan"] = fails.get("taiwan", 0) + 1 if rep["problems"] and not rep["read"] else 0
    if rep["problems"]:
        store["problems"] = ((store.get("problems") or []) + [{"at": now_iso(), "text": t} for t in rep["problems"]])[-20:]
    store["lastRun"] = now_iso()
    bits = []
    for k, w in (("new", "new"), ("revised", "revised by the company"), ("corrected", "corrected by the feed"),
                 ("checked", "checked by the feed"), ("kept", "kept (feed-checked, table differs)")):
        if rep[k]:
            bits.append("{} {}: {}".format(len(rep[k]), w, "; ".join(rep[k][:6]) + (" ..." if len(rep[k]) > 6 else "")))
    log("tape: Taiwan {}{}".format(" | ".join(bits) or "nothing new", " | problems: " + "; ".join(rep["problems"]) if rep["problems"] else ""))
    if not dry:
        save_json(TAPE, store)
    if fails["taiwan"] == FAIL_ALERT_AFTER:
        return ["Taiwan revenue tables could not be read {} runs in a row ({}). Nothing is estimated; the "
                "exchanges' feed still lands mid-month.".format(fails["taiwan"], rep["problems"][0])]
    return []


# ---------------------------------------------------------------- command line

def cmd_add(a):
    store = load_json(TAPE, {})
    info = series_info(a.series, store)
    if not info:
        print("unknown series {!r}. Known: {}".format(a.series, ", ".join(ordered_series(store))))
        return 1
    e = {"series": a.series, "period": a.period, "date": a.date or today_myt().isoformat(), "value": a.value,
         "unit": a.unit or info.get("unit"), "yoy": a.yoy, "mom": a.mom, "direction": a.direction, "low": a.low,
         "high": a.high, "source": a.source, "via": a.via, "note": a.note}
    e = {k: v for k, v in e.items() if v is not None}
    bad = entry_problems(e, store)
    if bad:
        print("NOT logged:\n  " + "\n  ".join(bad))
        return 1
    old = next((x for x in store.get("entries") or [] if x.get("series") == a.series and x.get("period") == a.period), None)
    if old and not a.replace:
        print("already logged: " + line(old, store) + "\n(use --replace to correct it; the old figure is kept)")
        return 1
    if old:
        old.setdefault("revised", []).append({"on": today_myt().isoformat(), "from": old.get("value"),
                                              "source": old.get("source"), "by": a.via})
        for k in ("value", "yoy", "mom", "direction", "low", "high", "unit", "source", "note", "date"):
            old.pop(k, None)
        old.pop("checked", None)
        old.update(e)
    else:
        store.setdefault("entries", []).append(e)
    print(("would log: " if a.dry_run else "logged: ") + line(e, store))
    if not a.dry_run:
        save_json(TAPE, store)
    return 0


def main():
    ap = argparse.ArgumentParser(description="The tape: official factory numbers (information only, not tested yet)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("taiwan", help="read the Taiwan tables and feeds now")
    t.add_argument("--dry-run", action="store_true", help="read and print, save nothing")
    b = sub.add_parser("backfill", help="one-off history from the official monthly tables")
    b.add_argument("--months", type=int, default=24)
    b.add_argument("--dry-run", action="store_true")
    ad = sub.add_parser("add", help="log one sourced reading (Korea, TrendForce, or a missed Taiwan month)")
    ad.add_argument("--series", required=True)
    ad.add_argument("--period", required=True, help="YYYY-MM, or YYYYQn for a quarterly price forecast")
    ad.add_argument("--value", type=float)
    ad.add_argument("--unit")
    ad.add_argument("--yoy", type=float, help="%% change on a year ago, as published")
    ad.add_argument("--mom", type=float, help="%% change on the month before, as published")
    ad.add_argument("--direction", choices=DIRECTIONS)
    ad.add_argument("--low", type=float, help="low end of a published range")
    ad.add_argument("--high", type=float, help="high end of a published range")
    ad.add_argument("--source", required=True, help="the URL the figure was read from")
    ad.add_argument("--date", help="the day it printed (default today, MYT)")
    ad.add_argument("--note", help="what exactly it covers, in a few words")
    ad.add_argument("--via", default="digest", choices=("digest", "memo", "hand"))
    ad.add_argument("--replace", action="store_true", help="correct a reading already logged")
    ad.add_argument("--dry-run", action="store_true")
    sub.add_parser("due", help="what should have printed by today")
    s = sub.add_parser("show", help="the newest prints")
    s.add_argument("--days", type=int, default=14)
    s.add_argument("--all", action="store_true", help="include backfilled history")
    sub.add_parser("check", help="validate desk/store/tape.json")
    a = ap.parse_args()

    if a.cmd == "add":
        return cmd_add(a)
    store = load_json(TAPE, {})
    if a.cmd == "taiwan":
        rep = taiwan(store, dry=a.dry_run, deadline=time.time() + BUDGET * 2)
        for k in ("new", "revised", "corrected", "checked", "kept", "problems"):
            for x in rep[k]:
                print("{:10s} {}".format(k, x))
        if not any(rep[k] for k in ("new", "revised", "corrected", "checked", "kept", "problems")):
            print("nothing new")
        if not a.dry_run:
            store["lastRun"] = now_iso()
            save_json(TAPE, store)
        return 0
    if a.cmd == "backfill":
        backfill(store, months=a.months)
        if not a.dry_run:
            save_json(TAPE, store)
        return 0
    if a.cmd == "due":
        today = today_myt()
        rows = due(store, today)
        look = [r for r in rows if r["agent"] and r["status"] != "in"]
        print("Look for and log today (tape.py add, with the source URL):" if look else "Nothing for the digest to look up today.")
        for r in look:
            print("  - {} [{}] ({})".format(r["label"], r["status"], r["when"]))
        tw = [r for r in rows if r["series"].startswith("tw.rev.")]
        if tw:
            got = [r for r in tw if r["status"] == "in"]
            wait = [r["label"].split(" revenue")[0] for r in tw if r["status"] != "in"]
            print("Taiwan panel, {}: {} of {} in (automatic){}".format(
                month_words(tw[0]["period"]), len(got), len(tw),
                "; {}: {}".format("not out yet" if today.day <= 10 else "late, still not out", ", ".join(wait)) if wait else ""))
        k = next_korea(today)
        print("Next Korea print: {}, {} ({}).".format(nice_date(k["date"]), FIXED[k["series"]]["short"], month_words(k["period"])))
        return 0
    if a.cmd == "show":
        since = (today_myt() - timedelta(days=a.days)).isoformat()
        rows = recent(store, since, include_backfill=a.all)
        print("The tape since {} ({} print{}; information only, not tested yet)".format(nice_date(since), len(rows), "" if len(rows) == 1 else "s"))
        for e in rows:
            print("  - " + line(e, store))
        return 0
    if a.cmd == "check":
        bad = problems(store)
        n = len(store.get("entries") or [])
        print("tape.json: {} entr{}, {} panel name(s), {}".format(n, "y" if n == 1 else "ies", len(store.get("panel") or []),
                                                                   "OK" if not bad else "{} problem(s):\n  ".format(len(bad)) + "\n  ".join(bad)))
        return 1 if bad else 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
