#!/usr/bin/env python3
"""Dilution and insider radar from SEC EDGAR (Round 3, Phase 2, 5 Dec 2026).

For every US-filing name the desk follows (the watchlist, the latest memo's
rows, its hunt list), read the company's free EDGAR feed
(data.sec.gov/submissions/CIK##########.json) and sort each new filing:

  sale      S-1, S-3, S-3ASR, F-1, F-3, F-3ASR, 424B1-424B5, 424B7, FWP,
            8-K item 3.02                               Telegram, once
  insider   Form 4 open-market buys (P) and sales (S), Form 144 planned sales
                                                        Telegram at the USD lines
  holder    Schedule 13D / 13G and amendments           the next daily digest
  late      NT 10-Q, NT 10-K, NT 20-F                   Telegram, once
  periodic  8-K item 2.02, 10-Q, 10-K, 20-F, 40-F, 6-K  logged only

A prospectus (424B, FWP) is opened to see what it sells: new shares,
convertible notes (can become shares), plain debt (logged, no alert) or not
clear (alerted, "open it"). Form 4 counts only codes P and S (grants, option
exercises, tax withholding and gifts are not market trades). A document that
cannot be read is logged as "not read": a number is never guessed.

Information only (Rule 9): nothing here freezes a name or moves a line, and
the page says "not tested yet".

The SEC asks automated readers to name themselves and give a contact:
SEC_CONTACT in desk/.env (an email; no SEC account). Without it the run skips
with a one-line reminder. The first sight of a name backfills 12 months
silently (no Telegram flood). Insider documents are read a batch per run,
newest first, so the backfill finishes over a few runs.

Private: the ticker -> CIK map, seen filings and settings live in
desk/store/filings.json (gitignored). Nothing here names a ticker.

    python3 desk/filings.py --dry-run             read SEC, print what would be sent, save nothing
    python3 desk/filings.py --dry-run --inject T:424B5   add one fake new filing for T (test)
    python3 desk/filings.py --no-send             read and save, print drafts, send nothing
    python3 desk/filings.py                       read, save, send (the collector calls run())
    python3 desk/filings.py --recent 24           logged filings of the last 24 hours (digest)
    python3 desk/filings.py --since 2026-11-28    logged filings since a date (memo)
"""
import argparse
import copy
import glob
import gzip
import html
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone

from common import DESK, SSL_CTX, STATE_FILE, STORE, Telegram, load_env, load_json, now_iso, save_json, watchlist

FILINGS = STORE / "filings.json"
SUBMISSIONS = "https://data.sec.gov/submissions/CIK{:010d}.json"
TICKERS = "https://www.sec.gov/files/company_tickers.json"
DOC = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{doc}"
INDEX = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{dashed}-index.htm"
COMPANY = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik:010d}&owner=include&count=40"

DEFAULTS = {
    "sellUSD": 250000,        # an insider sale or Form 144 at or above this alerts
    "buyUSD": 100000,         # an open-market buy at or above this alerts
    "readsPerRun": 80,        # documents opened per run (insider forms, prospectus covers)
    "secondsPerRun": 90,      # whole-run budget; the collector stops any step at 180 seconds
    "backfillDays": 365,
    "secTicker": {},          # desk ticker -> the ticker its SEC filer uses, when they differ (private)
}
PAUSE = 0.15                  # the SEC asks for no more than 10 requests a second
TRIES = 3                     # a document that fails this often is logged "not read"
TICKERMAP_DAYS = 30
NOTE = "Information only, not tested yet."

REGISTRATION = {"S-1", "S-3", "S-3ASR", "F-1", "F-3", "F-3ASR"}
PROSPECTUS = {"424B1", "424B2", "424B3", "424B4", "424B5", "FWP"}
RESALE = {"424B7"}
HOLDER = {"SC 13D", "SC 13G", "SCHEDULE 13D", "SCHEDULE 13G"}
LATE = {"NT 10-Q", "NT 10-K", "NT 20-F"}
PERIODIC = {"10-Q", "10-K", "20-F", "40-F", "6-K"}
INSIDER = {"4", "144"}


# ---------------------------------------------------------------- small helpers

def today_myt():
    return datetime.now(timezone(timedelta(hours=8))).date()


