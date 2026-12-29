#!/usr/bin/env python3
"""The collector. Runs twice a day on its own, 10:00 and 23:00 MYT (launchd) and does two things:

1. Reads each analyst's public X timeline (desk/analysts.json) through the
   free fxtwitter API and saves any new posts.
2. Picks up whatever the operator forwarded to the Telegram bot since the last
   run (links, pasted text, screenshots; subscriber-only posts and replies
   included) and saves those too, replying "saved" to each.

After that, every run checks price alerts (desk/alerts.py) and the SEC radar
(desk/filings.py: share sales, insider trades, late notices; it skips with a
reminder until SEC_CONTACT is in desk/.env), then reads the tape
(desk/tape.py: the Taiwan panel's monthly revenue from the exchange's official
table, checked against its open-data feed; sends nothing).

Nothing is judged here. Posts land verbatim in desk/store/posts/; the memo run
decides what matters. The collector starts, works, and exits: there is no
long-running bot to crash.

    python3 desk/collect.py            normal run
    python3 desk/collect.py --days 14  backfill further on a first run
    python3 desk/collect.py --skip-if-recent 60   do nothing if a run finished in the last hour (the digest uses this)
"""
import argparse
import os
import re
import signal
import sys
import threading
import time
import urllib.error
import urllib.parse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from common import (MEDIA_DIR, POSTS_DIR, STATE_FILE, DESK, Telegram,
                    get_json, load_env, load_json, now_iso, save_json)

TIMELINE = "https://api.fxtwitter.com/2/profile/{h}/statuses?with_replies=true"   # replies too (4 Nov 2026 fix)
STATUS = "https://api.fxtwitter.com/{u}/status/{i}"
STATUS_RE = re.compile(r"(?:twitter\.com|x\.com|fxtwitter\.com|fixupx\.com)/([A-Za-z0-9_]+)/status/(\d+)")
MAX_PAGES = 6
FAIL_ALERT_AFTER = 2      # consecutive failed runs (~24 hours at two runs a day) before a Telegram alert
SEEN_CAP = 50000
RETRIES = 5               # fxtwitter returns spurious 404/5xx/resets; retry before counting a failure
MAX_PARENT_FETCH = 12     # cap missing self-thread parent fetches per handle per run
RUN_LIMIT = 15 * 60       # whole run; past this the process exits so launchd can start the next one
STAGE_LIMIT = 180         # one timeline, the Telegram inbox, or the alert check


# ---------------------------------------------------------------- time limits

class StageTimeout(Exception):
    """A whole stage expired. Retrying an individual request cannot help."""


@contextmanager
def stage_limit(seconds, what):
    """Raise StageTimeout if the block runs longer than `seconds`, so one stuck
    step is skipped like any other failure and the rest of the run goes on."""
    def on_alarm(signum, frame):
        raise StageTimeout("{} took over {}s".format(what, seconds))
    old = signal.signal(signal.SIGALRM, on_alarm)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old)


def start_watchdog():
    """Last resort: a call stuck below Python's reach (a DNS lookup after the Mac
    wakes) cannot be interrupted by a signal. launchd will not start a second
    copy while this one lives, so after RUN_LIMIT the process ends itself.
    Nothing is saved on this path; the next run collects the same posts again."""
    def stop():
        print("collector ran over {}s and was stopped; nothing saved this run".format(RUN_LIMIT), flush=True)
        os._exit(3)
    t = threading.Timer(RUN_LIMIT, stop)
    t.daemon = True
    t.start()


# ---------------------------------------------------------------- shaping

