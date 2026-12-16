#!/usr/bin/env python3
"""The honest record (since 5 Dec 2026). Called by desk/build.py; nothing here
fetches, and nothing here is edited by hand.

    ideas       every buy / hold / avoid / exit view the weekly issues have
                published, replayed from desk/issues/*.json. A view opens the
                first issue that carries it and closes when an issue drops it,
                turns it the other way (a positive view becoming avoid/exit),
                or, for a short-term idea, when its `until` date passes.
    entry       the first daily close AFTER the issue's date (a reader could
                not have bought at an earlier price), with SMH's close on the
                same day. Once found, an entry is stored and never recomputed.
                Without a daily close in history.json, the first dated price
                snapshot after the issue is used and marked "approx".
    score       excess return against SMH, signed by direction: a buy or hold
                earns the stock's move minus SMH's; an avoid or exit earns SMH's
                move minus the stock's. Local currency, no FX.
    worst fall  an equal-weight paper list of the open buy/hold ideas, in
                percentages only (a measuring device, never sizing), against
                SMH over the same days.
    fund        the model fund (since 6 Dec 2026): each issue's `fund` block sets
                target weights in % of a paper fund (cash allowed). The fund moves
                to them at the first SMH close after the issue's date and drifts
                with prices until the next one. Its return and worst fall are
                shown against SMH. Percentages only, never an amount.
    forecasts   dated yes/no questions with a probability and a base rate;
                resolved by a later issue or event file. Brier score against
                the base rate's Brier score.
    legacy      the Sep-Dec 2026 scorecard (calls.json) and analyst record
                (stances.json) are frozen at the 5 Dec 2026 snapshot, with rows
                on suspect price listings left out of the analyst scores.

Research support, not advice.
"""
import hashlib
from datetime import date

from common import INTEGRITY, PRICES_DIR, SPLITS, STORE, load_json, save_json

LEDGER = STORE / "ledger.json"
BENCH = "SMH"
FREEZE = "2026-12-05"           # the last legacy memo; the new record starts from the first issue
POSITIVE = {"buy", "hold"}
NEGATIVE = {"short", "avoid", "exit"}


def direction(verdict):
    return 1 if verdict in POSITIVE else -1


def split_factor(t, start, end):
    f = 1.0
    for day, ratio in SPLITS.get(t, []):
        if start < day <= end:
            f *= ratio
    return f


def suspect():
    return {t for t, r in load_json(INTEGRITY, {"rows": {}}).get("rows", {}).items()
            if r.get("status") == "open" and r.get("level") == "suspect"}


def fid(made, q):
    return hashlib.sha1("{}|{}".format(made, q.strip()).encode("utf-8")).hexdigest()[:10]


# ---------------------------------------------------------------- prices

class Prices:
    """Daily closes from history.json (the sheet's price_history tab, which the
    sheet restates in today's shares after a split), and dated snapshots for
    names the tab does not carry. Every stored price carries its `basis`: the
    day whose share count it is in (for a daily close, the newest bar when it
    was read; for a snapshot, the snapshot's day). common.SPLITS restates a
    price from one basis to another when a return is worked out."""

    def __init__(self, bars, snaps_dir=PRICES_DIR):
        self.bars = {t: [(d, c) for d, c in v if c] for t, v in (bars or {}).items()}
        self.snaps = sorted(snaps_dir.glob("2*.json"))
        self._cache = {}

    def _snap(self, f):
        if f not in self._cache:
            self._cache[f] = load_json(f, {}).get("prices", {})
        return self._cache[f]

    def basis(self, t, how, day):
        return self.bars[t][-1][0] if how == "close" and self.bars.get(t) else day

    def close_after(self, t, day):
        """(date, price, how) for the first close strictly after `day`, or None.
        A name with daily closes waits for them; only a name without any uses
        the next weekly snapshot, marked approx."""
        if self.bars.get(t):
            for d, c in self.bars[t]:
                if d > day:
                    return d, c, "close"
            return None
        for f in self.snaps:
            if f.stem > day:
                p = (self._snap(f).get(t) or {}).get("price")
                if p:
                    return f.stem, p, "approx"
        return None

    def asof(self, t, day):
        """(date, close) on `day` or the last one before it."""
        best = None
        for d, c in self.bars.get(t, []):
            if d > day:
                break
            best = (d, c)
        if best or self.bars.get(t):
            return best
        for f in reversed(self.snaps):
            if f.stem <= day:
                p = (self._snap(f).get(t) or {}).get("price")
                if p:
                    return f.stem, p
        return None

    def now(self, t, latest):
        """Newest (date, price, from): the last daily close, else the latest prices file."""
        if self.bars.get(t):
            d, c = self.bars[t][-1]
            return d, c, "close"
        p = ((latest or {}).get("prices", {}).get(t) or {}).get("price")
        if p:
            return (latest.get("asOf") or "")[:10], p, "latest"
        return None