def nice_date(iso):
    try:
        return date.fromisoformat(iso[:10]).strftime("%-d %b %Y")
    except (TypeError, ValueError):
        return str(iso)


def usd(v):
    if v is None:
        return "an amount not given"
    if v >= 1e9:
        return "${:.2f}bn".format(v / 1e9)
    if v >= 1e6:
        return "${:.2f}m".format(v / 1e6)
    if v >= 1e3:
        return "${:,.0f}k".format(v / 1e3)
    return "${:,.0f}".format(v)


def num(s):
    try:
        x = float(str(s).replace(",", "").strip())
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


def truthy(s):
    return str(s or "").strip().lower() in ("1", "true", "y", "yes")


def base_form(form):
    """'S-3/A' -> ('S-3', True); 'SC 13G/A' -> ('SC 13G', True)."""
    f = (form or "").strip().upper()
    return (f[:-2], True) if f.endswith("/A") else (f, False)


def classify(form, items=""):
    f, _ = base_form(form)
    if f in REGISTRATION or f in PROSPECTUS or f in RESALE:
        return "sale"
    if f == "8-K":
        its = {i.strip() for i in (items or "").split(",")}
        if "3.02" in its:
            return "sale"
        if "2.02" in its:
            return "periodic"
        return None
    if f in INSIDER:
        return "insider"
    if f in HOLDER:
        return "holder"
    if f in LATE:
        return "late"
    if f in PERIODIC:
        return "periodic"
    return None


# ---------------------------------------------------------------- names: is this the same company?

STOP = {"inc", "corp", "corporation", "co", "company", "ltd", "limited", "plc", "nv", "sa", "ag", "se", "group",
        "holding", "holdings", "the", "of", "and", "technology", "technologies", "tech", "line", "class", "adr"}
ACRO_DROP = {"inc", "corp", "corporation", "ltd", "limited", "plc", "nv", "sa", "ag", "se", "the", "of", "and"}


def _words(s, drop):
    return [w for w in re.findall(r"[a-z0-9]+", (s or "").lower()) if w not in drop]


def same_company(desk_name, sec_name):
    """True when the desk's name and the SEC's name are the same company: every
    word of a short desk name appears in the SEC name (one may be missing from
    a name of three or more words), or the desk name is the SEC name's
    initials (a short form such as "ABCD" for "Alpha Beta Chip Devices Co").
    Legal suffixes and words like "group" do not count."""
    main = (desk_name or "").split(" (")[0]
    d, s = _words(main, STOP), set(_words(sec_name, STOP))
    if not d:
        return False
    if d[0] in s and sum(w in s for w in d) >= (len(d) if len(d) <= 2 else len(d) - 1):
        return True
    compact = re.sub(r"[^a-z0-9]", "", main.lower())
    acro = "".join(w[0] for w in _words(sec_name, ACRO_DROP))
    return len(compact) >= 3 and acro.startswith(compact)


# ---------------------------------------------------------------- SEC access

class SEC:
    """Polite reader: names itself with the operator's contact, pauses between
    requests, and stops opening documents after a refusal."""

    def __init__(self, contact):
        self.ua = "ai-supply-desk/1.0 (personal research script; {})".format(contact)
        self.last = 0.0
        self.calls = 0
        self.refused = False

    def get(self, url, limit=None):
        """The body, or its first `limit` bytes (a prospectus cover; sent plain so it can be cut)."""
        wait = PAUSE - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        headers = {"User-Agent": self.ua}
        if limit is None:
            headers["Accept-Encoding"] = "gzip"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=10, context=SSL_CTX) as r:
                raw = r.read() if limit is None else r.read(limit)
                gz = r.headers.get("Content-Encoding") == "gzip"
        finally:
            self.last = time.time()
            self.calls += 1
        return gzip.decompress(raw) if gz else raw

    def json(self, url):
        return json.loads(self.get(url).decode("utf-8"))


# ---------------------------------------------------------------- who to watch

def latest_memo():
    files = sorted(glob.glob(str(DESK / "memos" / "????-??-??.json")))
    return load_json(files[-1], {}) if files else {}


