---
name: daily-digest
description: Send the operator a 60-second Telegram digest of the analyst posts since the last scan (about 12 hours), led by anything he needs to do. Runs after each scan, 10:20 and 23:20 MYT. Use when the operator says "/daily-digest", "daily digest", "what did the analysts say today", or when the scheduled digest task fires.
---

# Digest (twice a day, since 27 Nov 2026)

**First, read `desk/store/HANDOVER.md`** (private status, zones, open issues).

The collector scans X at 10:00 and 23:00 MYT. This digest follows each scan
at :20 and covers the posts since the previous one. It is a **60-second read
on the phone**: about 800 characters, never over 1,000. No guide edits, no
scorecard changes, no commit.

**Saturday morning is skipped.** If it is Saturday before 13:30 MYT, stop: send
nothing (the weekly memo at 13:30 covers it). Saturday night runs as normal.

```bash
python3 desk/collect.py --skip-if-recent 60
python3 desk/prep.py --hours 13
python3 desk/build.py
```

The first line runs the scan only if the 10:00/23:00 scan has not already run
(the Mac was asleep, say). `--hours 13` overlaps the last digest by an hour.

Read `desk/store/reading.md` (open any screenshot files it lists), the latest
`desk/memos/*.json` (rows, sleeves, `market.calendar`), `desk/store/decision.txt`,
`desk/store/notices.json`, `desk/store/alerts.json` and the roles in
`desk/analysts.json`. For SEC filings, run `python3 desk/filings.py --recent 13`
(the collector logs them; information only, not tested yet).

**The tape (data days, since 5 Dec 2026).** Run `python3 desk/tape.py due`. It
says what official factory numbers should have printed by today:

- **Korea chip exports** (full month on the 1st, first 10 days on the 11th,
  first 20 days on the 21st, or the next working day). Find the release: Korea
  Customs Service or the trade ministry, or Yonhap relaying it (Korea Times
  and Korea Herald carry Yonhap). Log the chip (semiconductor) figure only,
  exactly as printed:
  `python3 desk/tape.py add --series kr.chips.10d --period YYYY-MM --value <US$ bn> --yoy <% as printed> --date <release day> --source <URL> --note "<what it covers>"`.
  If the article prints no chip growth rate, leave `--yoy` out and say so in
  `--note`; never work one out. If two outlets disagree, log the one you
  cite and name the other in `--note`.
- **TrendForce DRAM and NAND contract prices** (Monday mornings and month
  turns). Look at trendforce.com/presscenter/news for a new note on contract
  prices. Log it only from TrendForce's own page:
  `python3 desk/tape.py add --series dram.contract --period 2027Q1 --direction up|flat|down [--low N --high N] --unit "% QoQ" --source <URL> --note "<the wording>"`.
  Ranges are signed (a 0-5% fall is `--low -5 --high 0`). No range in the
  note means no `--low`/`--high`.
- **The Taiwan panel** is read by the collector on its own (the exchange's
  monthly revenue table, checked against the exchanges' open-data feed).
  Nothing to log by hand unless a reading is missing after the 10th and you
  find the company's own release.

A figure that is not out yet is not logged: write "not out yet". Then
`python3 desk/tape.py show --days 1` for what printed in the window.

**Morning run only (10:20):** the event check. For any `market.calendar` item
with a `ticker` dated today or in the last 3 days and no file yet in
`desk/memos/events/` for it on or after that date, run the `event-update` skill
first. Hyperscalers (MSFT, GOOGL, AMZN, META, ORCL) get a "capex read"; several
on one day share one file. For tomorrow's items marked "expected", check the IR
page for whether the date is confirmed.

## What goes in, in this order

1. **ACTION** — only what changed or needs him now: a notice from
   `notices.json` dated in the window (freeze, thaw, trigger, exit step), a price
   alert from the window, a name that moved into a buy or add zone, a name
   within 3% of its buy or break line, an event update just written, and any SEC
   filing marked `[alerted]` or `[over a line, ...]` in the window (a share sale,
   an insider buy or sale over the line, a late-filing notice), one line each
   with its link. A name that
   was already frozen or already in its zone yesterday is not news; leave it
   out. Add the TIDE line only if the tide changed. Nothing → "Nothing to do."
   On a data day, one TAPE line goes here too: the new prints in a few
   words (for example a Korea chip-export figure with its y/y, or how many of
   the Taiwan panel are in for the month and the biggest surprise), or
   "TAPE: <series> not out yet". Information only, not tested yet.
2. **BY NAME** — the window's news grouped under the ticker it touches,
   watchlist names and shots first, then core list, then the fund ETFs. One line each,
   naming the analyst. A 13D/13G major-holder filing from the window goes here
   under its name. At most 4 names; skip names with nothing new. Prefer new
   numbers, guidance, stance changes. Mark anything you did not check
   "unconfirmed".
3. **BULLS vs SCEPTICS** — one line for the bull side, one for the sceptic
   seats (`role: sceptic` in `analysts.json`), on the single biggest debate in
   the window. If the sceptics were quiet, say so.
4. **NEXT 7 DAYS** — earnings and hyperscaler capex prints from
   `market.calendar`, date plus ticker, "(expected)" if not confirmed. Max 4.

Leave out reposts of news everyone has, hype with no number ("BUY BUY BUY"),
and any money, position size or "your holdings" line (the desk holds no money
since 5 Dec 2026; sizing lives in the portfolio dashboard). Never quote subscriber
(PAID/SCREENSHOT) posts verbatim. If the collector reported failures, put one
line at the very top.

## Shape

Write `desk/store/digest.txt`, plain text:

```
DESK · <date> AM · <n> posts

ACTION
• <name> within 3% of its buy line
• (or: Nothing to do.)

BY NAME
• <ticker>: @<analyst>, <the news in one line>
• <ticker>: @<analyst>, <the news> (unconfirmed)

BULLS vs SCEPTICS
Bulls: <one line>.
Sceptics: @<sceptic seat>, <one line>.

NEXT 7 DAYS
<date> <ticker> · <date> <ticker> (expected)
```

(The lines above show the shape only; every name, number and date comes from
the window's posts and the memo.)

"AM" for the 10:20 run, "PM" for 23:20. Then send it:

```bash
python3 desk/send.py desk/store/digest.txt
```
