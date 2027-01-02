"""Private, offline reading page. Never write the public projection or change a call."""
import json
import plistlib
import re
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from common import POSTS_DIR, PRICES_DIR, SITE, STATE_FILE, STORE, load_json, watchlist

PAGE = SITE / "desk.js"
MYT = timezone(timedelta(hours=8))


def review_schedule():
    """Only the regular slot belongs on the private reader, never the job's arguments."""
    path = Path.home() / "Library" / "LaunchAgents" / "com.aie.desk-agent-weekly-update.plist"
    try:
        intervals = plistlib.loads(path.read_bytes())["StartCalendarInterval"]
        slot = intervals[0] if isinstance(intervals, list) else intervals
        return {"weekday": slot["Weekday"] % 7, "hour": slot["Hour"], "minute": slot["Minute"]}
    except (OSError, ValueError, KeyError, TypeError, IndexError, plistlib.InvalidFileException):
        return None


def local(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(MYT)


def issue_quotes(issue):
    """Read only matching idea quotes from this issue's immutable snapshot."""
    frozen = load_json(PRICES_DIR / (issue["date"] + ".json"), {})
    stamp = frozen.get("asOf")
    if not stamp or local(stamp).date().isoformat() != issue["date"]:
        return None
    prices = {}
    for idea in issue.get("ideas", []):
        quote = frozen.get("prices", {}).get(idea["ticker"]) or {}
        if quote.get("price") is not None and quote.get("currency") == idea.get("currency"):
            prices[idea["ticker"]] = quote["price"]
    return {"at": stamp, "prices": prices}


def last_timeout(last_pass):
    """A watchdog exit leaves no pass in state. Expose only its timestamp."""
    log = Path.home() / "Library" / "Logs" / "desk-collect.log"
    try:
        end = log.stat()
        if last_pass and end.st_mtime <= local(last_pass).timestamp():
            return None
        with log.open("rb") as f:
            f.seek(max(0, end.st_size - 320))
            if f.read().strip().split(b"\n")[-1].startswith(b"collector ran over "):
                return datetime.fromtimestamp(end.st_mtime, timezone.utc).isoformat()
    except OSError:
        pass
    return None


def pass_summary(state):
    passes = state.get("passHistory", [])
    if not passes:
        return None
    # A later crawl must never stand in for the morning assessment.
    path = STORE / "daily.txt"
    note = path.read_text(encoding="utf-8") if path.exists() else ""
    stamp = re.match(r"(\d{1,2} \w{3} \d{4}) \((\d\d:\d\d) MYT\)", note)
    mornings = [p for p in passes if 6 <= local(p["at"]).hour < 13]
    day = local((mornings or passes)[-1]["at"])
    matches = [p for p in mornings if stamp and local(p["at"]).date() == day.date()
               and stamp[1].zfill(11) == day.strftime("%d %b %Y") and local(p["at"]).strftime("%H:%M") <= stamp[2]]
    summary = dict((matches or mornings or passes)[-1])
    if matches:
        summary["review"] = stamp[2]
        count = re.search(r"read (\d+) (?:X )?posts", note, re.I)
        if count:
            summary["read"] = int(count[1])
        if re.search(r"nothing material|no material change", note, re.I):
            summary["quiet"] = True
        partial = re.search(r"\b1 partial @(\w+)", note)
        if partial and partial[1] in summary.get("failed", []):
            summary.setdefault("partial", [partial[1]])
    return summary


def source_note(at, roster):
    """Pick one attributable, recent public observation. Never export post bodies."""
    end = local(at)
    start = end - timedelta(days=1)
    paths = {POSTS_DIR / d.strftime("posts-%Y-%m.json") for d in (start, end)}
    handles = {a["handle"].lower() for a in roster}
    posts = {p["url"]: p for path in paths for p in load_json(path, [])
             if p.get("via") == "timeline" and p.get("kind") == "post" and p.get("paid") is False
             and not p.get("repostedBy") and p.get("postedAt")
             and (p.get("author") or "").lower() in handles and p.get("collectedAt") and p["collectedAt"] <= at
             and re.fullmatch(r"https://x\.com/\w+/status/\d+", p.get("url") or "")}
    exclude = set(watchlist())
    aliases = load_json(STORE / "book.json", {}).get("aliases", {})
    exclude.update(alias for alias, t in aliases.items() if t in exclude and alias)
    exclude.update(t.split(".")[0] for t in list(exclude) if "." in t)
    options = []
    for p in posts.values():
        if not start <= local(p["postedAt"]) <= end:
            continue
        # A link to the author's own thread keeps the original URL and date.
        src = posts.get((p.get("text") or "").strip(), p)
        if src["author"] != p["author"] or src.get("replyTo"):
            continue
        body = src.get("text") or ""
        if any(re.search(r"(?<!\w)" + re.escape(t) + r"(?!\w)", body, re.I) for t in exclude):
            continue
        topic = re.search(r"\b(robots?|robotics|humanoids?|deployments?)\b", body, re.I)
        if not topic and not re.search(r"\b(revenue|sales|orders|shipments|capacity|guidance|earnings|capex)\b", body, re.I):
            continue
        # At most one complete short excerpt, explicitly quoted and attributed.
        excerpt = next((line.strip() for line in body.splitlines()
                        if 24 <= len(line.strip()) <= 170 and not re.search(r"https?://|^@|^RT ", line)
                        and re.search(r"(robot|humanoid|deploy|revenue|sales|orders|shipments|capacity|guidance|earnings|capex)", line, re.I)), None)
        if excerpt:
            robot = bool(re.search(r"robot|humanoid", excerpt, re.I))
            options.append((robot, "?" in body, p["postedAt"], {
                "author": src["author"], "at": src["postedAt"], "url": src["url"],
                "sharedAt": p["postedAt"], "sharedUrl": p["url"], "excerpt": excerpt,
                "robotics": robot}))
    return max(options, key=lambda o: o[:3])[-1] if options else None


def observation(snap, levels, state, ideas):
    """Keep only observed checks, keyed to the quote and the then-current levels."""
    from alerts import boundary
    rows = {}
    for i in ideas:
        t = i["ticker"]
        q, lv = snap.get("prices", {}).get(t, {}), levels.get(t)
        zone = state.get("alertZones", {}).get(t, {})
        if not lv or not lv.get("buyBelow") or q.get("price") is None or q.get("currency") != lv.get("currency"):
            continue
        if zone.get("source") != lv.get("source") or zone.get("price") != q["price"]:
            continue
        rows[t] = {"price": q["price"], "limit": lv["buyBelow"], "currency": lv["currency"],
                   "zone": zone["zone"], "line": boundary(lv, zone["zone"], False)}
    return {"at": snap.get("asOf"), "rows": rows}


def read_page():
    if not PAGE.exists():
        return {}
    return json.loads(PAGE.read_text(encoding="utf-8").split("window.DESK = ", 1)[1].strip().rstrip(";"))


def write_page(desk):
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=SITE, delete=False) as f:
        f.write("// Generated by desk/build.py from desk/memos and desk/store. Do not edit by hand.\nwindow.DESK = ")
        json.dump(desk, f, indent=1, ensure_ascii=False)
        f.write(";\n")
    Path(f.name).replace(PAGE)


