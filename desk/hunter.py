#!/usr/bin/env python3
"""The Trade Hunter (Escalator engine, 27 Dec 2026): free live market microstructure,
breakout detection, SEC dilution/trap radar, and Physical AI GitHub builder velocity.

Runs on zero-cost public feeds:
  - yfinance (1.3+): global OHLCV (US, JP, TW, TPEx, KR, HK), volume surges,
    short % of float, float shares, and live nearest-expiry Options IV & skew.
  - SEC EDGAR (data.sec.gov): 90-day S-1/S-3/424B3/424B5/424B7 share-sale/resale
    and Form 144 sweeps across the entire US liquid universe.
  - GitHub REST API: weekly star/fork velocity on Physical AI & VLA repos.

Signal rules are grounded in the 2025-2026 walk-forward backtest (501 sessions):
  - PASSED: Volume-backed Breakout Long (>20d high, rising 50d SMA, >=1.8x vol,
    20d hold, -12% hard stop) -> +14.18% avg / +10.10% edge vs SMH (n=111 US).
  - FAILED: Blind SEC Dilution Short -> 28.8% win, 66.1% squeezed out. Dilution
    & NAV premiums are surfaced strictly as Don't-Chase / Trap alarms (defined-risk
    puts only when SMH tide is out), never blind naked-short triggers.

Private outputs (gitignored in desk/store/):
  - desk/store/hunter.json          live tickets, microstructure table, builder pulse
  - desk/store/yf_bars.json         2y daily OHLCV bars for build.py supplement
  - desk/store/github_history.json  dated GitHub repo history for 7d star deltas

    python3 desk/hunter.py            live refresh (yfinance + SEC + GitHub)
    python3 desk/hunter.py --brief    print concise summary for AI routines
    python3 desk/hunter.py --offline  print summary from cached hunter.json
"""
import argparse
import json
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from common import SSL_CTX, STORE, load_env, load_json, now_iso, save_json, watchlist

HUNTER_FILE = STORE / "hunter.json"
YF_BARS_FILE = STORE / "yf_bars.json"
GH_HIST_FILE = STORE / "github_history.json"

# Public AI-infra + Physical AI universe (ZERO private watchlist tickers here;
# private watchlist tickers are merged dynamically at runtime from desk/store/).
PUBLIC_UNIVERSE = [
    # Benchmark + Physical AI / Robotics (US liquid + Asia factory proof)
    "SMH", "BOT", "HUMN", "KOID", "SYM", "TER", "TSLA", "OUST", "AEVA",
    "6324.T", "2049.TW", "4583.TW",
    # AI compute, optics, power, neoclouds & high-beta US/Asia supply chain
    "NVDA", "AVGO", "TSM", "MU", "SNDK", "COHR", "LITE", "CRDO", "ALAB", "FN", "VRT",
    "CRWV", "SMCI", "IREN", "CIFR", "WULF", "BE", "FCEL", "POET", "LWLG", "NVTS", "AXTI",
    "RKLB", "IONQ", "RGTI", "QBTS",
    "3081.TWO", "2383.TW", "3661.TW", "005930.KS", "000660.KS",
]

# Known closed-end vehicle NAV disclosures (updated from primary company press releases)
CLOSED_END_NAV = {
    "BOT": {"nav": 14.97, "asOf": "2026-11-30", "source": "https://robostrategy.co/"},
}

DILUTION_FORMS = {"S-1", "S-3", "S-3ASR", "424B3", "424B5", "424B7", "F-1", "F-3", "N-2"}

GITHUB_REPOS = [
    {"repo": "Genesis-Embodied-AI/Genesis", "label": "Genesis", "what": "Physics & robotics simulation engine"},
    {"repo": "huggingface/lerobot", "label": "LeRobot", "what": "Open-source VLA & low-cost robot stack"},
    {"repo": "isaac-sim/IsaacLab", "label": "IsaacLab", "what": "NVIDIA robot policy training framework"},
    {"repo": "openvla/openvla", "label": "OpenVLA", "what": "Open-source vision-language-action model"},
]