def universe():
    """Every name the desk follows: {ticker: {name, sleeve, currency}}."""
    memo = latest_memo()
    out = {}
    for a in memo.get("accumulate") or []:
        out[a["ticker"]] = {"name": a.get("name") or a["ticker"], "sleeve": a.get("sleeve"),
                            "currency": (a.get("levels") or {}).get("currency")}
    for h in memo.get("hunt") or []:
        out.setdefault(h["ticker"], {"name": h.get("name") or h["ticker"], "sleeve": None, "currency": None})
    for t in watchlist():
        out.setdefault(t, {"name": None, "sleeve": None, "currency": None})
    book = load_json(STORE / "book.json", {})
    for t, p in (book.get("plans") or {}).items():
        out.setdefault(t, {"name": p.get("name") or t, "sleeve": "fund", "currency": p.get("currency")})
    return out


def ticker_map(sec, store, wanted, log):
    """{ticker: [cik, title] or None} for the tickers we need, from the SEC's
    company_tickers.json, cached for a month (or until a new ticker appears)."""
    cache = store.setdefault("tickerMap", {})
    fresh = store.get("tickerMapAt", "") >= (today_myt() - timedelta(days=TICKERMAP_DAYS)).isoformat()
    if fresh and all(t in cache for t in wanted):
        return cache
    rows = sec.json(TICKERS).values()
    full = {r["ticker"].upper(): [int(r["cik_str"]), r["title"]] for r in rows}
    for t in wanted:
        cache[t] = full.get(t.upper())
    store["tickerMapAt"] = today_myt().isoformat()
    log("filings: SEC ticker list read ({} tickers on file)".format(len(full)))
    return cache


def resolve(names, store, sec, log):
    """Decide, per desk ticker, whether the SEC covers it and with which CIK.
    Non-US lines and funds are marked covered: false with the reason."""
    S = store["settings"]
    book = load_json(STORE / "book.json", {})
    alias_back = {}
    for dash, desk in (book.get("aliases") or {}).items():
        alias_back.setdefault(desk, []).append(dash)
    plan = {}
    for t, info in names.items():
        over = (S.get("secTicker") or {}).get(t)
        if info.get("sleeve") == "fund":
            plan[t] = {"covered": False, "why": "fund (ETF): no company filings to watch"}
        elif not over and (re.search(r"\.[A-Z]{1,3}$", t) or (info.get("currency") and info["currency"] != "USD")):
            plan[t] = {"covered": False, "why": "non-US: no SEC filings"}
        elif not info.get("name"):
            plan[t] = {"covered": False, "why": "no company name on the desk to check the SEC filer against"}
        else:
            plan[t] = {"candidates": [over] if over else [t] + alias_back.get(t, [])}
    wanted = sorted({c for p in plan.values() for c in p.get("candidates", [])})
    known = store.setdefault("names", {})
    if wanted:
        try:
            tmap = ticker_map(sec, store, wanted, log)
        except Exception as ex:                      # keep last run's picture for names already resolved
            log("filings: SEC ticker list not read ({})".format(ex))
            tmap = None
    for t, p in plan.items():
        old = known.get(t) or {}
        if "candidates" not in p:
            known[t] = dict(p, checked=now_iso())
            continue
        if tmap is None:
            if not old:
                known[t] = {"covered": False, "why": "SEC ticker list not read yet", "checked": now_iso()}
            continue
        hit, why = None, "no SEC filer found under {}".format(" or ".join(p["candidates"]))
        for c in p["candidates"]:
            row = tmap.get(c)
            if not row:
                continue
            if same_company(names[t]["name"], row[1]):
                hit = (c, row)
                break
            why = "the SEC's {} is {}, not {}".format(c, row[1], names[t]["name"].split(" (")[0])
        if hit:
            keep = {k: old[k] for k in ("since", "lastFeed") if k in old and old.get("cik") == hit[1][0]}
            known[t] = dict(keep, covered=True, cik=hit[1][0], secTicker=hit[0], secName=hit[1][1], checked=now_iso())
        else:
            known[t] = {"covered": False, "why": why, "checked": now_iso()}
    for t, n in known.items():
        if t in names:
            n["name"] = names[t].get("name") or t
    for t in list(known):
        if t not in names:
            del known[t]
    return known


# ---------------------------------------------------------------- reading documents

def _strip_ns(root):
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    return root