def _iso(ts):
    try:
        return datetime.fromtimestamp(int(ts), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return None


def _media(t):
    m = t.get("media") or {}
    return [x.get("url") for x in (m.get("all") or m.get("photos") or []) if x.get("url")]


def shape(t, via, handle=None):
    """One fxtwitter status (timeline or single-status format) -> our record."""
    author = (t.get("author") or {}).get("screen_name")
    rep = t.get("replying_to")
    reply_to = None
    if isinstance(rep, dict):
        reply_to = {"author": rep.get("screen_name"), "url": rep.get("url")}
    elif rep:
        st = t.get("replying_to_status")
        reply_to = {"author": rep, "url": "https://x.com/{}/status/{}".format(rep, st) if st else None}
    q = t.get("quote")
    quote = None
    if q:
        quote = {"author": (q.get("author") or {}).get("screen_name"),
                 "url": q.get("url"), "text": (q.get("text") or "").strip()}
    reposted_by = (t.get("reposted_by") or {}).get("screen_name")
    return {
        "id": str(t.get("id")),
        "url": t.get("url") or "https://x.com/{}/status/{}".format(author, t.get("id")),
        "author": author,
        "repostedBy": reposted_by if reposted_by and reposted_by != author else None,
        "postedAt": _iso(t.get("created_timestamp")),
        "text": (t.get("text") or "").strip(),
        "quote": quote,
        "replyTo": reply_to,
        "media": _media(t),
        "via": via,
        "kind": "post",
        "paid": False,
        "collectedAt": now_iso(),
    }


def fetch_status(user, sid):
    """Single post via fxtwitter, or None if it can't be read (deleted,
    protected, or subscriber-only)."""
    try:
        d = get_json_retry(STATUS.format(u=user, i=sid), tries=2)   # a deleted post is a real 404
    except StageTimeout:
        raise
    except Exception as e:
        print("  fxtwitter failed for {}/{}: {}".format(user, sid, e))
        return None
    t = d.get("tweet")
    if d.get("code") != 200 or not t or not (t.get("text") or t.get("media")):
        return None
    return t


def attach_parent(rec):
    """A reply is useless without what it replies to. Pull the parent's text
    when it is someone else's post (self-threads are collected anyway)."""
    rt = rec.get("replyTo")
    if not rt or not rt.get("url") or rt.get("author") == rec.get("author"):
        return rec
    m = STATUS_RE.search(rt["url"])
    if m:
        p = fetch_status(m.group(1), m.group(2))
        if p:
            rt["text"] = (p.get("text") or "").strip()
    return rec


# ---------------------------------------------------------------- store

def save_posts(recs, state):
    """Append new records to the month file of their post date. Dedupe on id
    against both state['seen'] and what is already in the month file."""
    order = list(state.get("seen", []))        # oldest first, so the trim drops the oldest
    seen = set(order)
    by_month = {}
    added = []
    for r in recs:
        rid = r.get("id")
        if not rid or rid in seen:
            continue
        seen.add(rid)
        order.append(rid)
        month = (r.get("postedAt") or r["collectedAt"])[:7]
        by_month.setdefault(month, []).append(r)
        added.append(r)
    actually_added = []
    for month, items in by_month.items():
        path = POSTS_DIR / "posts-{}.json".format(month)
        cur = load_json(path, [])
        have = {x.get("id") for x in cur if x.get("id")}
        fresh = [x for x in items if x["id"] not in have]
        if not fresh:
            continue
        cur.extend(fresh)
        cur.sort(key=lambda x: x.get("postedAt") or x["collectedAt"])
        save_json(path, cur)
        actually_added.extend(fresh)
    state["seen"] = order[-SEEN_CAP:]
    return actually_added


def dedupe_store(state):
    """One-time / maintenance dedupe across all desk/store/posts/posts-*.json files."""
    removed = 0
    all_ids = []
    for path in sorted(POSTS_DIR.glob("posts-*.json")):
        rows = load_json(path, [])
        keep, seen = [], set()
        for r in rows:
            rid = r.get("id")
            if rid and rid in seen:
                removed += 1
                continue
            if rid:
                seen.add(rid)
                all_ids.append(rid)
            keep.append(r)
        if len(keep) != len(rows):
            keep.sort(key=lambda x: x.get("postedAt") or x.get("collectedAt") or "")
            save_json(path, keep)
    if all_ids:
        cur_seen = list(state.get("seen", []))
        have = set(cur_seen)
        for rid in all_ids:
            if rid not in have:
                cur_seen.append(rid)
                have.add(rid)
        state["seen"] = cur_seen[-SEEN_CAP:]
    return removed


# ---------------------------------------------------------------- timelines

def get_json_retry(url, tries=RETRIES):
    """fxtwitter answers a working profile with a spurious 404, 5xx or TCP reset
    on a fair share of calls. Retry with backoff; only a failure on every try
    counts against the handle."""
    request_url = url
    for n in range(tries):
        try:
            d = get_json(request_url)
            if d.get("code") == 404 and "with_replies=" in url:
                request_url = url + "&_=" + str(int(time.time()))
            if d.get("code") == 200 or n == tries - 1:
                return d
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, OSError) as e:
            if n == tries - 1:
                raise
            if isinstance(e, urllib.error.HTTPError) and e.code not in (404, 429, 500, 502, 503, 504):
                raise
            if isinstance(e, urllib.error.HTTPError) and e.code == 404 and "with_replies=" in url:
                request_url = url + "&_=" + str(int(time.time()))
        time.sleep(1.5 + 2.5 * n)


