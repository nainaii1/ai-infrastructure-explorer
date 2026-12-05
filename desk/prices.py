#!/usr/bin/env python3
"""Snapshot prices from the operator's Google Sheet (GOOGLEFINANCE formulas,
public CSV export, no key). Two kinds of file:

    desk/store/prices/YYYY-MM-DD.json   the memo's snapshot. Written only by a
                                        memo run of this script, never by the
                                        collector, so the price a memo was
                                        written at stays what it was.
    desk/store/prices_latest.json       the newest prices. The collector
                                        replaces it every run (alerts, and the
                                        scorecard's "now" prices read it).

Prices are context for a dated memo and for marking the accumulate scorecard,
never stored in data.js. A ticker the sheet does not carry is listed as
missing, never guessed.

    python3 desk/prices.py            memo snapshot for today, print a summary
    python3 desk/prices.py --quiet    snapshot only
    python3 desk/prices.py --latest   newest prices only (the pre-open job); never
                                      touches a memo's dated snapshot
    python3 desk/prices.py --moves FROM [TO]
                                      true % moves between two dated snapshots (TO
                                      defaults to the newest). Use these in the weekly
                                      issue, never the sheet's Chg1W column, which is
                                      not a one-week change (audit, 5 Dec 2026).
    python3 desk/prices.py --check    re-run the data checks over every snapshot
    python3 desk/prices.py --clear TICKER "note"
                                      mark a flagged row as checked and fine

Data checks (since 5 Dec 2026): every fetch is compared with the previous one. A
changed symbol or currency marks the row "suspect" (the sheet switched listing,
as SOI and DRAM did in Nov 2026), and so does a move of 2.5x up or -70% in one
gap; a jump over 40% between refreshes, or 60% between weekly snapshots, with no
split on record marks it "check". Flags live
in desk/store/integrity.json; suspect rows are left out of every score until
cleared with --clear.
"""
import csv
import io
import sys
from datetime import date

from common import INTEGRITY, LATEST_PRICES, PRICES_DIR, ROOT, SITE, SPLITS, http_get, load_json, now_iso, save_json

SHEET_CSV = ("https://docs.google.com/spreadsheets/d/"
             "1Zeqqq01H1KiSvJnNArm0kr2rcn-F3FV8uxYjjX8mihA/export?format=csv")
FIELDS = {"Price": "price", "MarketCap": "marketCap", "Chg1W": "chg1w",
          "Chg1M": "chg1m", "Chg1MUSD": "chg1mUSD", "Chg1Y": "chg1y", "PE": "pe"}


def num(raw):
    s = (raw or "").strip().replace("$", "").replace(",", "").replace("%", "")
    if not s or s.upper() in ("#N/A", "N/A", "#ERROR!", "#REF!", "-", "—", "LOADING..."):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def snapshot():
    text = http_get(SHEET_CSV, timeout=30).decode("utf-8")
    rows = {}
    for r in csv.DictReader(io.StringIO(text)):
        t = (r.get("Ticker") or "").strip()
        if not t:
            continue
        rec = {"symbol": r.get("GoogleFinanceSymbol"), "currency": r.get("Currency") or None}
        for col, key in FIELDS.items():
            if col in r:
                rec[key] = num(r[col])
        if rec.get("price") is not None:
            rows[t] = rec
    return rows


def guide_tickers():
    import json
    raw = (SITE / "data.js").read_text(encoding="utf-8")
    d = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])
    return [c["ticker"] for c in d["companies"] if c.get("listed", True)]


def _fetch():
    return {"asOf": now_iso(), "source": "Google Sheet (GOOGLEFINANCE), public CSV export",
            "prices": snapshot()}


# ---------------------------------------------------------------- data checks

JUMP_FAST, JUMP_SLOW = 0.40, 0.60      # refreshes under 4 days apart / weekly snapshots


def _split_between(t, d1, d2):
    f = 1.0
    for day, ratio in SPLITS.get(t, []):
        if d1 < day <= d2:
            f *= ratio
    return f


def compare(prev, new):
    """Flags for rows that changed in a way a real price does not: a new
    symbol or currency (suspect), or a jump too big for the gap (check)."""
    flags = []
    p0, p1 = prev.get("prices", {}), new.get("prices", {})
    d0, d1 = (prev.get("asOf") or "")[:10], (new.get("asOf") or "")[:10]
    if not d0 or not d1:
        return flags
    from datetime import date as _d
    gap = (_d.fromisoformat(d1) - _d.fromisoformat(d0)).days
    lim = JUMP_FAST if gap < 4 else JUMP_SLOW
    for t, a in p0.items():
        b = p1.get(t)
        if not b:
            continue
        if a.get("symbol") and b.get("symbol") and a["symbol"] != b["symbol"]:
            flags.append({"ticker": t, "level": "suspect", "date": d1, "reason": "symbol changed from {} to {}".format(a["symbol"], b["symbol"]),
                          "prev": a.get("price"), "now": b.get("price")})
        elif a.get("currency") and b.get("currency") and a["currency"] != b["currency"]:
            flags.append({"ticker": t, "level": "suspect", "date": d1, "reason": "currency changed from {} to {}".format(a["currency"], b["currency"]),
                          "prev": a.get("price"), "now": b.get("price")})
        elif a.get("price") and b.get("price"):
            move = b["price"] * _split_between(t, d0, d1) / a["price"] - 1
            if move > 1.5 or move < -0.7:      # 2.5x up or -70% in one gap: almost always a listing problem
                flags.append({"ticker": t, "level": "suspect", "date": d1, "reason": "moved {:+.0f}% between {} and {}".format(100 * move, d0, d1),
                              "prev": a.get("price"), "now": b.get("price")})
            elif abs(move) > lim:
                flags.append({"ticker": t, "level": "check", "date": d1, "reason": "moved {:+.0f}% between {} and {}".format(100 * move, d0, d1),
                              "prev": a.get("price"), "now": b.get("price")})
    return flags


