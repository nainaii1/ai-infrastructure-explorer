#!/usr/bin/env python3
"""The discovery scan (since 5 Dec 2026): where new ideas come from. It reads
and ranks; it never decides, and none of its rules is tested yet (Rule 9).

    python3 desk/scan.py            refresh and save desk/store/scan.json
    python3 desk/scan.py --brief    print the saved scan's reading block (add --refresh to rebuild first)
    python3 desk/scan.py --offline  rebuild from the cached tables only (no fetching)

1. Taiwan, the whole electronics and power market. Every TWSE and TPEx
   company's monthly revenue from the official MOPS tables (the same tables as
   the tape), grouped by the exchange's own industry headings. Two outputs:
     industries   each industry's total revenue against the same month a year
                  before: the official read behind the layer temperatures
     leads        companies big enough to matter (NT$300m+ a month, NT$100m+
                  a year earlier) growing fast (3-month average +30% y/y or
                  more, every month up) and speeding up (the 3-month average
                  at least 10 points above the 3 months before)
   Months before the newest are final and cached in desk/store/scan/; the
   newest is fetched again each run.
2. The crowd: cashtag mentions by the X roster (desk/analysts.json) in the
   post store, the last 14 days against the 8 weeks before, and how many
   different accounts. quiet / building / crowded, for every name mentioned.
3. The guide: whether a lead already sits on a constraint in docs/data.js.
4. Layer temperatures: for each layer of the guide with a Taiwan basket
   (codes checked against the exchange's Chinese names on 5 Dec 2026), the
   median member's revenue y/y each month. The 3-month average growth is
   compared with the 3 months before as multiples ((1+now)/(1+before)), so a
   +350% layer and a +30% layer are judged alike. heating: 5%+ faster;
   cooling: 5%+ slower, or the newest month at or under zero; steady: between. Memory adds Korea's chip
   exports and TrendForce's contract-price direction from the tape. Layers
   with no official monthly number (demand, neoclouds, fab equipment) say
   "unknown" rather than guess.

Private: scan.json and the cache live in desk/store/. Research support, not advice.
"""
import glob
import json
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

import tape
from common import DESK, POSTS_DIR, SITE, STATE_FILE, STORE, load_json, now_iso, save_json

SCAN = STORE / "scan.json"
CACHE = STORE / "scan"
INDUSTRIES = {   # the exchange's own headings -> plain words; electronics and the power chain only
    "半導體業": "Semiconductors", "電腦及週邊設備業": "Computers and servers", "光電業": "Optoelectronics",
    "通信網路業": "Networking", "電子零組件業": "Components (PCB, power, passives)", "電子通路業": "Electronics distribution",
    "資訊服務業": "IT services", "其他電子業": "Other electronics", "電機機械": "Electrical machinery",
    "電器電纜": "Wire and cable", "數位雲端": "Digital and cloud",
}
MIN_NOW, MIN_BASE = 300_000, 100_000          # NT$ thousands: NT$300m now, NT$100m a year earlier
GROWTH, SPEEDUP = 30.0, 10.0                  # 3-month average y/y, and its rise over the 3 months before
CAP = 200.0                                   # a month's y/y counts at most +200% when ranking (tiny bases)
LAYERS = {   # guide layer -> Taiwan basket (codes and names checked against the MOPS tables, 5 Dec 2026)
    "accelerators": {"3661": "Alchip", "3443": "GUC"},
    "systems": {"2382": "Quanta", "6669": "Wiwynn", "3231": "Wistron", "2376": "Gigabyte", "8210": "Chenbro",
                "2059": "King Slide", "5274": "Aspeed"},
    "networking": {"2345": "Accton"},
    "optics": {"3081": "LandMark", "4979": "Luxnet", "3163": "Browave", "3363": "FOCI", "4977": "眾達-KY",
               "6442": "光聖", "3450": "聯鈞", "2455": "VPEC"},
    "memory": {"2408": "Nanya", "2344": "Winbond", "3260": "ADATA", "8299": "Phison"},
    "foundry": {"2330": "TSMC", "3711": "ASE", "6239": "Powertech", "2449": "KYEC", "6515": "WinWay", "6223": "MPI"},
    "materials": {"3037": "Unimicron", "8046": "Nan Ya PCB", "3189": "Kinsus", "2383": "EMC", "6213": "ITEQ",
                  "6274": "TUC", "2368": "GCE", "6488": "GlobalWafers"},
    "power": {"2308": "Delta", "2301": "Lite-On", "3017": "AVC", "3324": "Auras", "3653": "Jentech",
              "1519": "Fortune Electric", "1503": "Shihlin Electric", "1513": "Chung-Hsin"},
    "robotics": {"2049": "HIWIN", "4583": "Apex Dynamics", "1590": "AirTAC", "4540": "TBI Motion",
                 "1597": "ChiefTek", "2359": "Solomon"},
}
NO_BASKET = {"demand": "hyperscaler capex comes from results, not a monthly table",
             "neoclouds": "no official monthly number", "equipment": "no Taiwan basket yet"}