def read_form4(raw, cik):
    """Open-market buys (P) and sales (S) in a Form 4. Returns None when the
    document cannot be read, or a dict (buy/sell may be None)."""
    root = _strip_ns(ET.fromstring(raw))
    if root.tag != "ownershipDocument":
        return None
    issuer = num(root.findtext("issuer/issuerCik"))
    if issuer is not None and int(issuer) != int(cik):
        return {"skip": "not this company's own shares", "buy": None, "sell": None}
    owners = root.findall("reportingOwner")
    who = (owners[0].findtext("reportingOwnerId/rptOwnerName") or "").strip() if owners else ""
    if len(owners) > 1:
        who += " and {} other{}".format(len(owners) - 1, "s" if len(owners) > 2 else "")
    role = ""
    if owners:
        rel = owners[0].find("reportingOwnerRelationship")
        if rel is not None:
            title = (rel.findtext("officerTitle") or "").strip()
            if truthy(rel.findtext("isOfficer")) or title:
                role = title if title and "remark" not in title.lower() else "officer"
            elif truthy(rel.findtext("isDirector")):
                role = "director"
            elif truthy(rel.findtext("isTenPercentOwner")):
                role = "10% owner"
            elif truthy(rel.findtext("isOther")):
                role = "insider"
    out = {"who": who, "role": role, "plan10b5": truthy(root.findtext("aff10b5One")), "buy": None, "sell": None}
    for code, key in (("P", "buy"), ("S", "sell")):
        txs = [t for t in root.iter("nonDerivativeTransaction") if (t.findtext("transactionCoding/transactionCode") or "").strip() == code]
        if not txs:
            continue
        shares, value, dates = 0.0, 0.0, []
        for t in txs:
            sh = num(t.findtext("transactionAmounts/transactionShares/value"))
            pr = num(t.findtext("transactionAmounts/transactionPricePerShare/value"))
            shares = shares + sh if (sh is not None and shares is not None) else None
            value = value + sh * pr if (value is not None and sh is not None and pr is not None and pr > 0) else None
            d = (t.findtext("transactionDate/value") or "").strip()[:10]
            if d:
                dates.append(d)
        out[key] = {"shares": shares, "valueUSD": round(value) if value is not None else None,
                    "from": min(dates) if dates else None, "to": max(dates) if dates else None, "lines": len(txs)}
    return out


def read_144(raw):
    """A Form 144 notice of a planned sale: who, and the market value named."""
    root = _strip_ns(ET.fromstring(raw))
    vals = [num(e.text) for e in root.iter("aggregateMarketValue")]
    if not vals or any(v is None for v in vals):
        return None
    first = lambda tag: next(((e.text or "").strip() for e in root.iter(tag) if (e.text or "").strip()), "")
    units = [num(e.text) for e in root.iter("noOfUnitsSold")]
    sale = first("approxSaleDate")
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})$", sale)          # the form writes MM/DD/YYYY
    return {"who": first("nameOfPersonForWhoseAccountTheSecuritiesAreToBeSold"), "role": first("relationshipToIssuer").lower(),
            "valueUSD": round(sum(vals)), "shares": sum(units) if units and None not in units else None,
            "saleDate": "{}-{:0>2}-{:0>2}".format(m.group(3), m.group(1), m.group(2)) if m else sale}


def doc_text(raw):
    s = raw.decode("utf-8", "replace")
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", s)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


SHARES_RE = re.compile(r"common stock|ordinary shares|american depositary shares|common shares|class a shares|\bunits\b", re.I)
CONVERT_RE = re.compile(r"convertible (senior |subordinated )?(notes|debentures|preferred)|exchangeable (senior )?notes", re.I)
DEBT_RE = re.compile(r"\d[\d.,/ ]*% (senior |subordinated |fixed[- ]rate )*(notes|debentures|bonds)\b|notes due (19|20)\d\d|floating rate notes|medium-term notes", re.I)


def offering_kind(text):
    """What a prospectus cover sells, from its own words. Plain debt only when
    the cover names notes and no shares; anything mixed is 'unclear'."""
    head = text[:8000]
    if CONVERT_RE.search(head):
        return "convertible"
    debt, shares = DEBT_RE.search(head), SHARES_RE.search(head)
    if debt and not shares:
        return "debt"
    if shares and not debt:
        return "shares"
    return "unclear"


