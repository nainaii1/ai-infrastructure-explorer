"""The public slice of the desk -> docs/desk-public.js (window.DESK_PUBLIC).

The repo is public, so this file is built from a WHITELIST: only the fields
named below leave the Mac. Never in it: the private watchlist, the operator's
own plans, any money, price zones, break lines, entry prices, subscriber posts.
Calls appear as % returns against the benchmark, never as prices. Watchlist
and plan names are left off the board, movers and calendar.

A sentence that looks private (a zone, a break line, a freeze, an amount in
RM, the pots, "your holding", the watchlist) is cut out of its paragraph, and build.py
prints it as a WARNING. build.py calls write_public(); the weekly memo
commits the file.
"""
import json
import re

from common import DESK, SITE, STORE, load_json, now_iso, watchlist

ISSUES = 8                       # how many past issues the public page carries

PRIVATE = re.compile(
    r"(?i:\bzones?\b|break[ -]?lines?|\bbuy below\b|\badd below\b|stop[- ]adding|\bRM ?\d|"
    r"\bpots?\b|\boperator\b|my book|\bthe book\b|\byour (?:holding|position|money|plan)s?\b|\bwatch ?list\b|"
    r"\bfrozen\b|\bfreeze\b|\bfirst steps?\b|t\.me/)|\bPAID\b|\bSCREENSHOT\b")
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])|;\s+")   # sentences, and clauses after a semicolon


def held_tickers(memo):
    """Watchlist and plan tickers: never shown on the public page."""
    h = set(watchlist())
    h |= {a["ticker"] for a in memo.get("accumulate", []) if a.get("action") in ("track", "holding", "plan")}
    book = load_json(STORE / "book.json", {})
    plans = book.get("plans") or []
    if isinstance(plans, dict):
        h |= set(plans)
    else:
        h |= {p.get("ticker") for p in plans if isinstance(p, dict) and p.get("ticker")}
    return h


class Gate:
    """Lets clean text through. A sentence that looks private (or names a
    private watchlist ticker) is cut out of its paragraph; a paragraph left
    with nothing is dropped. Keeps a list of every cut for build.py's WARNINGs."""
    def __init__(self, extra_tickers=None):
        self.dropped = []
        wl = [re.escape(t) for t in sorted(extra_tickers or []) if t and len(t) >= 3]
        self.wl_re = re.compile(r"(?<![A-Za-z0-9])(?:" + "|".join(wl) + r")(?![A-Za-z0-9])") if wl else None

    def clean(self, text, where):
        if not isinstance(text, str) or not text:
            return None
        parts = SENTENCE.split(text)
        keep = []
        for p in parts:
            if PRIVATE.search(p) or (self.wl_re and self.wl_re.search(p)):
                self.dropped.append("{}: {}".format(where, p[:100]))
            else:
                keep.append(p)
        if not keep:
            return None
        if len(keep) == len(parts):
            return text
        out = " ".join(k if k.rstrip()[-1:] in ".!?" else k.rstrip() + "." for k in keep)
        return out[0].upper() + out[1:]

    @staticmethod
    def url(u):
        return u if isinstance(u, str) and u.startswith("https://") and "t.me/" not in u else None

    def texts(self, items, where):
        return [t for t in (self.clean(x, where) for x in items or []) if t]


def issue(m, held, g):
    d = m["date"]
    mk = m.get("market") or {}
    c = g.clean
    board = []
    for b in m.get("board") or []:
        if b.get("ticker") in held:
            continue
        views = [{"handle": v.get("handle"), "stance": v.get("stance"), "note": c(v.get("note"), d + " board view"),
                  "url": g.url(v.get("url"))} for v in b.get("views") or []]
        board.append({"ticker": b["ticker"], "views": views, "read": c(b.get("read"), d + " board " + b["ticker"])})
    voices = []
    for v in m.get("voices") or []:
        ch = v.get("change") if isinstance(v.get("change"), dict) else None
        ct = c(ch.get("text"), d + " voice change") if ch else None
        voices.append({"handle": v.get("handle"), "doing": v.get("doing"), "note": c(v.get("note"), d + " voice"),
                       "change": {"date": ch.get("date"), "text": ct} if ct else None, "url": g.url(v.get("url"))})
    movers = [{"ticker": x.get("ticker"), "chg1w": x.get("chg1w"), "why": c(x.get("why"), d + " mover"),
               "source": g.url(x.get("source"))} for x in mk.get("movers") or [] if x.get("ticker") not in held]
    posn = [{"text": t, "source": g.url(x.get("source"))} for x in mk.get("positioning") or []
            for t in [c(x.get("text"), d + " positioning")] if t]
    cal = [{"date": x.get("date"), "ticker": x.get("ticker"), "event": t, "source": g.url(x.get("source"))}
           for x in mk.get("calendar") or [] if x.get("ticker") not in held
           for t in [c(x.get("event"), d + " calendar")] if t]
    pic = m.get("picture") or {}
    return {"date": d, "window": m.get("window"), "headline": c(m.get("headline"), d + " headline"),
            "now": g.texts(pic.get("now"), d + " picture"), "next": g.texts(pic.get("next"), d + " picture next"),
            "board": board, "voices": voices,
            "market": {"summary": g.texts(mk.get("summary"), d + " market"), "movers": movers,
                       "positioning": posn, "calendar": cal},
            "pushback": g.texts(m.get("pushback"), d + " pushback")}


def write_public(memos, marked_calls, track, bench, prices_as_of):
    """Write desk-public.js; return the list of cut sentences (for WARNINGs)."""
    if not memos:
        return []
    held = held_tickers(memos[0])
    g = Gate(extra_tickers=set(watchlist()))
    record = [{"ticker": c["ticker"], "name": c.get("name"), "opened": c["opened"],
               "closed": (c.get("closed") or {}).get("date"), "ret": c.get("ret"), "benchRet": c.get("benchRet"),
               "split": bool(c.get("refAdj"))}
              for c in marked_calls if c.get("ret") is not None and c.get("benchRet") is not None]
    analysts = [{"handle": a["handle"], "name": a.get("name"), "calls": a.get("calls"), "scored": a.get("scored"),
                 "avgEdge": a.get("avgEdge"), "hitRate": a.get("hitRate")}
                for a in track if a.get("calls")]
    out = {"built": now_iso(), "pricesAsOf": prices_as_of, "bench": bench,
           "issues": [issue(m, held, g) for m in memos[:ISSUES]],
           "record": record, "analysts": analysts}
    (SITE / "desk-public.js").write_text(
        "// Generated by desk/build.py (desk/public.py): the public slice of the desk.\n"
        "// Leaves out the watchlist, plans, levels and money. Do not edit by hand.\n"
        "window.DESK_PUBLIC = " + json.dumps(out, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8")
    return g.dropped