def update(desk, state, check=None):
    panel = desk.setdefault("reading", {})
    panel["reviewSlot"] = review_schedule()
    desk["alerts"] = load_json(STORE / "alerts.json", [])[-20:][::-1]
    estimate = panel.get("estimate")
    if estimate and not any(a["ticker"] == estimate["ticker"] and a["at"] == estimate["at"] for a in desk["alerts"]):
        panel.pop("estimate")
    if check is not None:
        # Alert checks can run mid-collection. Keep the last completed pass intact.
        if check["at"] and check["rows"]:
            recent = [x for x in panel.get("checks", []) if x["at"] != check["at"]]
            panel["checks"] = (recent + [check])[-20:]
        return
    daily = pass_summary(state)
    panel["daily"] = daily
    panel["source"] = source_note(daily["at"], desk["analysts"]) if daily else None
    if state.get("passHistory"):
        desk["collectorLastRun"] = state.get("lastRun")
        desk["trust"]["x"] = feed_health(state, desk["analysts"])
        panel["timeout"] = last_timeout(state["passHistory"][-1]["at"])


def feed_health(state, roster):
    handles = [a["handle"] for a in roster]
    fails = state.get("failures") or {}
    health = state.get("health") or {}
    failed = [h for h in handles if (fails.get(h) or 0) > 0]
    last = (state.get("passHistory") or [{}])[-1]
    return {"status": "err" if len(failed) > 3 else "warn" if failed else "ok",
            "lastRun": last.get("at", state.get("lastRun")), "ok": len(handles) - len(failed),
            "total": len(handles), "failed": failed, "lastAdded": last.get("added", state.get("lastAdded")),
            "handles": {h: health.get(h) or {"fails": fails.get(h, 0)} for h in handles},
            "passes": (state.get("passHistory") or [])[-8:]}


def refresh(state=None, snap=None, levels=None):
    """Refresh just the private display after collection or alerts, without a new build."""
    try:
        desk = read_page()
        if not desk.get("issue"):
            return
        state = state if state is not None else load_json(STATE_FILE, {})
        check = observation(snap, levels, state, desk["issue"]["ideas"]) if snap else None
        update(desk, state, check)
        write_page(desk)
    except Exception as exc:
        print("WARNING: private reading page refresh failed:", exc)