BACKTEST_GUARDRAIL = {
    "asOf": "2026-12-27",
    "window": "2025-2026 walk-forward (501 sessions, next-day open entry)",
    "breakoutUS": {"n": 111, "winPct": 49.5, "avgRetPct": 14.18, "edgeVsSMHPct": 10.10, "stopPct": -12.0, "verdict": "PASS"},
    "breakoutAsia": {"n": 22, "winPct": 50.0, "avgRetPct": 6.21, "edgeVsSMHPct": 1.98, "stopPct": -12.0, "verdict": "CONFIRM"},
    "dilutionShort": {"n": 59, "winPct": 28.8, "stoppedPct": 66.1, "avgRetPct": -4.24, "edgeVsSMHPct": -0.62, "verdict": "FAIL"},
}


def _today_myt():
    return datetime.now(timezone(timedelta(hours=8))).date()


def _http_json(url, headers, timeout=15):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as r:
        return json.loads(r.read().decode("utf-8"))


def _build_universe():
    """Return list of (desk_ticker, yf_ticker, is_private_wl) merging public + private watchlist."""
    book = load_json(STORE / "book.json", {})
    latest_px = (load_json(STORE / "prices_latest.json", {}) or {}).get("prices") or {}
    # book.aliases maps external/new ticker -> desk ticker (loaded privately from desk/store/)
    rev_alias = {}
    for ext, desk_t in (book.get("aliases") or {}).items():
        if len(ext) >= 3 and ext.isalpha():
            rev_alias[desk_t] = ext
    EXCH_SUFFIX = {"STO": ".ST", "ETR": ".DE", "EPA": ".PA", "HKG": ".HK", "TPE": ".TW", "KRX": ".KS", "TYO": ".T"}
    wl = set(watchlist())
    seen, out = set(), []
    for t in PUBLIC_UNIVERSE:
        if t not in seen:
            seen.add(t)
            out.append((t, t, t in wl))
    for t in sorted(wl):
        if t in seen:
            continue
        yf_t = rev_alias.get(t, t)
        if yf_t == t and "." not in t:
            gfs = str((latest_px.get(t) or {}).get("symbol") or "")
            if ":" in gfs:
                ex, code = gfs.split(":", 1)
                if ex in EXCH_SUFFIX:
                    yf_t = code + EXCH_SUFFIX[ex]
        seen.add(t)
        out.append((t, yf_t, True))
    return out


def fetch_github():
    """Poll free GitHub REST API for Physical AI builder velocity and log daily history."""
    headers = {"User-Agent": "AISupplyDesk/1.0", "Accept": "application/vnd.github+json"}
    hist = load_json(GH_HIST_FILE, {"snapshots": {}})
    today_s = _today_myt().isoformat()
    snap = {}
    rows = []
    # Find closest snapshot >= 6 days ago for 7d star delta
    past_dates = sorted(d for d in (hist.get("snapshots") or {}) if d <= (_today_myt() - timedelta(days=6)).isoformat())
    ref_snap = hist["snapshots"][past_dates[-1]] if past_dates else {}
    ref_date = past_dates[-1] if past_dates else None

    for item in GITHUB_REPOS:
        repo = item["repo"]
        try:
            d = _http_json("https://api.github.com/repos/" + repo, headers, timeout=12)
            stars = int(d.get("stargazers_count") or 0)
            forks = int(d.get("forks_count") or 0)
            pushed = str(d.get("pushed_at") or "")[:10]
            snap[repo] = {"stars": stars, "forks": forks, "pushed": pushed}
            prev_stars = (ref_snap.get(repo) or {}).get("stars")
            delta = (stars - prev_stars) if prev_stars is not None else None
            rows.append({
                "repo": repo, "label": item["label"], "what": item["what"],
                "stars": stars, "forks": forks, "pushed": pushed,
                "deltaStars": delta, "deltaSince": ref_date,
                "url": "https://github.com/" + repo,
            })
        except Exception as ex:
            rows.append({"repo": repo, "label": item["label"], "what": item["what"], "error": str(ex)[:80]})
    if snap:
        hist.setdefault("snapshots", {})[today_s] = snap
        save_json(GH_HIST_FILE, hist)
    return rows


