#!/usr/bin/env python3
"""The desk's brain: turns levels and prices into one signal per name. Called
by desk/build.py; nothing here fetches.

    tide        is the market helping or hurting (SMH against its averages, and
                how many of the desk's names sit above their own 50-day)
    freeze      a daily close below a name's break line stops all buying on it
                until it closes back above, or a later memo re-argues the case
    rows        per name: state (frozen, trigger, exit step, zone), distance to
                the buy line, next dated event
    notices     what Telegram should be told once (freeze, thaw, triggers)
    voices      hedge chatter and roster health from the post store

No money lives here (since 5 Dec 2026). Balances, cash, share counts, cost and
position sizing belong to the separate portfolio dashboard, which reads the
desk's one-way feed desk/store/signals.json. Research support, not advice.
"""
import glob
import re
from datetime import date, datetime, timedelta, timezone

from alerts import money as fmt_price, zone_of
from common import POSTS_DIR, load_json
from support import swing

STATE_TEXT = {
    "frozen": "Frozen", "exit2": "Exit step 2", "exit1": "Exit step 1", "trigger": "Trigger hit", "add": "Add zone",
    "buy": "Buy zone", "wait": "Wait", "above": "No adding", "trim": "Trim zone", "watch": "Watch", "noprice": "No price",
}


# ---------------------------------------------------------------- tide

def _sma(c, n, i):
    return sum(c[i - n + 1:i + 1]) / n if i >= n - 1 else None


def tide_at(c, i):
    """SMH-only tide on day i of a close series: 'in', 'out', 'turning' or None."""
    if i < 210:
        return None
    m50, m50p, m200 = _sma(c, 50, i), _sma(c, 50, i - 10), _sma(c, 200, i)
    if c[i] > m200 and c[i] > m50 and m50 > m50p:
        return "in"
    if c[i] < m50 and m50 < m50p:
        return "out"
    return "turning"


def tide(data, tickers, bench="SMH"):
    bars = data.get(bench) or []
    c = [b[3] for b in bars]
    i = len(c) - 1
    base = tide_at(c, i)
    if base is None:
        return {"state": "unknown", "text": "Not enough {} history to judge the tide.".format(bench)}
    m50, m200 = _sma(c, 50, i), _sma(c, 200, i)
    counted, above = [], []
    for t in tickers:
        cc = [b[3] for b in data.get(t) or []]
        if len(cc) >= 50:
            counted.append(t)
            if cc[-1] > sum(cc[-50:]) / 50:
                above.append(t)
    share = len(above) / len(counted) if counted else None
    state = "turning" if base == "in" and share is not None and share < 0.5 else base
    text = "{} {:,.2f} is {:+.1f}% against its {} 50-day ({:,.2f}) and {:+.1f}% against its 200-day ({:,.2f}); {} of {} names sit above their own 50-day.".format(
        bench, c[i], (c[i] / m50 - 1) * 100, "rising" if m50 > _sma(c, 50, i - 10) else "falling", m50,
        (c[i] / m200 - 1) * 100, m200, len(above), len(counted))
    rule = {"in": "Tide in: the plan's steps run as written.",
            "turning": "Tide turning: steps run as written; no chasing.",
            "out": "Tide out: first step only on any name until it turns."}[state]
    return {"state": state, "bench": bench, "price": c[i], "asOf": bars[i][0].isoformat(), "ma50": round(m50, 2), "ma200": round(m200, 2),
            "above50": len(above), "counted": len(counted), "text": text, "rule": rule}


# ---------------------------------------------------------------- freeze + close-basis triggers

def last_close(data, t):
    bars = data.get(t) or []
    return (bars[-1][0].isoformat(), bars[-1][3]) if bars else (None, None)


def freeze_state(levels, data, prev):
    """{ticker: {since, close, line, source}}. Frozen on a daily close below the
    break line. Thaws on a close back above the frozen line by half a typical
    day's range, or when later levels carry a `reargued` note."""
    out = {}
    for t, lv in levels.items():
        d, close = last_close(data, t)
        was = (prev or {}).get(t)
        if close is None:
            if was:
                out[t] = was                      # no fresh close: keep the state, never guess
            continue
        sw = swing(data[t]) or 0.04
        if was and lv.get("breakBelow") is None:
            continue                              # no break line any more (the issue format keeps one only by choice): no freeze
        if was:
            reclaimed = close > was["line"] * (1 + sw / 2)
            reargued = bool(lv.get("reargued")) and lv.get("source") != was.get("source")
            if not (reclaimed or reargued):
                out[t] = was
            continue
        line = lv.get("breakBelow")
        if line is not None and close < line:
            out[t] = {"since": d, "close": close, "line": line, "source": lv.get("source")}
    return out