# ---------------------------------------------------------------- legacy freeze

def freeze_legacy(calls, stances, snap):
    """Close what is still open in the Sep-Dec 2026 records at the freeze
    snapshot. Runs once; returns what it changed."""
    changed = []
    p = snap.get("prices", {})
    bench = (p.get(BENCH) or {}).get("price")
    for c in calls:
        if not c.get("closed"):
            c["closed"] = {"date": FREEZE, "price": (p.get(c["ticker"]) or {}).get("price"), "benchPrice": bench,
                           "reason": "legacy record frozen on 5 Dec 2026; the new record starts from the blind re-check"}
            changed.append("legacy call closed: " + c["ticker"])
    bad = suspect()
    for r in stances:
        if not r.get("ended"):
            r["ended"] = {"date": FREEZE, "price": (p.get(r["ticker"]) or {}).get("price"), "benchPrice": bench,
                          "reason": "legacy record frozen on 5 Dec 2026"}
        if r["ticker"] in bad and not r.get("excluded"):
            r["excluded"] = "the sheet's price row for {} failed a data check (see integrity.json); not scored".format(r["ticker"])
            changed.append("legacy stance excluded: @{} {}".format(r["handle"], r["ticker"]))
    return changed


# ---------------------------------------------------------------- replay

def replay(issues, today, stored):
    """Rebuild the ideas from the issues, oldest first, keeping any entry or
    exit already stored for the same idea."""
    keep = {i["id"]: i for i in stored.get("ideas", [])}
    ideas, live = [], {}

    def close(idea, day, why):
        idea["closedOn"], idea["reason"] = day, why
        live.pop(idea["ticker"], None)

    for iss in sorted(issues, key=lambda x: x["date"]):
        d = iss["date"]
        rows = {r["ticker"]: r for r in iss.get("ideas", [])}
        for t, idea in list(live.items()):
            if idea.get("until") and idea["until"] < d:
                close(idea, idea["until"], "short-term horizon ended")
                continue
            r = rows.get(t)
            if r is None:
                close(idea, d, "dropped in the {} issue".format(d))
            elif direction(r["verdict"]) != idea["direction"]:
                close(idea, d, "turned to {} in the {} issue".format(r["verdict"], d))
        for t, r in rows.items():
            if t in live:
                idea = live[t]
                last = idea["steps"][-1]
                if (r["verdict"], r["horizon"]) != (last["verdict"], last["horizon"]):
                    idea["steps"].append({"date": d, "verdict": r["verdict"], "horizon": r["horizon"]})
                idea.update(verdict=r["verdict"], horizon=r["horizon"], confidence=r.get("confidence"),
                            until=r.get("until") if r["horizon"] == "short" else None, name=r["name"])
                continue
            iid = "{}|{}".format(t, d)
            old = keep.get(iid, {})
            idea = {"id": iid, "ticker": t, "name": r["name"], "currency": r.get("currency"), "opened": d,
                    "direction": direction(r["verdict"]), "verdict": r["verdict"], "horizon": r["horizon"],
                    "confidence": r.get("confidence"), "until": r.get("until") if r["horizon"] == "short" else None,
                    "steps": [{"date": d, "verdict": r["verdict"], "horizon": r["horizon"]}],
                    "entry": old.get("entry"), "closedOn": None, "reason": None, "exit": None}
            ideas.append(idea)
            live[t] = idea
    for idea in list(live.values()):
        if idea.get("until") and idea["until"] < today:
            close(idea, idea["until"], "short-term horizon ended")
    for idea in ideas:
        old = keep.get(idea["id"], {})
        if idea.get("closedOn") and old.get("closedOn") == idea["closedOn"]:
            idea["exit"] = old.get("exit")
    return ideas