def fetch_sec_recent(us_pairs):
    """Sweep SEC EDGAR for 90-day dilution/resale & Form 144 filings across US universe."""
    env = load_env()
    contact = env.get("SEC_CONTACT")
    if not contact:
        return {}, "SEC_CONTACT missing in desk/.env"
    headers = {"User-Agent": "AISupplyDesk/1.0 (" + contact + ")"}
    cutoff = (_today_myt() - timedelta(days=90)).isoformat()
    try:
        cmap = _http_json("https://www.sec.gov/files/company_tickers.json", headers, timeout=15)
    except Exception as ex:
        return {}, "company_tickers failed: " + str(ex)
    by_t = {v["ticker"].upper(): (int(v["cik_str"]), v["title"]) for v in cmap.values()}
    out = {}
    for desk_t, yf_t in us_pairs:
        hit = by_t.get(yf_t.upper()) or by_t.get(desk_t.upper())
        if not hit:
            continue
        cik, _ = hit
        try:
            sub = _http_json(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", headers, timeout=12)
            rec = sub["filings"]["recent"]
            dil, f144 = [], []
            for form, fdate, acc, doc in zip(rec["form"], rec["filingDate"], rec["accessionNumber"], rec["primaryDocument"]):
                if fdate < cutoff:
                    continue
                acc_clean = acc.replace("-", "")
                url = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc_clean}/{doc}" if doc else f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik:010d}"
                if form in DILUTION_FORMS:
                    dil.append({"form": form, "date": fdate, "url": url})
                elif form == "144":
                    f144.append({"form": form, "date": fdate, "url": url})
            out[desk_t] = {
                "dilution": dil[0] if dil else None,
                "dilutionCount90d": len(dil),
                "form144Count90d": len(f144),
                "latest144": f144[0] if f144 else None,
            }
            time.sleep(0.11)
        except Exception:
            continue
    return out, None