CASHTAG = re.compile(r"(?<![A-Za-z0-9])\$([A-Z]{1,5}(?:\.[A-Z]{1,2})?)\b")
# Names the analysts write out instead of a cashtag (Korean and Taiwan names rarely get one). Add a line when an
# idea or lead needs it; a name is matched as a whole word, case as written.
ALIASES = {"005930.KS": ["Samsung"], "000660.KS": ["Hynix"], "TSM": ["TSMC"], "MU": ["Micron"],
           "SNDK": ["Sandisk", "SanDisk"], "COHR": ["Coherent"], "LITE": ["Lumentum"], "NVDA": ["Nvidia", "NVIDIA"],
           "AVGO": ["Broadcom"], "ANET": ["Arista"], "CRDO": ["Credo"], "ALAB": ["Astera"], "VRT": ["Vertiv"],
           "AMD": ["AMD"], "MRVL": ["Marvell"], "ORCL": ["Oracle"], "MSFT": ["Microsoft"], "AMZN": ["Amazon", "AWS"],
           "GOOGL": ["Alphabet", "Google"], "META": ["Meta"], "CRWV": ["CoreWeave"],
           "ASML": ["ASML"], "ARM": ["ARM"], "DELL": ["Dell"], "SMCI": ["Supermicro"],
           "ETN": ["Eaton"], "GEV": ["GE Vernova"], "CLS": ["Celestica"], "FN": ["Fabrinet"],
           "2383.TW": ["Elite Material"], "3661.TW": ["Alchip"], "3081.TWO": ["LandMark", "Landmark Optoelectronics"],
           "2345.TW": ["Accton"], "6669.TW": ["Wiwynn"], "2382.TW": ["Quanta"], "CXMT": ["CXMT", "ChangXin"],
           "KIOXIA": ["Kioxia"], "2408.TW": ["Nanya"],
           "SYM": ["Symbotic"], "TER": ["Teradyne"], "BOT": ["RoboStrategy"], "HUMN": ["HUMN"], "KOID": ["KOID"],
           "TSLA": ["Tesla", "Optimus"], "6324.T": ["Harmonic Drive"], "2049.TW": ["HIWIN", "Hiwin"],
           "4583.TW": ["Apex Dynamics"]}
NOT_TICKERS = {"USD", "AI", "CEO", "GPU", "HBM", "TSMC", "DRAM", "NAND", "CPU", "EPS", "IPO", "ETF", "B", "M", "K", "T", "BN"}