def close_triggers(levels, data):
    """Lines judged on the daily close only: a buy-above trigger and the
    operator's optional two exit steps. {ticker: [{kind, line, close, date}]}"""
    out = {}
    for t, lv in levels.items():
        d, close = last_close(data, t)
        if close is None:
            continue
        hits = []
        if lv.get("buyAbove") is not None and close > lv["buyAbove"]:
            hits.append({"kind": "trigger", "line": lv["buyAbove"], "close": close, "date": d})
        if lv.get("exit2") is not None and close < lv["exit2"]:
            hits.append({"kind": "exit2", "line": lv["exit2"], "close": close, "date": d})
        elif lv.get("exit1") is not None and close < lv["exit1"]:
            hits.append({"kind": "exit1", "line": lv["exit1"], "close": close, "date": d})
        if hits:
            out[t] = hits
    return out


# ---------------------------------------------------------------- lanes

def sleeve_map(book, memo):
    """ticker -> sleeve (fund, shot or core). The memo row's own `sleeve` wins
    over book.json's lists."""
    out = {t: s for s, ts in (book.get("sleeves") or {}).items() for t in ts}
    for a in (memo or {}).get("accumulate", []):
        if a.get("sleeve"):
            out[a["ticker"]] = a["sleeve"]
    return out


# ---------------------------------------------------------------- one row per name

def _next_date(a, calendar, today):
    cands = []
    for ms in a.get("milestones") or []:
        if ms.get("by") and ms["by"] >= today and ms.get("status", "pending") == "pending":
            cands.append((ms["by"], "Milestone: " + ms["what"]))
    ts = a.get("test") or {}
    if ts.get("by") and ts["by"] >= today:
        cands.append((ts["by"], "Test: " + ts["metric"]))
    for c in calendar:
        if c.get("ticker") == a.get("ticker") and c["date"] >= today:
            cands.append((c["date"], c["event"]))
    return dict(zip(("date", "text"), min(cands))) if cands else None


def rows(levels, quotes, data, frozen, triggers, memo, sleeves, watch=()):
    """One row per name with levels: its state, where the price sits against
    its lines and the next dated thing to watch. `watch` is the private
    watchlist (tickers only)."""
    today = date.today().isoformat()
    memo_rows = {a["ticker"]: a for a in (memo or {}).get("accumulate", [])}
    calendar = ((memo or {}).get("market") or {}).get("calendar", [])
    watch = set(watch)
    out = []
    for t, lv in levels.items():
        a = memo_rows.get(t, {"ticker": t})
        price = (quotes.get(t) or {}).get("price")
        price_from = "sheet"
        if price is None and data.get(t):                # no row on the sheet's main tab: fall back to the last daily close
            price, price_from = data[t][-1][3], "last close {}".format(data[t][-1][0].isoformat())
        ccy = lv.get("currency")
        sleeve = sleeves.get(t) or ("core" if lv.get("action") in ("accumulate", "watch") else None)
        sw = swing(data[t]) if data.get(t) else None
        hits = {h["kind"]: h for h in triggers.get(t, [])}
        fz = frozen.get(t)
        if price is None:
            state = "noprice"
        elif fz:
            state = "frozen"
        elif "exit2" in hits or "exit1" in hits:
            state = "exit2" if "exit2" in hits else "exit1"
        elif "trigger" in hits:
            state = "trigger"
        elif lv.get("action") == "watch":
            state = "watch"
        else:
            state = {"add": "add", "buy": "buy", "hold": "wait", "above": "above", "trim": "trim"}[zone_of(price, lv)]
        out.append({
            "ticker": t, "name": lv.get("name") or t, "action": lv.get("action"), "sleeve": sleeve, "onWatchlist": t in watch,
            "state": state, "stateText": STATE_TEXT[state], "price": price, "priceFrom": price_from, "currency": ccy,
            "distBuy": round((price / lv["buyBelow"] - 1) * 100, 1) if price and lv.get("buyBelow") else None,
            "swing": round(sw * 100, 1) if sw else None, "frozen": fz, "hits": list(hits.values()),
            "levels": {k: lv.get(k) for k in ("buyBelow", "addBelow", "stopAbove", "trimAbove", "breakBelow", "buyAbove", "exit1", "exit2", "buyBack")
                       if lv.get(k) is not None},
            "note": lv.get("note"), "source": lv.get("source"),
            "next": _next_date(a, calendar, today),
            "conviction": a.get("confidence"),
        })
    order = ["exit2", "exit1", "frozen", "trigger", "add", "buy", "wait", "above", "trim", "watch", "noprice"]
    out.sort(key=lambda r: (order.index(r["state"]), r["distBuy"] if r["distBuy"] is not None else 1e9))
    return out