def _recover_self_parents(handle, recs, seen):
    """fxtwitter timelines occasionally drop tweets in multi-tweet threads.
    When a collected post replies to the same author and that parent ID is
    missing from both `seen` and this batch, fetch it directly (up to 2 hops)."""
    me = handle.lower()
    have = set(seen) | {r["id"] for r in recs if r.get("id")}
    recovered = []
    queue = list(recs)
    fetches = 0
    for _depth in range(2):
        next_q = []
        for rec in queue:
            if fetches >= MAX_PARENT_FETCH:
                break
            rt = rec.get("replyTo") or {}
            if not rt.get("url") or (rt.get("author") or "").lower() != me:
                continue
            m = STATUS_RE.search(rt["url"])
            if not m:
                continue
            pid = m.group(2)
            if pid in have:
                continue
            fetches += 1
            p = fetch_status(m.group(1), pid)
            if p:
                prec = shape(p, "timeline-parent", handle)
                if prec.get("id") and prec["id"] not in have:
                    have.add(prec["id"])
                    recovered.append(prec)
                    next_q.append(prec)
                rt["text"] = (p.get("text") or "").strip()
        queue = next_q
        if not queue or fetches >= MAX_PARENT_FETCH:
            break
    return recovered


def collect_timeline(handle, cutoff, seen, last_ok=None, out=None):
    """New posts from one public timeline, newest first, back to `cutoff` or
    a run of known posts overlapping the last successful read. The feed includes replies (since
    4 Nov 2026): the handle's own replies are kept, other people's replies in
    the same threads are skipped. Missing self-thread parents are recovered."""
    if out is None:
        out = []
    cursor = None
    me = handle.lower()
    batch_ids = set()
    for page in range(1, MAX_PAGES + 1):
        url = TIMELINE.format(h=handle)
        if cursor:
            url += "&" + urllib.parse.urlencode({"cursor": cursor})
        try:
            d = get_json_retry(url)
            if d.get("code") != 200 or not isinstance(d.get("results"), list):
                raise ValueError("invalid timeline response, code {}".format(d.get("code")))
            if page == 1 and not d["results"]:
                raise ValueError("empty first page")
        except Exception as e:
            raise RuntimeError("page {}: {}".format(page, e)) from e
        newer = 0
        overlap = 0
        for t in d.get("results") or []:
            rec = shape(t, "timeline", handle)
            if not rec["postedAt"] or rec["postedAt"] < cutoff:
                continue          # old or pinned
            newer += 1
            by = (rec.get("author") or "").lower()
            rp = (rec.get("repostedBy") or "").lower()
            if by != me and rp != me:
                continue          # someone else's reply in the thread
            if rec["id"] in batch_ids:
                continue
            batch_ids.add(rec["id"])
            if rec["id"] in seen:
                if by == me and last_ok and rec["postedAt"] <= last_ok:
                    overlap += 1
                continue
            overlap = 0
            out.append(rec)
            attach_parent(rec)
        cursor = (d.get("cursor") or {}).get("bottom")
        if not newer or not cursor or overlap >= 3:
            break
    if out:
        out.extend(_recover_self_parents(handle, out, seen))
    return out


# ---------------------------------------------------------------- telegram inbox

def _urls(msg):
    text = (msg.get("text") or msg.get("caption") or "")
    ents = (msg.get("entities") or []) + (msg.get("caption_entities") or [])
    extra = " ".join(e.get("url", "") for e in ents if e.get("type") == "text_link")
    return STATUS_RE.findall(text + " " + extra), text