def gather_forecasts(issues, events, stored):
    keep = {f["id"]: f for f in stored.get("forecasts", [])}
    out, by_q = {}, {}
    for iss in sorted(issues, key=lambda x: x["date"]):
        rows = [(None, f) for f in iss.get("forecasts", [])] + \
               [(r["ticker"], f) for r in iss.get("ideas", []) for f in r.get("forecasts", [])]
        for t, f in rows:
            i = fid(iss["date"], f["q"])
            if i in out:
                continue
            rec = {"id": i, "made": iss["date"], "ticker": t, "q": f["q"], "p": f["p"], "base": f.get("base"),
                   "by": f.get("by"), "source": f.get("source"), "outcome": None, "resolvedOn": None, "resolvedSource": None}
            out[i] = rec
            by_q.setdefault(f["q"].strip(), []).append(rec)
    for doc in sorted(list(issues) + list(events), key=lambda x: x["date"]):
        for r in doc.get("resolved", []):
            targets = [out[r["id"]]] if r.get("id") in out else by_q.get((r.get("q") or "").strip(), [])
            for rec in targets:
                if rec["outcome"] is None and rec["made"] <= doc["date"]:
                    rec.update(outcome=bool(r["outcome"]), resolvedOn=doc["date"], resolvedSource=r.get("source"))
    for i, rec in out.items():                      # an outcome once recorded is kept even if a later file drops it
        old = keep.get(i)
        if old and old.get("outcome") is not None and rec["outcome"] is None:
            rec.update(outcome=old["outcome"], resolvedOn=old["resolvedOn"], resolvedSource=old.get("resolvedSource"))
    return sorted(out.values(), key=lambda x: (x["made"], x["id"]))


# ---------------------------------------------------------------- scoring

def _priced(px, t, day):
    """Entry or exit for `t` after `day`, with SMH on the same date."""
    hit = px.close_after(t, day)
    if not hit:
        return None
    b = px.asof(BENCH, hit[0])
    if not b:
        return None
    return {"date": hit[0], "price": hit[1], "how": hit[2], "basis": px.basis(t, hit[2], hit[0]),
            "bench": b[1], "benchDate": b[0]}


def fill_prices(ideas, px):
    bad = suspect()
    for idea in ideas:
        t = idea["ticker"]
        if t in bad:
            idea["note"] = "price row failed a data check; not scored until cleared"
            continue
        if not idea.get("entry"):
            idea["entry"] = _priced(px, t, idea["opened"])
        if idea.get("closedOn") and not idea.get("exit") and idea.get("entry"):
            idea["exit"] = _priced(px, t, idea["closedOn"])


def mark(idea, px, latest):
    """Return, SMH's return and the signed excess, in % (None until priced)."""
    e = idea.get("entry")
    if not e or idea.get("note"):
        return None
    t = idea["ticker"]
    if idea.get("exit"):
        x = idea["exit"]
        day, end, bend, end_basis = x["date"], x["price"], x["bench"], x.get("basis", x["date"])
    elif idea.get("closedOn"):
        return None                                   # closed; waiting for the first close after
    else:
        now = px.now(t, latest)
        if not now:
            return None
        day, end, how = now
        end_basis = px.basis(t, how, day)
        if how == "latest":
            b = ((latest or {}).get("prices", {}).get(BENCH) or {}).get("price")
        else:
            b = (px.asof(BENCH, day) or (None, None))[1]
        if not b:
            return None
        bend = b
    ret = end * split_factor(t, e.get("basis", e["date"]), end_basis) / e["price"] - 1
    bret = bend / e["bench"] - 1
    return {"asOf": day, "ret": round(100 * ret, 1), "benchRet": round(100 * bret, 1),
            "excess": round(100 * idea["direction"] * (ret - bret), 1)}