def doc_url(cik, acc, doc):
    leaf = doc.split("/")[-1] if doc.split("/")[0].lower().startswith("xsl") else doc   # Form 4/144: the raw XML, not the styled copy
    return DOC.format(cik=int(cik), acc=acc.replace("-", ""), doc=leaf)


def needs_read(f):
    if f.get("read") is not None or f.get("tries", 0) >= TRIES or f.get("amended"):
        return False
    return f["cls"] == "insider" or (f["cls"] == "sale" and f["base"] in PROSPECTUS)


def read_doc(sec, f, cik):
    raw = sec.get(doc_url(cik, f["acc"], f["doc"]), limit=None if f["cls"] == "insider" else 250_000)
    if f["base"] == "4":
        return read_form4(raw, cik)
    if f["base"] == "144":
        return read_144(raw)
    return {"kind": offering_kind(doc_text(raw))}


# ---------------------------------------------------------------- the words

KIND_TEXT = {
    "shares": "looks like new shares",
    "convertible": "convertible notes: can become shares",
    "debt": "debt notes, not new shares",
    "unclear": "kind not clear from the cover: open it",
    None: "not read: open it",
}


def describe(f, names):
    """One plain line for a filing: used in alerts, the digest, the memo reading and the page."""
    n = names.get(f["t"]) or {}
    who = "{} ({})".format(f["t"], (n.get("name") or n.get("secName") or f["t"]).split(" (")[0])
    d = nice_date(f["date"])
    am = " (amendment)" if f.get("amended") else ""
    r = f.get("read") or {}
    if f["cls"] == "sale":
        if f["base"] == "8-K":
            return "{}: unregistered share sale reported on {} (8-K item 3.02){}.".format(who, d, am)
        if f["base"] in RESALE:
            return "{}: resale prospectus filed {} (424B7): existing holders selling shares, not new ones{}.".format(who, d, am)
        if f["base"] in REGISTRATION:
            return "{}: registration filed {} ({}): lets it, or its holders, sell shares later{}.".format(who, d, f["form"], am)
        return "{}: offering filed {} ({}, {}){}.".format(who, d, f["form"], KIND_TEXT.get(r.get("kind")), am)
    if f["cls"] == "insider":
        if f.get("read") is None:
            return "{}: insider filing {} ({}), not read{}.".format(who, d, f["form"], am)
        if r.get("skip"):
            return "{}: Form 4 on {} about another company's shares (the company is the holder).".format(who, d)
        person = "{}{}".format(r.get("role") + " " if r.get("role") else "", r.get("who") or "an insider").strip()
        if f["base"] == "144":
            return "{}: {} filed to sell up to {} of shares (Form 144 notice {}{}){}.".format(
                who, person, usd(r.get("valueUSD")), d, ", sale around " + nice_date(r["saleDate"]) if r.get("saleDate") else "", am)
        bits = []
        for key, verb in (("buy", "bought"), ("sell", "sold")):
            x = r.get(key)
            if x:
                span = "on " + nice_date(x["from"]) if x["from"] == x["to"] else "between {} and {}".format(nice_date(x["from"]), nice_date(x["to"]))
                bits.append("{} {:,.0f} shares for {} on the open market {}".format(
                    verb, x["shares"] or 0, "about " + usd(x["valueUSD"]) if x["valueUSD"] is not None else "an amount not given", span))
        if not bits:
            return "{}: Form 4 on {}: grants, option exercises or tax shares only, no market trade.".format(who, d)
        plan = " under a pre-set 10b5-1 trading plan" if r.get("plan10b5") and r.get("sell") else ""
        return "{}: {} {}{} (Form 4 filed {}){}.".format(who, person, " and ".join(bits), plan, d, am)
    if f["cls"] == "holder":
        return "{}: major-holder filing {} ({}): a 5%+ holder reported its stake.".format(who, d, f["form"])
    if f["cls"] == "late":
        return "{}: late-filing notice {} ({}): its periodic report is late.".format(who, d, f["form"])
    return "{}: {} filed {}.".format(who, f["form"], d)