def handle_message(msg, uid, tg, state):
    """Turn one forwarded Telegram message into records. Returns (recs, reply)."""
    pairs, text = _urls(msg)
    base = {"via": "telegram", "collectedAt": now_iso(), "quote": None, "replyTo": None,
            "repostedBy": None, "media": [], "paid": False}

    if msg.get("photo"):
        big = max(msg["photo"], key=lambda p: p.get("file_size", 0))
        dest = MEDIA_DIR / "tg-{}.jpg".format(uid)
        tg.download(big["file_id"], dest)
        m = re.search(r"@([A-Za-z0-9_]+)", text)
        author = pairs[0][0] if pairs else (m.group(1) if m else None)
        url = "https://x.com/{}/status/{}".format(*pairs[0]) if pairs else None
        rec = dict(base, id="tg-{}".format(uid), url=url, author=author,
                   postedAt=None, text=STATUS_RE.sub("", text).strip(), kind="screenshot", paid=True,
                   media=[str(dest.relative_to(DESK.parent))])
        return [rec], "Saved screenshot{}. I'll read it at the next memo.".format(
            " of @" + author + "'s post" if author else "")

    if not pairs:
        if not text.strip():
            return [], None
        rec = dict(base, id="tg-{}".format(uid), url=None, author=None, postedAt=None,
                   text=text.strip(), kind="note", paid=True)
        return [rec], "Saved as a note."

    recs, lines = [], []
    leftover = STATUS_RE.sub("", text)
    leftover = re.sub(r"https?://\S*", "", leftover).strip()
    for user, sid in pairs:
        t = fetch_status(user, sid)
        if t:
            rec = attach_parent(shape(t, "telegram"))
            recs.append(rec)
            lines.append("Saved @{}: {}".format(rec["author"], rec["text"][:70].replace("\n", " ")))
        elif len(leftover) > 20:
            recs.append(dict(base, id=sid, url="https://x.com/{}/status/{}".format(user, sid),
                             author=user, postedAt=None, text=leftover, kind="post", paid=True))
            lines.append("Saved @{} (subscriber post, using the text you pasted).".format(user))
        else:
            lines.append("Couldn't read @{}'s post; it's probably subscriber-only. "
                         "Send the link again with the text pasted under it, or a screenshot.".format(user))
    return recs, "\n".join(lines)


PAIR_WINDOW = 120   # seconds: a link and the text/screenshot sent with it


def _is_bare_link(msg):
    pairs, text = _urls(msg)
    rest = re.sub(r"https?://\S*", "", STATUS_RE.sub("", text)).strip()
    return bool(pairs) and len(rest) <= 20 and not msg.get("photo")


def _is_companion(msg):
    pairs, text = _urls(msg)
    return not pairs and (msg.get("photo") or len(text.strip()) > 20)


def pair_messages(updates):
    """Sharing from the X app often sends the link and the pasted text (or a
    screenshot) as two Telegram messages. Join a bare link with the text or
    photo sent right before or after it, so the post keeps its author and URL."""
    msgs = [u for u in updates if u.get("message")]
    used, out = set(), []
    for i, u in enumerate(msgs):
        if i in used:
            continue
        m = u["message"]
        if _is_bare_link(m):
            for j in (i + 1, i - 1):
                if 0 <= j < len(msgs) and j not in used:
                    n = msgs[j]["message"]
                    if (n.get("from") or {}).get("id") == (m.get("from") or {}).get("id") \
                            and abs(n.get("date", 0) - m.get("date", 0)) <= PAIR_WINDOW and _is_companion(n):
                        merged = dict(n)
                        key = "caption" if n.get("photo") else "text"
                        merged[key] = (m.get("text") or "") + "\n" + (n.get(key) or "")
                        merged["message_id"] = m.get("message_id")
                        used.update({i, j})
                        if j == i - 1:
                            out = [x for x in out if x is not msgs[j]]
                        out.append(dict(msgs[j] if j > i else u, message=merged))
                        break
            else:
                out.append(u)
            continue
        out.append(u)
    return out