# ---------------------------------------------------------------- telegram: notices + the decision sheet

def notices(plan_rows, prev_frozen, frozen, signals):
    """One line per thing Telegram should hear once. `key` makes it once-only."""
    out = []
    for r in plan_rows:
        t, name, c = r["ticker"], r["name"], r["currency"]
        fz = r["frozen"]
        if fz:
            out.append({"key": "frozen|{}|{}".format(t, fz["since"]), "date": fz["since"], "ticker": t,
                        "text": "{} closed at {} on {}, below its break line of {}. Buying on it is FROZEN until it closes back above, or the next memo re-argues the case.".format(
                            name, fmt_price(fz["close"], c), fz["since"], fmt_price(fz["line"], c))})
        for h in r["hits"]:
            if h["kind"] == "trigger":
                txt = "{} closed at {} on {}, above the trigger of {}. This is the plan's buy-on-strength step.".format(
                    name, fmt_price(h["close"], c), h["date"], fmt_price(h["line"], c))
            else:
                txt = "{} closed at {} on {}, below its exit step {} line of {}. The plan's rule: {}.".format(
                    name, fmt_price(h["close"], c), h["date"], h["kind"][-1], fmt_price(h["line"], c),
                    "sell half" if h["kind"] == "exit1" else "sell the rest")
            out.append({"key": "{}|{}|{}|{}".format(h["kind"], t, h["line"], h["date"]), "date": h["date"], "ticker": t, "text": txt})
    for t, was in (prev_frozen or {}).items():
        if t not in frozen:
            out.append({"key": "thaw|{}|{}".format(t, was["since"]), "date": date.today().isoformat(), "ticker": t,
                        "text": "{} is no longer frozen: it closed back above {} (or the memo re-argued it). Its buy lines are live again.".format(t, was["line"])})
    for s in signals or []:
        if s.get("tradable") and not s.get("blocked"):
            out.append({"key": "trade|{}|{}|{}".format(s["setup"], s["ticker"], s["date"]), "date": s["date"], "ticker": s["ticker"],
                        "text": "QUICK TRADE SETUP: {} on {} ({}). Reference entry {}, stop {}, target {} ({}:1). Record: {}% wins, {:+.2f}R average over {} past trades. Size it in your portfolio dashboard. Check the open: skip it if it opens past the stop or the target.".format(
                            s["label"], s["name"], s["date"], fmt_price(s["entry"], s["currency"]), fmt_price(s["stop"], s["currency"]),
                            fmt_price(s["target"], s["currency"]), s["rr"], s["winRate"], s["avgR"], s["n"])})
    return out


def decision_text(plan_rows, tide_now, signals, filed=None):
    """The decision sheet as plain text, for Telegram (weekly summary, daily
    digest). Prices and lines only: no amounts, no positions."""
    L = ["TODAY · {}".format(datetime.now(timezone(timedelta(hours=8))).strftime("%d %b %Y, %H:%M MYT"))]
    L.append("TIDE {}: {}".format(tide_now.get("state", "?").upper(), tide_now.get("rule", "")))
    for title, pick in (("NEEDS A LOOK", lambda r: r["state"] in ("exit2", "exit1", "frozen", "trigger", "add", "buy")),
                        ("WAITING", lambda r: r["state"] in ("wait", "above", "trim", "watch"))):
        sel = [r for r in plan_rows if pick(r)]
        if not sel:
            continue
        L.append("")
        L.append(title)
        for r in sel:
            line = "• {} {}: {}".format(r["name"].split(" (")[0], fmt_price(r["price"], r["currency"]), r["stateText"])
            if r["state"] in ("wait", "above") and r["distBuy"] is not None:
                line += ", {:+.1f}% above its buy line {}".format(r["distBuy"], fmt_price(r["levels"]["buyBelow"], r["currency"]))
            if r["next"]:
                line += " · next {}".format(r["next"]["date"])
            L.append(line)
    live = [s for s in signals or [] if s.get("tradable")]
    if live:
        L.append("")
        L.append("QUICK TRADES (paper until the record earns trust)")
        for s in live:
            L.append("• {} {}: entry about {}, stop {}, target {}{}".format(
                s["name"], s["label"], fmt_price(s["entry"], s["currency"]), fmt_price(s["stop"], s["currency"]),
                fmt_price(s["target"], s["currency"]), " (blocked: {})".format(s["blocked"]) if s.get("blocked") else ""))
    if filed is not None:
        L.append("")
        L.append("SEC FILINGS, LAST 7 DAYS (information only, not tested yet)")
        L.extend("• " + x["text"] for x in filed[:6]) if filed else L.append("• Nothing that crossed a line.")
        if len(filed) > 6:
            L.append("• and {} more on the Signals page".format(len(filed) - 6))
    L.append("")
    L.append("Sizing lives in your portfolio dashboard. Research support, not advice.")
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------- voices: chatter + roster health