def run():
    import numpy as np
    import pandas as pd
    import yfinance as yf

    universe = _build_universe()
    yf_syms = sorted({yf_t for _, yf_t, _ in universe})
    print(f"hunter: downloading 2y OHLCV for {len(yf_syms)} tickers via yfinance...")
    raw = yf.download(yf_syms, period="2y", interval="1d", group_by="ticker",
                      auto_adjust=True, progress=False, threads=True)

    def get_df(sym):
        try:
            df = raw[sym].dropna(subset=["Open", "High", "Low", "Close"]).copy()
            df.index = pd.to_datetime(df.index).tz_localize(None)
            return df
        except Exception:
            return pd.DataFrame()

    # Save yf_bars.json for build.py supplement (keyed by desk_ticker)
    yf_bars = {}
    metrics = []
    us_pairs = []

    for desk_t, yf_t, is_wl in universe:
        df = get_df(yf_t)
        if len(df) < 55:
            continue
        # Store last 420 bars in support.py tuple shape: [iso_date, high, low, close, open, vol]
        tail = df.iloc[-420:]
        yf_bars[desk_t] = [
            [idx.date().isoformat(), round(float(r["High"]), 4), round(float(r["Low"]), 4),
             round(float(r["Close"]), 4), round(float(r["Open"]), 4), int(r["Volume"]) if pd.notna(r["Volume"]) else 0]
            for idx, r in tail.iterrows()
        ]
        if desk_t == "SMH":
            continue
        is_us = "." not in yf_t
        if is_us:
            us_pairs.append((desk_t, yf_t))

        c = float(df["Close"].iloc[-1])
        prev_c = float(df["Close"].iloc[-2])
        sma20 = float(df["Close"].rolling(20).mean().iloc[-1])
        sma50 = float(df["Close"].rolling(50).mean().iloc[-1])
        sma50_prev = float(df["Close"].rolling(50).mean().iloc[-6])
        hi20_prev = float(df["High"].rolling(20).max().iloc[-2])
        vol20 = float(df["Volume"].rolling(20).mean().iloc[-2])
        last_vol = float(df["Volume"].iloc[-1])
        vol_ratio = (last_vol / vol20) if vol20 > 0 else 0.0
        # ATR(14) %
        h, l, pc = df["High"], df["Low"], df["Close"].shift(1)
        tr = pd.concat([(h - l), (h - pc).abs(), (l - pc).abs()], axis=1).max(axis=1)
        atr14 = float(tr.rolling(14).mean().iloc[-1])
        atr14_pct = round(atr14 / c * 100.0, 1) if c > 0 else None

        ret1 = round((c / prev_c - 1.0) * 100.0, 2)
        ret5 = round((c / float(df["Close"].iloc[-6]) - 1.0) * 100.0, 1)
        ret20 = round((c / float(df["Close"].iloc[-21]) - 1.0) * 100.0, 1)
        vs20 = round((c / sma20 - 1.0) * 100.0, 1)
        vs50 = round((c / sma50 - 1.0) * 100.0, 1)
        dist_hi20 = round((c / hi20_prev - 1.0) * 100.0, 1)
        rising50 = sma50 > sma50_prev

        is_breakout = (c > hi20_prev) and (c > sma50) and rising50 and (vol_ratio >= 1.8)
        near_hi20 = (c >= hi20_prev * 0.96) and (c > sma50)
        is_extended = vs50 >= 25.0

        region = "US" if is_us else ("JP" if yf_t.endswith(".T") else "TW" if yf_t.endswith((".TW", ".TWO")) else "KR" if yf_t.endswith(".KS") else "INTL")
        ccy = "USD" if is_us else ("JPY" if region == "JP" else "TWD" if region == "TW" else "KRW" if region == "KR" else "")

        nav_info = CLOSED_END_NAV.get(yf_t)
        nav_prem = round((c / nav_info["nav"] - 1.0) * 100.0, 1) if nav_info else None

        metrics.append({
            "ticker": desk_t,
            "symbol": yf_t,
            "region": region,
            "currency": ccy,
            "date": df.index[-1].date().isoformat(),
            "close": round(c, 2),
            "ret1dPct": ret1,
            "ret5dPct": ret5,
            "ret20dPct": ret20,
            "vs20dPct": vs20,
            "vs50dPct": vs50,
            "distHi20Pct": dist_hi20,
            "sma20": round(sma20, 2),
            "sma50": round(sma50, 2),
            "hi20": round(hi20_prev, 2),
            "rising50": rising50,
            "volRatio": round(vol_ratio, 2),
            "atr14Pct": atr14_pct,
            "stop12": round(c * 0.88, 2),
            "isBreakout": is_breakout,
            "nearHi20": near_hi20,
            "isExtended": is_extended,
            "nav": nav_info["nav"] if nav_info else None,
            "navAsOf": nav_info["asOf"] if nav_info else None,
            "navPremPct": nav_prem,
            "shortFloatPct": None,
            "floatM": None,
            "callIV": None,
            "putIV": None,
            "sec": None,
            "onWatchlist": is_wl,
        })

    # Enrich US stocks with short float + nearest-expiry options IV
    print(f"hunter: enriching {len(us_pairs)} US tickers with short float & options IV...")
    by_desk = {m["ticker"]: m for m in metrics}
    for desk_t, yf_t in us_pairs:
        m = by_desk.get(desk_t)
        if not m:
            continue
        try:
            tk = yf.Ticker(yf_t)
            inf = tk.info or {}
            sf = inf.get("shortPercentOfFloat")
            flt = inf.get("floatShares")
            mcap = inf.get("marketCap")
            m["name"] = inf.get("shortName") or desk_t
            if mcap:
                m["marketCapB"] = round(float(mcap) / 1e9, 1)
            if sf is not None and sf > 0:
                m["shortFloatPct"] = round(float(sf) * 100.0, 1)
            if flt:
                m["floatM"] = round(float(flt) / 1e6, 1)
            exps = tk.options
            if exps:
                ch = tk.option_chain(exps[0])
                if len(ch.calls):
                    m["callIV"] = round(float(ch.calls["impliedVolatility"].median()) * 100.0, 1)
                if len(ch.puts):
                    m["putIV"] = round(float(ch.puts["impliedVolatility"].median()) * 100.0, 1)
                m["nextExpiry"] = exps[0]
        except Exception:
            pass

    # Add clean names for Asia tickers
    ASIA_NAMES = {
        "6324.T": "Harmonic Drive Systems", "2049.TW": "HIWIN Technologies",
        "4583.TW": "Apex Dynamics", "3081.TWO": "LandMark Optoelectronics",
        "2383.TW": "Elite Material", "3661.TW": "Alchip Technologies",
        "005930.KS": "Samsung Electronics", "000660.KS": "SK hynix",
    }
    for m in metrics:
        if not m.get("name"):
            m["name"] = ASIA_NAMES.get(m["ticker"], m["ticker"])

    print(f"hunter: sweeping SEC EDGAR (90d dilution/resale) across {len(us_pairs)} US tickers...")
    sec_map, sec_err = fetch_sec_recent(us_pairs)
    for desk_t, rec in sec_map.items():
        if desk_t in by_desk:
            by_desk[desk_t]["sec"] = rec

    # Assign primary ticket bucket + plain-English note
    for m in metrics:
        dil = (m.get("sec") or {}).get("dilution")
        sf = m.get("shortFloatPct") or 0.0
        mcap_b = m.get("marketCapB") or 0.0
        # Routine mega-cap S-3ASR shelf renewals (>$80B mcap, no 424B sale) are not small-cap dilution traps
        is_routine_shelf = bool(dil) and dil.get("form") == "S-3ASR" and mcap_b >= 80.0
        has_trap = (bool(dil) and not is_routine_shelf) or ((m.get("navPremPct") or 0.0) >= 30.0)
        m["hasTrap"] = has_trap
        m["highSqueeze"] = sf >= 15.0

        reasons = []
        if m["isBreakout"] and m["vs50dPct"] < 30.0:
            m["bucket"] = "breakout"
            reasons.append(f"Passed Strategy B breakout: >20d high ({m['hi20']}) on {m['volRatio']:.2f}x vol, rising 50d.")
            reasons.append(f"Hard -12% stop sits at {m['stop12']}.")
        elif m["isExtended"] and m["ret20dPct"] >= 25.0:
            m["bucket"] = "extended"
            reasons.append(f"Parabolic runner: +{m['ret20dPct']}% in 20d (+{m['vs50dPct']}% above 50d SMA) — do not chase vertically.")
            if dil and not is_routine_shelf:
                reasons.append(f"SEC {dil['form']} filed {dil['date']} — trail stops tightly; do NOT blind-short (66% squeezed).")
        elif has_trap:
            m["bucket"] = "trap"
            if m.get("navPremPct") and m["navPremPct"] >= 30.0:
                reasons.append(f"Trades at +{m['navPremPct']}% premium to reported NAV ({m['nav']}, as of {m['navAsOf']}).")
            if dil:
                reasons.append(f"SEC {dil['form']} filed {dil['date']} ({m['sec']['dilutionCount90d']} in 90d).")
            reasons.append("Backtest guardrail: do NOT blind-short (66% squeezed in 2025-26); wait for SMH tide-out + defined-risk puts.")
        elif (m["nearHi20"] or (-10.0 <= m["vs50dPct"] <= 8.0 and (sf >= 15.0 or m["volRatio"] >= 1.5))):
            m["bucket"] = "coiling"
            if sf >= 15.0:
                reasons.append(f"Coiling with {sf:.1f}% short float — watch trigger above 50d ({m['sma50']}) or 20d high ({m['hi20']}) on >=1.8x vol.")
            else:
                reasons.append(f"Approaching 20d high ({m['hi20']}, {m['distHi20Pct']:+.1f}% away) above rising 50d SMA.")
        else:
            m["bucket"] = "watch"
            reasons.append(f"{m['vs50dPct']:+.1f}% vs 50d SMA; wait for volume breakout above {m['hi20']}.")

        if m["highSqueeze"] and m["bucket"] != "coiling":
            reasons.append(f"Squeeze fuel: {sf:.1f}% of float shorted.")
        if m.get("callIV") and m.get("putIV"):
            skew = round(m["putIV"] - m["callIV"], 1)
            if m["callIV"] >= 90:
                reasons.append(f"High IV (Call {m['callIV']}% / Put {m['putIV']}%) — prefer shares or spreads over naked long options.")
            elif abs(skew) >= 10:
                reasons.append(f"Options IV skew: Call {m['callIV']}% vs Put {m['putIV']}%.")
        m["notes"] = reasons

    print("hunter: polling GitHub Physical AI builder velocity...")
    gh_rows = fetch_github()

    # Sort metrics cleanly: active breakouts, extended runners, traps, coiling, then 20d return
    order = {"breakout": 0, "extended": 1, "trap": 2, "coiling": 3, "watch": 4}
    metrics.sort(key=lambda x: (order.get(x["bucket"], 9), -(x["ret20dPct"] or -999)))

    save_json(YF_BARS_FILE, {"asOf": now_iso(), "bars": yf_bars})
    payload = {
        "asOf": now_iso(),
        "barCount": len(yf_bars),
        "tickerCount": len(metrics),
        "secCovered": len(sec_map),
        "secError": sec_err,
        "counts": {b: sum(1 for m in metrics if m["bucket"] == b) for b in ("breakout", "extended", "trap", "coiling", "watch")},
        "guardrail": BACKTEST_GUARDRAIL,
        "github": gh_rows,
        "rows": metrics,
    }
    save_json(HUNTER_FILE, payload)
    print(f"hunter: saved {len(metrics)} tickers ({payload['counts']}) + {len(gh_rows)} GitHub repos -> {HUNTER_FILE.name}")
    return payload