def collect_telegram(tg, state):
    recs = []
    offset = state.get("tgOffset")
    updates = tg.call("getUpdates", offset=offset, timeout=0, allowed_updates=["message"])
    for u in pair_messages(updates):
        msg = u.get("message")
        if not msg:
            continue
        sender = (msg.get("from") or {}).get("id")
        chat = msg["chat"]["id"]
        if state.get("ownerId") is None:
            if (msg.get("text") or "").startswith("/start"):
                state["ownerId"], state["chatId"] = sender, chat
                tg.send(chat, "Linked. Forward me X posts, subscriber posts with the text pasted, "
                              "replies, or screenshots. I pick them up at 10:00 and 23:00 Malaysia time; replies come back when they are saved.")
            continue
        if sender != state["ownerId"]:
            continue              # only the operator can feed the desk
        try:
            new, reply = handle_message(msg, u["update_id"], tg, state)
        except Exception as e:
            new, reply = [], "Something went wrong saving that: {}".format(e)
        recs.extend(new)
        if reply:
            tg.send(chat, reply, reply_to=msg.get("message_id"))
    if updates:                   # only now: a run cut short re-reads the same messages next time
        state["tgOffset"] = updates[-1]["update_id"] + 1
    return recs


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int,
                    help="how far back to read a timeline (first run uses 14)")
    ap.add_argument("--no-telegram", action="store_true")
    ap.add_argument("--x-only", action="store_true", help="refresh only X posts and feed health")
    ap.add_argument("--dedupe", action="store_true",
                    help="remove duplicate post IDs from desk/store/posts/ and exit")
    ap.add_argument("--skip-if-recent", type=int, metavar="MINUTES",
                    help="exit at once if the last run finished less than MINUTES ago")
    args = ap.parse_args()
    if args.dedupe:
        state = load_json(STATE_FILE, {})
        removed = dedupe_store(state)
        save_json(STATE_FILE, state)
        print("dedupe: removed {} duplicate post(s); seen={}".format(removed, len(state.get("seen", []))))
        return 0
    if args.skip_if_recent:
        last = load_json(STATE_FILE, {}).get("lastRun")
        if last:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(last.replace("Z", "+00:00"))
            if age < timedelta(minutes=args.skip_if_recent):
                print("collector ran {} min ago; skipping".format(int(age.total_seconds() // 60)))
                return 0

    start_watchdog()
    state = load_json(STATE_FILE, {})
    first_run = not state.get("seen")
    days = max(args.days if args.days is not None else 3, 14 if first_run else 0)
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
    seen = set(state.get("seen", []))
    fails = state.setdefault("failures", {})
    roster = load_json(DESK / "analysts.json", {"analysts": []})["analysts"]

    env = {} if args.x_only or args.no_telegram else load_env()
    tg = Telegram(env["TELEGRAM_BOT_TOKEN"]) if env.get("TELEGRAM_BOT_TOKEN") else None

    collected, problems = [], []
    health = state.setdefault("health", {})
    ok_handles, failed_handles, partial = [], [], []
    for a in roster:
        h = a["handle"]
        got = []
        prev_ok = (health.get(h) or {}).get("lastOk")
        try:
            with stage_limit(STAGE_LIMIT, "@" + h):
                collect_timeline(h, cutoff, seen, prev_ok if args.days is None else None, got)
            collected.extend(got)
            fails[h] = 0
            ok_handles.append(h)
            health[h] = {"lastOk": now_iso(), "lastErr": None, "fails": 0, "lastNew": len(got)}
            print("@{}: {} new".format(h, len(got)))
        except Exception as e:
            fails[h] = fails.get(h, 0) + 1
            failed_handles.append(h)
            if got or re.match(r"page ([2-9]|\d{2,}):", str(e)):
                partial.append(h)
            collected.extend(got)
            health[h] = {"lastOk": prev_ok, "lastErr": str(e)[:120], "fails": fails[h], "lastNew": len(got)}
            if got:
                print("@{}: keeping {} posts from partial read".format(h, len(got)))
            print("@{}: FAILED ({}), {} in a row".format(h, e, fails[h]))
            if fails[h] >= FAIL_ALERT_AFTER and (fails[h] - FAIL_ALERT_AFTER) % 4 == 0:
                problems.append("@{} has failed {} runs in a row: {}".format(h, fails[h], e))

    if tg and not args.no_telegram:
        try:
            with stage_limit(STAGE_LIMIT, "telegram inbox"):
                got = collect_telegram(tg, state)
            collected.extend(got)
            print("telegram: {} saved".format(len(got)))
        except Exception as e:
            print("telegram: FAILED ({})".format(e))

    added = save_posts(collected, state)

    if not args.no_telegram and not args.x_only:
        try:
            import alerts
            with stage_limit(STAGE_LIMIT, "price alerts"):
                alerts.run(tg=tg, state=state)   # price zones from the latest memo
        except Exception as e:
            print("alerts: FAILED ({})".format(e))
            problems.append("price alerts could not run: {}".format(e))
        try:
            import filings                  # SEC share sales, insider trades, late notices (since 5 Dec 2026)
            with stage_limit(STAGE_LIMIT, "SEC filings"):
                filings.run(tg=tg, state=state)
        except Exception as e:
            print("filings: FAILED ({})".format(e))
    if not args.x_only:
        try:
            import tape
            with stage_limit(STAGE_LIMIT, "the tape"):
                problems.extend(tape.run(state=state))
        except Exception as e:
            print("tape: FAILED ({})".format(e))
        state["lastRun"] = now_iso()
        state["lastAdded"] = len(added)
    hist = state.setdefault("passHistory", [])
    hist.append({"at": now_iso(), "ok": len(ok_handles), "total": len(roster),
                 "added": len(added), "failed": failed_handles, "partial": partial})
    state["passHistory"] = hist[-20:]
    save_json(STATE_FILE, state)
    import reading
    reading.refresh(state)
    print("saved {} new post(s)".format(len(added)))
    if args.x_only:
        return int(bool(failed_handles))

    if problems and tg and state.get("chatId"):
        tg.send(state["chatId"], "Desk collector problem:\n" + "\n".join(problems) +
                "\nX may have changed something. Check desk/collect.py.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