def nav(ideas, px):
    """An equal-weight paper list of the buy/hold ideas while each was live,
    day by day on SMH's calendar, from daily closes only (ideas without them
    are named in leftOut). Percentages only: a measuring device, never sizing.
    Returns both paths and the worst fall from a peak."""
    longs = [i for i in ideas if i["direction"] > 0 and i.get("entry") and not i.get("note") and px.bars.get(i["ticker"])]
    left_out = sorted({i["ticker"] for i in ideas if i["direction"] > 0 and i.get("entry") and not px.bars.get(i["ticker"])})
    if not longs or not px.bars.get(BENCH):
        return {"days": 0, "leftOut": left_out}
    start = min(i["entry"]["date"] for i in longs)
    days = [d for d, _ in px.bars[BENCH] if d > start]
    if not days:
        return {"days": 0, "start": start, "leftOut": left_out}

    def ref(i, d):
        # price of idea i on day d, in today's (adjusted) shares
        if d <= i["entry"]["date"]:
            e = i["entry"]
            return e["price"] / split_factor(i["ticker"], e.get("basis", e["date"]), px.bars[i["ticker"]][-1][0])
        hit = px.asof(i["ticker"], d)
        return hit[1] if hit else None

    v = b = 1.0
    path = [(start, 1.0, 1.0)]
    prev = start
    for d in days:
        rets = []
        for i in longs:
            end = (i.get("exit") or {}).get("date") or "9999-12-31"
            if i["entry"]["date"] < d and prev < end:
                p0, p1 = ref(i, max(prev, i["entry"]["date"])), ref(i, min(d, end))
                if p0 and p1:
                    rets.append(p1 / p0 - 1)
        v *= 1 + (sum(rets) / len(rets) if rets else 0)
        b0, b1 = px.asof(BENCH, prev), px.asof(BENCH, d)
        if b0 and b1:
            b *= b1[1] / b0[1]
        path.append((d, round(v, 4), round(b, 4)))
        prev = d

    def worst(vals):
        peak, dd = vals[0], 0.0
        for x in vals:
            peak = max(peak, x)
            dd = min(dd, x / peak - 1)
        return round(100 * dd, 1)

    return {"days": len(path) - 1, "start": start, "ret": round(100 * (path[-1][1] - 1), 1),
            "benchRet": round(100 * (path[-1][2] - 1), 1), "worst": worst([x[1] for x in path]),
            "benchWorst": worst([x[2] for x in path]), "path": path, "leftOut": left_out}


def fund(issues, px):
    """The model fund (Long/Short + cash): rebalance to each issue's target
    weights at the first SMH close after the issue, hold (and drift) until the
    next. Each weight row has side 'long' (default) or 'short'; long + short +
    cash = 100%. Longs hold shares u = alloc/p; shorts hold collateral alloc and
    earn -1x the stock's return (val = alloc * max(0, 2 - p_now / p_entry)).
    Weights of a name without daily closes sit in cash and are named in leftOut.
    Local currency, no FX, no costs. Percentages only, never an amount."""
    plans = [(x["date"], x["fund"]) for x in sorted(issues, key=lambda x: x["date"]) if x.get("fund")]
    if not plans or not px.bars.get(BENCH):
        return None
    days = [d for d, _ in px.bars[BENCH] if d > plans[0][0]]
    target = plans[-1][1]
    out = {"target": target, "targetFrom": plans[-1][0], "days": 0, "rebalances": [], "leftOut": []}
    if not days:
        out["note"] = "waits for its first close after {}".format(plans[0][0])
        return out
    price = lambda t, d: (px.asof(t, d) or (None, None))[1]
    longs, shorts = {}, {}   # longs: {t: units}; shorts: {t: (alloc, entry_price)}
    cash, v, b0, path, pi, left = 1.0, 1.0, None, [], 0, set()
    long_pnl, short_pnl = 0.0, 0.0
    prev_long_val, prev_short_val = {}, {}

    def leg_val(d):
        lv = {t: u * (price(t, d) or 0) for t, u in longs.items()}
        sv = {}
        for t, (alloc, p0) in shorts.items():
            p1 = price(t, d)
            sv[t] = max(0.0, alloc * (2.0 - p1 / p0)) if p1 and p0 else alloc
        return lv, sv

    for d in days:
        if longs or shorts or path:
            lv, sv = leg_val(d)
            for t, val in lv.items():
                if t in prev_long_val:
                    long_pnl += val - prev_long_val[t]
            for t, val in sv.items():
                if t in prev_short_val:
                    short_pnl += val - prev_short_val[t]
            v = cash + sum(lv.values()) + sum(sv.values())
            prev_long_val, prev_short_val = lv, sv
        else:
            v = 1.0
        if pi < len(plans) and plans[pi][0] < d:
            while pi + 1 < len(plans) and plans[pi + 1][0] < d:
                pi += 1
            plan = plans[pi][1]
            longs, shorts = {}, {}
            cash = v * float(plan.get("cash") or 0) / 100.0
            for w in plan.get("weights", []):
                side = (w.get("side") or "long").lower()
                alloc = v * float(w["weight"]) / 100.0
                p = price(w["ticker"], d) if px.bars.get(w["ticker"]) else None
                if p:
                    if side == "short":
                        shorts[w["ticker"]] = (alloc, p)
                    else:
                        longs[w["ticker"]] = alloc / p
                else:
                    cash += alloc
                    left.add(w["ticker"])
            prev_long_val, prev_short_val = leg_val(d)
            out["rebalances"].append({"date": d, "issue": plans[pi][0]})
            pi += 1
        b = price(BENCH, d)
        b0 = b0 or b
        path.append((d, round(v, 4), round(b / b0, 4)))

    def worst(vals):
        peak, dd = vals[0], 0.0
        for x in vals:
            peak = max(peak, x)
            dd = min(dd, x / peak - 1)
        return round(100 * dd, 1)

    last = days[-1]
    lv_last, sv_last = leg_val(last)
    now_w = {}
    for t, val in lv_last.items():
        now_w[t] = round(100 * val / v, 1) if v else 0.0
    now_s = {}
    for t, val in sv_last.items():
        now_s[t] = round(100 * val / v, 1) if v else 0.0
    long_exp = round(sum(now_w.values()), 1)
    short_exp = round(sum(now_s.values()), 1)
    out.update(
        start=path[0][0], days=len(path) - 1,
        ret=round(100 * (path[-1][1] - 1), 1),
        benchRet=round(100 * (path[-1][2] - 1), 1),
        worst=worst([x[1] for x in path]),
        benchWorst=worst([x[2] for x in path]),
        path=path, leftOut=sorted(left),
        attribution={"longPts": round(100 * long_pnl, 1), "shortPts": round(100 * short_pnl, 1)},
        exposure={"long": long_exp, "short": short_exp,
                  "gross": round(long_exp + short_exp, 1), "net": round(long_exp - short_exp, 1)},
        now={"cash": round(100 * cash / v, 1) if v else None, "weights": now_w, "shorts": now_s},
    )
    return out