def record(flags, store=None):
    """Add new flags to integrity.json (one open entry per ticker and reason)."""
    store = store if store is not None else load_json(INTEGRITY, {"rows": {}})
    rows = store.setdefault("rows", {})
    added = []
    for f in flags:
        cur = rows.get(f["ticker"])
        if cur and cur.get("status") == "open":
            continue
        if cur and cur.get("status") == "cleared" and cur.get("reason") == f["reason"]:
            continue
        rows[f["ticker"]] = dict(f, status="open", first=f["date"])
        added.append(f)
    store["checked"] = now_iso()
    save_json(INTEGRITY, store)
    return added


def suspect():
    """Tickers whose price must not be trusted until cleared."""
    return {t for t, r in load_json(INTEGRITY, {"rows": {}}).get("rows", {}).items()
            if r.get("status") == "open" and r.get("level") == "suspect"}


def check_all():
    """Run the checks across every dated snapshot, oldest first."""
    files = sorted(PRICES_DIR.glob("2*.json"))
    flags = []
    for a, b in zip(files, files[1:]):
        prev, new = load_json(a, {}), load_json(b, {})
        prev.setdefault("asOf", a.stem)
        new.setdefault("asOf", b.stem)
        flags += compare(prev, new)
    return record(flags)


def clear(ticker, note):
    store = load_json(INTEGRITY, {"rows": {}})
    r = store.get("rows", {}).get(ticker)
    if not r:
        return False
    r.update(status="cleared", cleared=now_iso(), note=note)
    save_json(INTEGRITY, store)
    return True


def moves(frm, to=None):
    """True % moves between two dated snapshots: {ticker: pct}. Split-adjusted;
    suspect rows are left out."""
    files = {f.stem: f for f in PRICES_DIR.glob("2*.json")}
    to = to or max(files)
    if frm not in files or to not in files:
        raise SystemExit("no snapshot for {}".format(frm if frm not in files else to))
    a, b = load_json(files[frm], {}).get("prices", {}), load_json(files[to], {}).get("prices", {})
    bad = suspect()
    out = {}
    for t, x in a.items():
        y = b.get(t)
        if t in bad or not y or not x.get("price") or not y.get("price") or x.get("symbol") != y.get("symbol"):
            continue
        out[t] = round(100 * (y["price"] * _split_between(t, frm, to) / x["price"] - 1), 1)
    return out, frm, to


# ---------------------------------------------------------------- saving

def _checked(out):
    prev = load_json(LATEST_PRICES, {})
    if prev.get("prices"):
        for f in record(compare(prev, out)):
            print("DATA CHECK {}: {} {} ({} -> {})".format(f["level"].upper(), f["ticker"], f["reason"], f["prev"], f["now"]))
    return out


def save_latest():
    """Refresh the newest prices only. Used by the collector; never touches a
    memo snapshot. Returns the snapshot."""
    out = _checked(_fetch())
    save_json(LATEST_PRICES, out)
    return out


def save_snapshot():
    """The memo's snapshot: today's dated file (a second memo run the same day
    replaces it), and the newest prices too. Returns (snapshot, path)."""
    out = _checked(_fetch())
    path = PRICES_DIR / "{}.json".format(date.today().isoformat())
    save_json(path, out)
    save_json(LATEST_PRICES, out)
    return out, path


def main():
    a = sys.argv[1:]
    if "--moves" in a:
        i = a.index("--moves")
        rest = [x for x in a[i + 1:i + 3] if not x.startswith("--")]
        out, frm, to = moves(rest[0], rest[1] if len(rest) > 1 else None)
        print("true moves {} -> {} (split-adjusted, suspect rows left out)".format(frm, to))
        for t, v in sorted(out.items(), key=lambda kv: kv[1]):
            print("{:12} {:+7.1f}%".format(t, v))
        return 0
    if "--check" in a:
        added = check_all()
        rows = load_json(INTEGRITY, {"rows": {}})["rows"]
        print("{} new flags; open: {}".format(len(added), ", ".join("{} ({}: {})".format(t, r["level"], r["reason"])
              for t, r in rows.items() if r.get("status") == "open") or "none"))
        return 0
    if "--clear" in a:
        i = a.index("--clear")
        ok = clear(a[i + 1], " ".join(a[i + 2:]) or "checked")
        print("cleared" if ok else "no flag for {}".format(a[i + 1]))
        return 0 if ok else 1
    if "--latest" in sys.argv:
        print("refreshed {} prices (latest only)".format(len(save_latest()["prices"])))
        return 0
    out, path = save_snapshot()
    rows = out["prices"]
    if "--quiet" not in sys.argv:
        missing = [t for t in guide_tickers() if t not in rows]
        print("saved {} prices to {}".format(len(rows), path.relative_to(ROOT)))
        print("guide companies with no price in the sheet:", ", ".join(missing) or "none")
    return 0


if __name__ == "__main__":
    sys.exit(main())