# Private / pre-IPO narrative drivers that move the AI supply chain (Hype Radar).
# Mapped to liquid US/global supply-chain proxies; counts come strictly from public X posts (paid posts excluded).
NARRATIVE_DRIVERS = [
    {"id": "ANTHROPIC", "name": "Anthropic", "ticker": "ANT", "stage": "Listed · narrative leader",
     "terms": ["Anthropic"], "cashtags": ["ANT"],
     "proxies": ["AMZN", "GOOGL", "AVGO", "TSM"],
     "why": "Leading AI lab stock ($ANT); drives Trainium/TPU ramp, AWS/GCP capex, Broadcom custom ASICs & TSMC wafers"},
    {"id": "OPENAI", "name": "OpenAI", "stage": "Pre-IPO watch",
     "terms": ["OpenAI", "ChatGPT", "Stargate"], "cashtags": ["OPENAI"],
     "proxies": ["MSFT", "ORCL", "NVDA", "CRWV", "AVGO"],
     "why": "Upcoming IPO catalyst; drives Azure & Oracle Stargate buildout, Nvidia GPU clusters, CoreWeave & custom silicon"},
    {"id": "XAI", "name": "xAI", "stage": "Private",
     "terms": ["xAI", "Colossus", "Grok"], "cashtags": ["XAI"],
     "proxies": ["NVDA", "DELL", "SMCI", "VRT"],
     "why": "Colossus cluster buildouts, liquid-cooled server racks, power & thermal gear"},
    {"id": "DEEPSEEK", "name": "DeepSeek", "stage": "Private · China",
     "terms": ["DeepSeek"], "cashtags": [],
     "proxies": ["NVDA", "TSM", "MU", "AVGO"],
     "why": "Training/inference cost-curve benchmark — drives hyperscaler ROI and memory/compute mix"},
    {"id": "BYTEDANCE", "name": "ByteDance", "stage": "Private · China",
     "terms": ["ByteDance", "Doubao"], "cashtags": [],
     "proxies": ["NVDA", "TSM", "AVGO", "005930.KS"],
     "why": "China hyperscale AI capex and HBM / accelerator pull-through"},
    {"id": "FIGURE", "name": "Figure AI", "stage": "Private · Physical AI",
     "terms": ["Figure AI", "Figure 02", "Figure 03", "Helix"], "cashtags": [],
     "proxies": ["BOT", "HUMN", "KOID", "NVDA"],
     "why": "Flagship US humanoid lab; drives private-SPV NAV premiums ($BOT), US humanoid ETFs and actuator supply chains"},
    {"id": "OPTIMUS", "name": "Tesla Optimus", "stage": "Physical AI catalyst",
     "terms": ["Optimus", "Tesla Bot"], "cashtags": ["TSLA"],
     "proxies": ["TSLA", "HUMN", "KOID", "2049.TW"],
     "why": "Highest-visibility humanoid production ramp; sets market expectations for actuator volume and cost-down"},
    {"id": "UNITREE", "name": "Unitree Robotics", "stage": "Private · China robotics",
     "terms": ["Unitree", "Unitree G1", "Unitree H1"], "cashtags": [],
     "proxies": ["KOID", "HUMN", "2049.TW", "NVDA"],
     "why": "China low-cost humanoid hardware benchmark — tests Western OEM pricing power and component margins"},
    {"id": "PHYSICAL_AI", "name": "Physical Intelligence (π)", "stage": "Private · Robot VLA",
     "terms": ["Physical Intelligence", "π0", "VLA model", "Embodied AI"], "cashtags": [],
     "proxies": ["NVDA", "SYM", "TER", "HUMN"],
     "why": "Foundation models for general-purpose robot control pulling software engineers into robotics"},
]


# ---------------------------------------------------------------- Taiwan

def parse(raw, y, m):
    """One MOPS table -> {code: {zh, ind, cur, yoy}} for the kept industries."""
    text = raw.decode("cp950", "replace")
    tape.parse_mops(raw, y, m)                         # refuses a page that is not that month's table
    out = {}
    parts = re.split(r"產業別：", text)
    for chunk in parts[1:]:
        head = re.match(r"([^<\s]+)", chunk)
        ind = head.group(1) if head else ""
        if ind not in INDUSTRIES:
            continue
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", chunk, re.S | re.I):
            c = tape._cells(row)
            if len(c) >= 10 and re.fullmatch(r"\d{4,6}[A-Z]?", c[0]):
                out[c[0]] = {"zh": c[1], "ind": ind, "cur": tape._num(c[2]), "yoy": tape._num(c[6])}
    return out


def month_rows(y, m, fresh=False):
    """Every kept company for one month across both boards and both tables, cached."""
    f = CACHE / "tw-{}.json".format(tape.ym(y, m))
    if f.exists() and not fresh:
        return load_json(f, {})
    rows = {}
    for board in ("sii", "otc"):
        for part in ("0", "1"):
            raw = tape.fetch(tape.mops_url(board, y, m, part))
            got = parse(raw, y, m)
            for code, r in got.items():
                r["board"] = board
            rows.update(got)
            time.sleep(1)
    if not rows:
        raise ValueError("no rows")
    save_json(f, {"period": tape.ym(y, m), "fetched": now_iso(), "rows": rows})
    return load_json(f, {})