def decide(f, S):
    """'yes' (alert now), 'no' (log only) or None (wait: the document is not read yet)."""
    if f.get("backfill") or f.get("amended"):
        return "no"
    if f["cls"] in ("late",):
        return "yes"
    if f["cls"] == "sale":
        if f["base"] not in PROSPECTUS:
            return "yes"
        if f.get("read") is None:
            return None if f.get("tries", 0) < TRIES else "yes"
        return "no" if f["read"].get("kind") == "debt" else "yes"
    if f["cls"] == "insider":
        r = f.get("read")
        if r is None:
            return None if f.get("tries", 0) < TRIES else "no"
        if f["base"] == "144":
            return "yes" if (r.get("valueUSD") or 0) >= S["sellUSD"] else "no"
        b, s = r.get("buy") or {}, r.get("sell") or {}
        return "yes" if (b.get("valueUSD") or 0) >= S["buyUSD"] or (s.get("valueUSD") or 0) >= S["sellUSD"] else "no"
    return "no"


# ---------------------------------------------------------------- the run

def settings(store):
    S = dict(DEFAULTS)
    S.update(store.get("settings") or {})
    store["settings"] = S
    return S


def run(tg=None, state=None, dry=False, send=True, inject=None, log=print):
    """Read EDGAR for every covered name, log new filings, send one Telegram
    message with the ones that cross a line. Returns the alert lines."""
    contact = (load_env().get("SEC_CONTACT") or "").strip()
    if not contact:
        log("filings: skipped. Add a line SEC_CONTACT=<your email> to desk/.env: the SEC asks automated readers "
            "for a contact (no SEC account needed).")
        return []
    started = time.time()
    store = load_json(FILINGS, {})
    store = copy.deepcopy(store) if dry else store
    S = settings(store)
    sec = SEC(contact)
    names = universe()
    known = resolve(names, store, sec, log)
    F = store.setdefault("filings", {})
    today = today_myt()
    cutoff = (today - timedelta(days=S["backfillDays"])).isoformat()
    problems = []

    deadline = started + S["secondsPerRun"]
    order = sorted((t for t, n in known.items() if n.get("covered")), key=lambda t: known[t].get("lastFeed") or "")
    for i, t in enumerate(order):                    # least recently read first, so a slow day rotates fairly
        n = known[t]
        if time.time() > deadline - 15:
            problems.append("time budget reached: {} name(s) wait for the next run".format(len(order) - i))
            break
        first = not n.get("since")
        try:
            feed = sec.json(SUBMISSIONS.format(int(n["cik"])))
        except Exception as ex:
            problems.append("{}: SEC feed not read ({})".format(t, ex))
            continue
        if not same_company(names[t]["name"], feed.get("name", "")):
            n.update(covered=False, why="the SEC filer {} does not match {}".format(feed.get("name"), names[t]["name"]))
            continue
        r = feed.get("filings", {}).get("recent", {})
        rows = [dict(zip(r.keys(), v)) for v in zip(*r.values())] if r else []
        for x in rows:
            if x.get("filingDate", "") < cutoff:
                continue
            cls = classify(x.get("form"), x.get("items"))
            if not cls or x["accessionNumber"] in F:
                continue
            base, amended = base_form(x["form"])
            F[x["accessionNumber"]] = {
                "t": t, "acc": x["accessionNumber"], "form": x["form"], "base": base, "amended": amended,
                "date": x["filingDate"], "cls": cls, "doc": x.get("primaryDocument") or "", "items": x.get("items") or "",
                "url": INDEX.format(cik=int(n["cik"]), acc=x["accessionNumber"].replace("-", ""), dashed=x["accessionNumber"]),
                "backfill": first, "read": None, "tries": 0, "alert": None, "seen": now_iso()}
        if first:
            n["since"] = today.isoformat()
        n["lastFeed"] = now_iso()

    if inject:                                       # test only (dry run): one fake new filing
        t, form = inject.split(":", 1)
        n = known.get(t) or {}
        acc = "0000000000-00-{:06d}".format(len(F))
        base, amended = base_form(form)
        F[acc] = {"t": t, "acc": acc, "form": form, "base": base, "amended": amended, "date": today.isoformat(),
                  "cls": classify(form, "3.02" if form == "8-K" else ""), "doc": "fake.htm", "items": "",
                  "url": INDEX.format(cik=int(n.get("cik") or 0), acc=acc.replace("-", ""), dashed=acc),
                  "backfill": False, "read": None, "tries": TRIES, "alert": None, "seen": now_iso(), "fake": True}

    # open documents: new filings first, then the backfill, newest first
    todo = sorted((f for f in F.values() if needs_read(f) and not f.get("fake")), key=lambda f: f["date"], reverse=True)
    todo.sort(key=lambda f: (bool(f.get("backfill")), f["cls"] != "sale"))   # stable: new first, prospectus covers before insider forms, newest first
    reads = 0
    for f in todo:
        if reads >= S["readsPerRun"] or time.time() > deadline or sec.refused:
            break
        cik = (known.get(f["t"]) or {}).get("cik")
        if not cik:
            continue
        reads += 1
        try:
            got = read_doc(sec, f, cik)
            f["tries"] = f.get("tries", 0) + 1
            if got is None:
                f["tries"] = TRIES                   # the document is there but not in a shape we can read: never guess
            f["read"] = got
        except urllib.error.HTTPError as ex:
            f["tries"] = f.get("tries", 0) + (0 if ex.code in (403, 429) else 1)
            if ex.code in (403, 429):
                sec.refused = True
                problems.append("the SEC refused documents (HTTP {}): check SEC_CONTACT in desk/.env".format(ex.code))
        except (ET.ParseError, ValueError, OSError) as ex:
            f["tries"] = f.get("tries", 0) + 1

    alerts = []
    for f in sorted(F.values(), key=lambda f: (f["date"], f["acc"])):
        if f.get("alert") is not None:
            continue
        v = decide(f, S)
        if v is None:
            continue
        f["alert"] = "sent " + now_iso() if v == "yes" else "no"
        if v == "yes":
            f["text"] = describe(f, known)             # the words as sent; logged lines are described fresh
            alerts.append(f["text"] + " " + f["url"])

    keep = (today - timedelta(days=S["backfillDays"] + 30)).isoformat()
    for acc in [a for a, f in F.items() if f["date"] < keep or f["t"] not in known]:
        del F[acc]
    store["lastRun"] = now_iso()
    pending = sum(1 for f in F.values() if needs_read(f))
    covered = [t for t, n in known.items() if n.get("covered")]
    log("filings: {} name(s) covered, {} not; {} SEC request(s); {} document(s) opened, {} still to read; {} alert(s){}".format(
        len(covered), len(known) - len(covered), sec.calls, reads, pending, len(alerts),
        " (dry run: nothing saved or sent)" if dry else ""))
    for p in problems:
        log("filings: " + p)
    if not dry:
        save_json(FILINGS, store)
    if alerts:
        msg = ("DESK FILINGS ALERT (SEC; information only, not tested yet)\n" + "\n\n".join("• " + a for a in alerts) +
               "\n\nResearch support, not advice.")
        state = state if state is not None else load_json(STATE_FILE, {})
        if dry or not send or not tg or not state.get("chatId"):
            log("--- Telegram draft{} ---\n{}".format("" if dry or not send else " (no Telegram set up)", msg))
        else:
            tg.send(state["chatId"], msg)
    return alerts