HEDGE = re.compile(r"\bhedg|\bshort(ed|ing|s)?\b|\bputs?\b|rais(e|ed|ing) cash|de-?gross|de-?risk|\bSOXS\b|\bSQQQ\b", re.I)
CASHTAG = re.compile(r"\$([A-Za-z]{1,6}|\d{4,6})\b")


def _posts(since):
    out = []
    for f in sorted(glob.glob(str(POSTS_DIR / "posts-*.json"))):
        for p in load_json(f, []):
            if (p.get("postedAt") or p["collectedAt"]) >= since:
                out.append(p)
    return out


def chatter(roster, weeks=8):
    """Share of the roster's own posts each week that talk about hedges, shorts
    or raising cash. A rising line means the voices are getting defensive."""
    handles = {a["handle"].lower() for a in roster}
    start = (date.today() - timedelta(days=7 * weeks)).isoformat()
    by = {}
    for p in _posts(start):
        if p.get("repostedBy") or (p.get("author") or "").lower() not in handles:
            continue
        d = datetime.strptime((p.get("postedAt") or p["collectedAt"])[:10], "%Y-%m-%d").date()
        wk = (d - timedelta(days=d.weekday())).isoformat()
        b = by.setdefault(wk, [0, 0])
        b[0] += 1
        b[1] += bool(HEDGE.search(p.get("text") or ""))
    return [{"week": wk, "posts": n, "hedge": h, "share": round(100 * h / n, 1) if n else 0} for wk, (n, h) in sorted(by.items())]


def roster_health(roster, track, mine, days=31):
    """Per seat over the last month: volume, depth, posts on the desk's tracked
    names (`mine`: watchlist, lanes and plans), hedge talk and the scored
    record; plus the outside accounts the roster cites most. It suggests, the
    operator decides."""
    since = (date.today() - timedelta(days=days)).isoformat()
    posts = _posts(since)
    names = {a["handle"].lower(): a["handle"] for a in roster}
    mine = {m.split(".")[0].upper() for m in mine}
    tr = {a["handle"]: a for a in track or []}
    seats, cited = [], {}
    for low, h in names.items():
        own = [p for p in posts if (p.get("author") or "").lower() == low and not p.get("repostedBy") and not p.get("paid")]
        solo = [p for p in own if not p.get("replyTo")]
        lens = sorted(len(p.get("text") or "") for p in solo) or [0]
        on_mine = sum(1 for p in solo if {x.upper() for x in CASHTAG.findall(p.get("text") or "")} & mine)
        t = tr.get(h, {})
        seats.append({"handle": h, "posts": len(solo), "replies": len(own) - len(solo), "medianLen": lens[len(lens) // 2],
                      "longShare": round(100 * sum(1 for x in lens if x >= 600) / max(1, len(solo))),
                      "onTracked": on_mine, "hedgeTalk": sum(1 for p in solo if HEDGE.search(p.get("text") or "")),
                      "scored": t.get("scored"), "avgEdge": t.get("avgEdge"), "hitRate": t.get("hitRate")})
    for p in posts:
        src = None
        if p.get("repostedBy") and (p.get("author") or "").lower() not in names:
            src, by = p.get("author"), (p.get("repostedBy") or "").lower()
        elif (p.get("quote") or {}).get("author") and p["quote"]["author"].lower() not in names:
            src, by = p["quote"]["author"], (p.get("author") or "").lower()
        if src and by in names:
            c = cited.setdefault(src, {"n": 0, "by": set()})
            c["n"] += 1
            c["by"].add(names[by])
    top = sorted(cited.items(), key=lambda x: (-len(x[1]["by"]), -x[1]["n"]))[:10]
    return {"since": since, "seats": sorted(seats, key=lambda s: -s["onTracked"]),
            "cited": [{"handle": k, "times": v["n"], "bySeats": len(v["by"])} for k, v in top]}