def recent_months(today, n):
    """The newest n months the tables may hold, newest first (a month is published by the 10th of the next)."""
    y, m = today.year, today.month - 1
    out = []
    while len(out) < n + 1:
        if m == 0:
            y, m = y - 1, 12
        out.append((y, m))
        m -= 1
    return out


def complete_on(y, m):
    """A month's table is complete once every company has reported: the 11th of the next month."""
    return date(y + 1, 1, 11) if m == 12 else date(y, m + 1, 11)


def taiwan(today, offline=False):
    months, problems, partial = [], [], None
    for y, m in recent_months(today, 8):
        if len(months) == 6:
            break
        f, done = CACHE / "tw-{}.json".format(tape.ym(y, m)), today >= complete_on(y, m)
        try:
            if offline:
                if not f.exists():
                    raise FileNotFoundError("not cached")
                d = load_json(f, {})
            else:
                cached = load_json(f, {}) if f.exists() else {}
                # fetch again while a month is still filling in, and once more after it completes
                stale = not done or (cached.get("fetched") or "")[:10] < complete_on(y, m).isoformat()
                d = month_rows(y, m, fresh=stale)
        except Exception as ex:
            if done and months:                                  # a complete older month missing is a real gap
                problems.append("{}: {}".format(tape.ym(y, m), ex))
            continue
        if done:
            months.append(d)
        elif partial is None:
            partial = d
    if len(months) < 6:
        return {"months": [d["period"] for d in months], "industries": [], "leads": [], "early": [],
                "problems": problems + ["need 6 complete months of tables, have {}".format(len(months))]}
    periods = [d["period"] for d in months]                  # newest first
    inds = []
    for zh, en in INDUSTRIES.items():
        row = {"zh": zh, "en": en, "n": 0}
        for k, d in enumerate(months[:6]):
            now = base = 0.0
            for r in d["rows"].values():
                if r["ind"] == zh and r["cur"] and r["yoy"] is not None and r["yoy"] > -100:
                    now += r["cur"]
                    base += r["cur"] / (1 + r["yoy"] / 100.0)
                    if k == 0:
                        row["n"] += 1
            row.setdefault("yoy", []).append(round(100 * (now / base - 1), 1) if base else None)
        y3, p3 = [v for v in row["yoy"][:3] if v is not None], [v for v in row["yoy"][3:6] if v is not None]
        row["g3"] = round(sum(y3) / len(y3), 1) if y3 else None
        row["accel"] = round(row["g3"] - sum(p3) / len(p3), 1) if y3 and p3 else None
        inds.append(row)
    leads = []
    for code, r in months[0]["rows"].items():
        series = [d["rows"].get(code) for d in months[:6]]
        if any(s is None or s.get("yoy") is None or not s.get("cur") for s in series):
            continue
        ys = [s["yoy"] for s in series]
        base = r["cur"] / (1 + ys[0] / 100.0) if ys[0] > -100 else None
        yc = [min(v, CAP) for v in ys]
        g3, p3 = sum(yc[:3]) / 3, sum(yc[3:]) / 3
        if r["cur"] < MIN_NOW or not base or base < MIN_BASE or min(ys[:3]) <= 0 or g3 < GROWTH or g3 - p3 < SPEEDUP:
            continue
        # Unified growth-multiple acceleration (matches layer basket math: ((1+g3)/(1+p3) - 1)*100)
        g3_raw, p3_raw = sum(ys[:3]) / 3, sum(ys[3:]) / 3
        mult_ch = 100.0 * ((1.0 + g3_raw / 100.0) / (1.0 + p3_raw / 100.0) - 1.0) if p3_raw > -100 else 0.0
        leads.append({"code": code, "zh": r["zh"], "industry": INDUSTRIES[r["ind"]], "board": r["board"],
                      "revenueNTm": round(r["cur"] / 1000.0), "yoy": [round(v, 1) for v in ys[:3]],
                      "g3": round(g3, 1), "accel": round(g3 - p3, 1), "change": round(mult_ch, 1)})
    leads.sort(key=lambda x: -x["accel"])
    layers = []
    for lid, basket in LAYERS.items():
        med = []
        for d in months[:6]:
            vals = sorted(r["yoy"] for c in basket for r in [d["rows"].get(c)] if r and r.get("yoy") is not None)
            med.append(round(vals[len(vals) // 2] if len(vals) % 2 else (vals[len(vals) // 2 - 1] + vals[len(vals) // 2]) / 2, 1)
                       if vals else None)
        newest = [d["rows"].get(c) for d in months[:1] for c in basket]
        if None in med:
            temp, g3, p3 = "unknown", None, None
        else:
            g3, p3 = sum(med[:3]) / 3, sum(med[3:]) / 3
            # growth compared as multiples, so +350% vs +250% and +30% vs +20% read alike
            ch = 100 * ((1 + g3 / 100) / (1 + p3 / 100) - 1) if p3 > -100 else 0
            temp = "cooling" if ch <= -5 or med[0] <= 0 else "heating" if ch >= 5 else "steady"
        layers.append({"layer": lid, "temp": temp, "median": med, "g3": round(g3, 1) if g3 is not None else None,
                       "change": round(ch, 1) if g3 is not None else None,
                       "up": sum(1 for r in newest if r and (r.get("yoy") or 0) > 0), "of": len(basket),
                       "members": basket})
    for lid, why in NO_BASKET.items():
        layers.append({"layer": lid, "temp": "unknown", "why": why})
    early = []                                   # the month still filling in: early reporters well above their own trend
    for code, r in ((partial or {}).get("rows") or {}).items():
        series = [d["rows"].get(code) for d in months[:3]]
        if r.get("yoy") is None or not r.get("cur") or r["yoy"] <= -100 or any(x is None or x.get("yoy") is None for x in series):
            continue
        g3 = sum(x["yoy"] for x in series) / 3
        if r["cur"] >= MIN_NOW and r["cur"] / (1 + r["yoy"] / 100.0) >= MIN_BASE and r["yoy"] >= GROWTH and r["yoy"] - g3 >= 20:
            early.append({"code": code, "zh": r["zh"], "industry": INDUSTRIES[r["ind"]], "board": r["board"],
                          "revenueNTm": round(r["cur"] / 1000.0), "yoy": round(r["yoy"], 1), "g3": round(g3, 1),
                          "jump": round(r["yoy"] - g3, 1)})
    early.sort(key=lambda x: -x["jump"])
    return {"months": periods, "partial": (partial or {}).get("period"), "partialReported": len((partial or {}).get("rows") or {}),
            "industries": inds, "layers": layers, "leads": leads, "early": early[:15], "problems": problems,
            "source": tape.mops_url("sii", int(periods[0][:4]), int(periods[0][5:]), "0")}


# ---------------------------------------------------------------- the crowd

_NAME_RE = {}


def _name_re(n):
    if n not in _NAME_RE:
        _NAME_RE[n] = re.compile(r"(?<![A-Za-z0-9$])" + re.escape(n) + r"(?![A-Za-z0-9])")
    return _NAME_RE[n]


# Lightweight polarity terms for X sentiment tilt (information only, not tested)
BULL_RE = re.compile(r"\b(?:long|bull(?:ish)?|buy(?:ing)?|beat|raise|accelerat|undervalued|upside|breakout|strong|backlog|sold out|shortage)\b", re.I)
BEAR_RE = re.compile(r"\b(?:short(?:ing)?|bear(?:ish)?|sell(?:ing)?|miss|cut|slow(?:ing|down)?|overvalued|downside|bubble|peak|glut|headwind|delay|cancel|overbought|puts?)\b", re.I)


def _sentiment(text):
    b = len(BULL_RE.findall(text or ""))
    s = len(BEAR_RE.findall(text or ""))
    return (1 if b > s else 0), (1 if s > b else 0)


def _healthy_handles(roster):
    """Handles that have not failed >=2 consecutive runs in state.json."""
    fails = (load_json(STATE_FILE, {}) or {}).get("failures") or {}
    all_h = {h.lower() for h in roster}
    dead = {h.lower() for h in roster if (fails.get(h) or 0) >= 2}
    healthy = all_h - dead
    return all_h, healthy, sorted(dead)


def crowd(today, roster):
    handles, healthy, dead = _healthy_handles(roster)
    eff_roster = max(1, len(healthy))
    start = today - timedelta(days=14 + 56)
    posts = []
    for f in sorted(glob.glob(str(POSTS_DIR / "posts-*.json"))):
        if f[-12:-5] >= start.strftime("%Y-%m"):
            posts += load_json(f, [])
    recent, base, m72, m24, sent = {}, {}, {}, {}, {}
    seen = set()
    for p in posts:
        who = (p.get("repostedBy") or p.get("author") or "").lower()
        if who not in handles or p.get("id") in seen:
            continue
        seen.add(p.get("id"))
        try:
            d = datetime.strptime((p.get("postedAt") or p.get("collectedAt") or p.get("savedAt") or "")[:10], "%Y-%m-%d").date()
        except ValueError:
            continue
        if d > today or d < start:
            continue
        is_recent = d > today - timedelta(days=14)
        box = recent if is_recent else base
        text = p.get("text") or ""
        hits = set(CASHTAG.findall(text)) - NOT_TICKERS
        hits |= {t for t, names in ALIASES.items() if any(_name_re(n).search(text) for n in names)}
        bu, be = _sentiment(text) if is_recent else (0, 0)
        age = (today - d).days
        for t in hits:
            box.setdefault(t, []).append(who)
            if is_recent:
                if age <= 3:
                    m72[t] = m72.get(t, 0) + 1
                if age <= 1:
                    m24[t] = m24.get(t, 0) + 1
                sb = sent.setdefault(t, [0, 0])
                sb[0] += bu
                sb[1] += be
    rows = []
    # Scale crowded threshold proportionally if feeds are offline, minimum 4
    crowd_bar = max(4, round(5 * eff_roster / max(1, len(handles))))
    for t in set(recent) | set(base):
        r, b = recent.get(t, []), base.get(t, [])
        acc, rate = len(set(r)), len(b) / 4.0              # the 8 weeks before, per 14 days
        if acc >= crowd_bar:
            read = "crowded"
        elif acc >= 2 and len(r) >= 2 * rate + 1:
            read = "building"
        else:
            read = "quiet"
        bu, be = sent.get(t, [0, 0])
        pol = "bull" if bu >= be + 2 and bu > 0 else ("bear" if be >= bu + 2 and be > 0 else ("mixed" if bu + be > 0 else "neutral"))
        rows.append({"ticker": t, "mentions14": len(r), "mentions72h": m72.get(t, 0), "mentions24h": m24.get(t, 0),
                     "accounts14": acc, "before14": round(rate, 1), "bull14": bu, "bear14": be, "polarity": pol,
                     "read": read, "new": acc >= 2 and not b})
    rows.sort(key=lambda x: (-x["accounts14"], -x["mentions14"]))
    return {"asOf": today.isoformat(), "roster": len(handles), "healthyRoster": eff_roster, "degraded": dead,
            "crowdBar": crowd_bar, "rows": rows,
            "rule": "crowded: {}+ of {} healthy accounts in 14 days; building: 2+ accounts and mentions at least double "
                    "the 8 weeks before (plus one); quiet: the rest. Cashtags and the names in scan.ALIASES, in the analysts' "
                    "own posts and reposts. Not tested.".format(crowd_bar, eff_roster)}


def hype_radar(today, roster):
    """Most talked-about AI lab / IPO narrative drivers (Anthropic $ANT, OpenAI,
    xAI, DeepSeek, ByteDance) counted across the X roster over the last 14 days
    vs the 8 weeks before, with 72h velocity, sentiment tilt, and recent public
    post snippets (never paid posts)."""
    handles, healthy, dead = _healthy_handles(roster)
    eff_roster = max(1, len(healthy))
    start = today - timedelta(days=14 + 56)
    posts = []
    for f in sorted(glob.glob(str(POSTS_DIR / "posts-*.json"))):
        if f[-12:-5] >= start.strftime("%Y-%m"):
            posts += load_json(f, [])
    recent, base, m72, sent, samples = {}, {}, {}, {}, {}
    seen = set()
    for p in posts:
        who = (p.get("repostedBy") or p.get("author") or "").lower()
        if who not in handles or p.get("id") in seen:
            continue
        seen.add(p.get("id"))
        try:
            d = datetime.strptime((p.get("postedAt") or p.get("collectedAt") or p.get("savedAt") or "")[:10], "%Y-%m-%d").date()
        except ValueError:
            continue
        if d > today or d < start:
            continue
        is_recent = d > today - timedelta(days=14)
        age = (today - d).days
        text = p.get("text") or ""
        tags = set(CASHTAG.findall(text))
        bu, be = _sentiment(text) if is_recent else (0, 0)
        for drv in NARRATIVE_DRIVERS:
            if (tags & set(drv.get("cashtags") or [])) or any(_name_re(term).search(text) for term in drv["terms"]):
                did = drv["id"]
                (recent if is_recent else base).setdefault(did, []).append(who)
                if is_recent:
                    if age <= 3:
                        m72[did] = m72.get(did, 0) + 1
                    sb = sent.setdefault(did, [0, 0])
                    sb[0] += bu
                    sb[1] += be
                    if not p.get("paid") and p.get("via") != "telegram" and len(text.strip()) >= 35:
                        samples.setdefault(did, []).append({
                            "id": p.get("id"), "date": d.isoformat(), "handle": p.get("author") or who,
                            "text": text.strip().replace("\n", " ")[:180], "url": p.get("url"),
                        })
    out = []
    used_snips = set()
    crowd_bar = max(4, round(5 * eff_roster / max(1, len(handles))))
    for drv in NARRATIVE_DRIVERS:
        did = drv["id"]
        r, b = recent.get(did, []), base.get(did, [])
        acc, rate = len(set(r)), len(b) / 4.0
        if acc >= crowd_bar:
            read = "crowded"
        elif acc >= 2 and len(r) >= 2 * rate + 1:
            read = "building"
        else:
            read = "quiet"
        delta = round(100 * (len(r) / rate - 1), 0) if rate >= 1 else (100 if len(r) >= 2 else 0)
        bu, be = sent.get(did, [0, 0])
        pol = "bull" if bu >= be + 2 and bu > 0 else ("bear" if be >= bu + 2 and be > 0 else ("mixed" if bu + be > 0 else "neutral"))
        snips = sorted(samples.get(did, []), key=lambda x: x["date"], reverse=True)
        # Keep at most one snippet per handle, prefer snippets not already shown on another driver
        picked, seen_h = [], set()
        for pass_unique in (True, False):
            for s in snips:
                if len(picked) >= 3:
                    break
                if s["handle"] in seen_h:
                    continue
                if pass_unique and s.get("id") in used_snips:
                    continue
                seen_h.add(s["handle"])
                used_snips.add(s.get("id"))
                picked.append({k: s[k] for k in ("date", "handle", "text", "url")})
        out.append({
            "id": did, "name": drv["name"], "ticker": drv.get("ticker"), "stage": drv["stage"],
            "proxies": drv["proxies"], "why": drv["why"],
            "mentions14": len(r), "mentions72h": m72.get(did, 0), "accounts14": acc,
            "before14": round(rate, 1), "deltaPct": delta,
            "bull14": bu, "bear14": be, "polarity": pol, "read": read, "samples": picked,
        })
    out.sort(key=lambda x: (-x["mentions14"], -x["accounts14"]))
    return {"asOf": today.isoformat(), "roster": len(handles), "healthyRoster": eff_roster, "degraded": dead, "drivers": out}


# ---------------------------------------------------------------- the guide + output

def guide_tickers():
    t = (SITE / "data.js").read_text(encoding="utf-8")
    d = json.loads(t[t.index("{"):].rstrip().rstrip(";"))
    return {c["ticker"] for c in d["companies"]}


def memory_notes():
    """The tape's newest Korea chip export and contract-price readings, for the memory layer."""
    st = load_json(tape.TAPE, {})
    out = []
    for e in tape.latest(st):
        if e.get("group") in ("korea", "memory"):
            out.append({k: e.get(k) for k in ("series", "label", "period", "yoy", "direction", "low", "high", "source")})
    return out


def build(offline=False, today=None):
    today = today or datetime.now(timezone(timedelta(hours=8))).date()
    roster = [a["handle"] for a in load_json(DESK / "analysts.json", {}).get("analysts", [])]
    g = guide_tickers()
    tw = taiwan(today, offline)
    cr = crowd(today, roster)
    hr = hype_radar(today, roster)
    for r in cr["rows"]:
        r["inGuide"] = r["ticker"] in g
    out = {"built": now_iso(), "taiwan": tw, "crowd": cr, "hype": hr, "memory": memory_notes()}
    save_json(SCAN, out)
    return out


def brief(s):
    tw, cr = s["taiwan"], s["crowd"]
    lines = ["DISCOVERY SCAN (built {}; lead lists, not tested)".format(s["built"][:16].replace("T", " "))]
    if tw.get("layers"):
        lines.append("Layer temperatures (Taiwan basket median revenue y/y, newest complete month first; rule in scan.py, not tested):")
        for r in tw["layers"]:
            if r["temp"] == "unknown" and r.get("why"):
                lines.append("  {:<13} unknown ({})".format(r["layer"], r["why"]))
            else:
                lines.append("  {:<13} {:<8} median y/y {}  3-mo avg {:+.0f}%, growth {:+.0f}% vs the 3 months before; {} of {} up y/y".format(
                    r["layer"], r["temp"], " ".join("{:+.0f}%".format(v) for v in r["median"][:3]), r["g3"], r["change"], r["up"], r["of"]))
        for m in [x for x in s.get("memory") or [] if x.get("yoy") is not None or x.get("direction")]:
            lines.append("  memory note: {} {}: {}".format(m["label"], m["period"], "y/y {:+.0f}%".format(m["yoy"]) if m.get("yoy") is not None
                                                          else "{} {}".format(m.get("direction"), "({} to {}%)".format(m["low"], m["high"]) if m.get("low") is not None else "")))
    if tw.get("industries"):
        lines.append("Taiwan by industry, revenue y/y, newest month first ({}):".format(", ".join(tw["months"][:3])))
        for r in sorted(tw["industries"], key=lambda x: -(x["g3"] or -999)):
            lines.append("  {:<34} {:>3} cos  {}  3-mo avg {:+.1f}%  vs 3 mo before {:+.1f} pts".format(
                r["en"], r["n"], " ".join("{:+.0f}%".format(v) if v is not None else "n/a" for v in r["yoy"][:3]),
                r["g3"] or 0, r["accel"] or 0))
        lines.append("Taiwan leads (NT$300m+/month, 3-mo avg +30% y/y, speeding up 10+ pts; months capped at +200% for ranking): {} (top 25)".format(len(tw["leads"])))
        for r in tw["leads"][:25]:
            lines.append("  {} {} [{}] NT${:,}m  y/y {}  avg {:+.0f}%  speed-up {:+.0f} pts".format(
                r["code"], r["zh"], r["industry"], r["revenueNTm"], "/".join("{:+.0f}".format(v) for v in r["yoy"]), r["g3"], r["accel"]))
    if tw.get("partial"):
        lines.append("{} is still filling in ({} companies so far; complete on the 11th). Early reporters 20+ pts above their 3-month trend:".format(
            tw["partial"], tw["partialReported"]))
        for r in tw.get("early") or []:
            lines.append("  {} {} [{}] NT${:,}m  y/y {:+.0f}% vs 3-mo avg {:+.0f}%".format(
                r["code"], r["zh"], r["industry"], r["revenueNTm"], r["yoy"], r["g3"]))
    for p in tw.get("problems") or []:
        lines.append("  PROBLEM: " + p)
    lines.append("The crowd (X roster, last 14 days):")
    for r in [x for x in cr["rows"] if x["read"] != "quiet"][:25]:
        lines.append("  ${} {}: {} mention(s) from {} account(s), {} per 14 days before{}{}".format(
            r["ticker"], r["read"], r["mentions14"], r["accounts14"], r["before14"],
            ", NEW" if r["new"] else "", "" if r["inGuide"] else ", not in the guide"))
    return "\n".join(lines)


def main(argv):
    if "--brief" in argv and SCAN.exists() and not {"--refresh", "--offline"} & set(argv):
        print(brief(load_json(SCAN, {})))
        return 0
    s = build(offline="--offline" in argv)
    print(brief(s) if "--brief" in argv else "scan.json: {} Taiwan lead(s) over {}, {} crowd name(s) not quiet{}".format(
        len(s["taiwan"]["leads"]), ", ".join(s["taiwan"]["months"][:1]),
        sum(1 for r in s["crowd"]["rows"] if r["read"] != "quiet"),
        "; PROBLEMS: " + "; ".join(s["taiwan"]["problems"]) if s["taiwan"].get("problems") else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