# ---------------------------------------------------------------- what the desk reads (no SEC calls)

def summaries(store=None, today=None):
    """{ticker: summary} for the page, signals.json and the decision sheet."""
    store = load_json(FILINGS, {}) if store is None else store
    today = today or today_myt()
    year = (today - timedelta(days=365)).isoformat()
    F = list((store.get("filings") or {}).values())
    out = {}
    for t, n in (store.get("names") or {}).items():
        if not n.get("covered"):
            why = n.get("why") or ""
            short = "non-US" if why.startswith("non-US") else "fund" if why.startswith("fund") else "no SEC match"
            out[t] = {"covered": False, "why": why, "label": "Filings: not covered ({})".format(short)}
            continue
        mine = [f for f in F if f["t"] == t and f["date"] >= year]
        sales = [f for f in mine if f["cls"] == "sale" and not f.get("amended") and (f.get("read") or {}).get("kind") != "debt"]
        last = lambda xs: max(xs, key=lambda f: (f["date"], f["acc"])) if xs else None
        ls = last(sales)
        trades = {}
        for key in ("buy", "sell"):
            x = last([f for f in mine if f["base"] == "4" and (f.get("read") or {}).get(key)])
            trades[key] = None if not x else {
                "date": x["read"][key]["to"] or x["date"], "who": x["read"].get("who"), "role": x["read"].get("role"),
                "sharesTraded": x["read"][key]["shares"], "valueUSD": x["read"][key]["valueUSD"],
                "plan10b5": bool(x["read"].get("plan10b5")) if key == "sell" else None, "url": x["url"]}
        out[t] = {
            "covered": True, "secName": n.get("secName"),
            "secUrl": COMPANY.format(cik=int(n["cik"])),
            "since": n.get("since"),
            "shareSales12m": len(sales),
            "lastShareSale": None if not ls else {"date": ls["date"], "form": ls["form"], "kind": sale_kind(ls), "url": ls["url"]},
            "lastInsiderBuy": trades["buy"], "lastInsiderSell": trades["sell"],
            "late12m": sum(1 for f in mine if f["cls"] == "late"),
            "insiderPending": sum(1 for f in mine if f["cls"] == "insider" and needs_read(f)),
            "note": NOTE,
        }
    return out