def print_brief(data):
    if not data:
        print("hunter: no cached data (run python3 desk/hunter.py)")
        return
    c = data.get("counts") or {}
    print(f"=== TRADE HUNTER ({data.get('asOf', '')[:16]}Z) · {data.get('tickerCount')} tickers · "
          f"breakout={c.get('breakout',0)} extended={c.get('extended',0)} trap={c.get('trap',0)} coiling={c.get('coiling',0)} ===")
    for b in ("breakout", "extended", "trap", "coiling"):
        hits = [r for r in data.get("rows", []) if r.get("bucket") == b]
        if not hits:
            continue
        print(f"\n[{b.upper()}]")
        for r in hits[:8]:
            sf = f" SF={r['shortFloatPct']}%" if r.get("shortFloatPct") else ""
            iv = f" IV={r['callIV']}/{r['putIV']}%" if r.get("callIV") else ""
            dil = f" SEC:{r['sec']['dilution']['form']}({r['sec']['dilution']['date']})" if (r.get("sec") or {}).get("dilution") else ""
            nav = f" NAV+{r['navPremPct']}%" if r.get("navPremPct") else ""
            print(f"  {r['symbol']:9s} {r['close']:>8.2f} {r['currency']:3s} | 20d={r['ret20dPct']:+6.1f}% | vs50d={r['vs50dPct']:+5.1f}% | vol={r['volRatio']:.2f}x{sf}{iv}{nav}{dil}")
    gh = data.get("github") or []
    if gh:
        print("\n[GITHUB PHYSICAL AI BUILDER VELOCITY]")
        for g in gh:
            if g.get("stars"):
                d = f" (+{g['deltaStars']} since {g['deltaSince']})" if g.get("deltaStars") is not None else ""
                print(f"  {g['label']:10s}: {g['stars']:>6} stars | {g['forks']:>5} forks | pushed {g['pushed']}{d}")


def main():
    ap = argparse.ArgumentParser(description="Free Trade Hunter: yfinance + SEC EDGAR + GitHub velocity")
    ap.add_argument("--brief", action="store_true", help="Print a concise reading brief")
    ap.add_argument("--offline", action="store_true", help="Read cached hunter.json without fetching")
    args = ap.parse_args()
    data = load_json(HUNTER_FILE, None) if args.offline else run()
    if args.brief or args.offline:
        print_brief(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