def score_forecasts(fc):
    done = [f for f in fc if f.get("outcome") is not None]
    if not done:
        return {"made": len(fc), "resolved": 0}
    brier = sum((f["p"] - f["outcome"]) ** 2 for f in done) / len(done)
    based = [f for f in done if isinstance(f.get("base"), (int, float))]
    bb = sum((f["base"] - f["outcome"]) ** 2 for f in based) / len(based) if based else None
    right = sum(1 for f in done if (f["p"] >= 0.5) == bool(f["outcome"]))
    return {"made": len(fc), "resolved": len(done), "right": right, "brier": round(brier, 3),
            "baseBrier": round(bb, 3) if bb is not None else None,
            "skill": round(1 - brier / bb, 2) if bb else None}


def summarise(rows):
    def block(xs):
        closed = [x for x in xs if x["closedOn"] and x.get("mark")]
        live = [x for x in xs if not x["closedOn"] and x.get("mark")]
        out = {"open": sum(1 for x in xs if not x["closedOn"]), "closed": sum(1 for x in xs if x["closedOn"])}
        if closed:
            ex = [x["mark"]["excess"] for x in closed]
            out.update(closedHit=sum(1 for v in ex if v > 0), closedAvg=round(sum(ex) / len(ex), 1))
        if live:
            ex = [x["mark"]["excess"] for x in live]
            out.update(openAhead=sum(1 for v in ex if v > 0), openAvg=round(sum(ex) / len(ex), 1))
        return out
    first = lambda x: x["steps"][0]["horizon"]        # scored under the horizon it opened with, so a later switch cannot flatter it
    return {"all": block(rows), "long": block([x for x in rows if first(x) == "long"]),
            "short": block([x for x in rows if first(x) == "short"])}


def update(issues, events, bars, latest, today=None):
    """Replay, price, score and save. Returns what the page needs."""
    today = today or date.today().isoformat()
    stored = load_json(LEDGER, {})
    ideas = replay(issues, today, stored)
    px = Prices(bars)
    fill_prices(ideas, px)
    fc = gather_forecasts(issues, events, stored)
    out = {"started": stored.get("started") or (min(i["date"] for i in issues) if issues else None),
           "legacyFrozen": stored.get("legacyFrozen"), "ideas": ideas, "forecasts": fc}
    save_json(LEDGER, out)
    rows = []
    for i in ideas:
        rows.append(dict(i, mark=mark(i, px, latest)))
    return {"started": out["started"], "legacyFrozen": out["legacyFrozen"], "ideas": rows,
            "summary": summarise(rows), "list": nav(ideas, px), "fund": fund(issues, px), "forecasts": fc, "forecastScore": score_forecasts(fc)}


def note_frozen(day):
    st = load_json(LEDGER, {})
    if not st.get("legacyFrozen"):
        st["legacyFrozen"] = day
        save_json(LEDGER, st)