def sale_kind(f):
    """shares, convertible, debt, unclear, unread (a prospectus not opened yet), registration, resale or unregistered."""
    if f["base"] == "8-K":
        return "unregistered"
    if f["base"] in RESALE:
        return "resale"
    if f["base"] in REGISTRATION:
        return "registration"
    return (f.get("read") or {}).get("kind") or "unread"


def recent(since, store=None, kinds=("sale", "insider", "holder", "late")):
    """Logged filings dated on or after `since` (YYYY-MM-DD), newest first, each
    with its plain line. Form 4s with no market trade are left out. `notable`
    marks the ones that crossed a line, including any the silent first-run
    backfill logged without sending."""
    store = load_json(FILINGS, {}) if store is None else store
    names = store.get("names") or {}
    S = dict(DEFAULTS, **(store.get("settings") or {}))
    rows = []
    for f in (store.get("filings") or {}).values():
        if f["date"] < since[:10] or f["cls"] not in kinds:
            continue
        r = f.get("read") or {}
        if f["base"] == "4" and f.get("read") is not None and not (r.get("buy") or r.get("sell")):
            continue
        sent = str(f.get("alert") or "").startswith("sent")
        rows.append({"date": f["date"], "ticker": f["t"], "cls": f["cls"], "form": f["form"], "alerted": sent,
                     "notable": sent or decide(dict(f, backfill=False, amended=False), S) == "yes" and not f.get("amended"),
                     "backfill": bool(f.get("backfill")), "text": describe(f, names), "url": f["url"]})
    return sorted(rows, key=lambda x: (x["date"], x["ticker"]), reverse=True)


def main():
    ap = argparse.ArgumentParser(description="SEC dilution and insider radar (information only)")
    ap.add_argument("--dry-run", action="store_true", help="read SEC, print what would be sent, save nothing")
    ap.add_argument("--no-send", action="store_true", help="read and save, print the Telegram draft, send nothing")
    ap.add_argument("--inject", metavar="TICKER:FORM", help="with --dry-run: add one fake new filing (test)")
    ap.add_argument("--recent", type=int, metavar="HOURS", help="print logged filings of the last HOURS")
    ap.add_argument("--since", metavar="YYYY-MM-DD", help="print logged filings since a date")
    a = ap.parse_args()
    if a.recent or a.since:
        since = a.since or (datetime.now(timezone.utc) - timedelta(hours=a.recent)).date().isoformat()
        rows = recent(since)
        print("SEC filings since {} ({}; {})".format(nice_date(since), len(rows), NOTE))
        for x in rows:
            print("• {}{}  {}".format("[alerted] " if x["alerted"] else "[over a line, first read, not sent] " if x["notable"] else "", x["text"], x["url"]))
        return 0
    if a.inject and not a.dry_run:
        print("--inject works only with --dry-run")
        return 2
    env = load_env()
    tg = Telegram(env["TELEGRAM_BOT_TOKEN"]) if env.get("TELEGRAM_BOT_TOKEN") and not (a.dry_run or a.no_send) else None
    run(tg=tg, dry=a.dry_run, send=not a.no_send, inject=a.inject)
    return 0


if __name__ == "__main__":
    sys.exit(main())
