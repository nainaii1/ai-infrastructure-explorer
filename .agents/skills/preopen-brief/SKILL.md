---
name: preopen-brief
description: The Monday and Wednesday pre-open brief of the AI supply desk (20:30 MYT, before the US open). Re-judge the list on the latest prices and news, set the model fund's weights, write a brief issue and send a 3-line Telegram note with the direction. Use when the operator says "/preopen-brief", "brief me", "what do I do before the open", or when the scheduled brief fires.
---

# Pre-open brief (since 6 Dec 2026)

**First, read `desk/store/HANDOVER.md`** (private status and open issues).

Twice a week, before the US open (22:30 MYT in winter, 21:30 in summer), the
operator wants a direction he can act on in 2-3 minutes: what the model fund
should hold now and what to move. The Saturday weekly update does the deep
work (discovery, new ideas, the blind second opinion). The brief re-judges
what is already on the list against the latest prices and news. Research
support, not advice. Run the commands yourself; he does not use a terminal.

## 1. Gather

```bash
python3 desk/collect.py --skip-if-recent 60
python3 desk/prices.py                          # today's dated snapshot; prints any DATA CHECK line
python3 desk/hunter.py --brief                  # Trade Hunter: live breakouts, short float, options IV, SEC traps, GitHub pulse
python3 desk/prep.py --since <latest issue date>
python3 desk/tape.py show --days 5
python3 desk/filings.py --recent 96
python3 desk/build.py
```

Read: the latest issue in `desk/memos/issues/` (ideas, `fund`, `nextCheck`,
`exitIf`, `calendar`), event files since it, `desk/store/reading.md` (open
any screenshot it lists), `desk/store/decision.txt` (the tide),
`desk/store/notices.json`, the last days of `desk/store/alerts.json`, and the
build's output (the record line, WARNING, DATA CHECK).

## 2. Re-judge each idea

For each idea, in order: did its exit trigger hit (`exitIf`, a close under
`exitBelow`, a freeze in `notices.json`)? Did a next check or calendar event
arrive (read the primary source; write the event file as `daily-check` step 3
says)? Where is the price against the buy-up-to? Did a filing or result
change the case? Change a verdict only for one of those, with the source.
Never change a `buyUpTo` because the price moved.

A brief does not open a brand-new idea: new names wait for Saturday's blind
second opinion. It may say "look at <name> on Saturday" in `changed`.

## 3. Set the fund

Follow "The model portfolio" in `.agents/skills/weekly-update/SKILL.md` step 6:
global markets open (US, Japan, Korea, HK, Taiwan, Europe), Long/Short + cash
(15% cap per single name, 40% short book cap, up to 130% gross, 20%
short-horizon cap, cash by the tide), every changed weight in `moves`. Keep
prose bullet-ready. "No change: <why>" is a good answer.

## 4. Write `desk/memos/issues/<date>.json`

Copy the latest issue and set `"kind": "brief"`, today's `date`, a new
`headline` (the direction in one sentence), `changed` (what moved since the
last issue, first the one that matters; "No change: <why>" counts), the
re-judged `ideas`, and `fund`. Keep `chain`, `opportunities`, `track` and
`calendar` as they were unless an official number or a dated event changed
them; drop calendar items already past. Forecasts already made stay as they
were; settle any a source settled in `resolved`.

```bash
python3 desk/build.py     # no ERRORS; read the record line and every WARNING
```

## 5. Telegram

Write `desk/memos/issues/<date>-telegram.txt`, plain text, anything broken
first:

```
DESK BRIEF · <Mon|Wed> <date>, before the US open
1. Fund: <the direction line> (<moves, or "no change">)
2. <the fact that matters tonight: an exit trigger, a result, a price under a buy-up-to, or "Nothing new: <why>">
3. Tonight / this week: <date> <event> · Record: fund <x>% vs SMH <y>%
```

```bash
python3 desk/send.py desk/memos/issues/<date>-telegram.txt
```

Nothing to commit: the issue is private. Saturday commits the public files.

## Rules

- Read the release, not a post about it. A number you did not read in a
  source is "not available".
- An analyst's claim is a claim: name whose it is, or mark it "unconfirmed".
- Never quote subscriber posts (PAID, SCREENSHOT).
- Percentages only: no amount, share count, position size or "your holdings".
- If a step failed (collector, prices, Telegram, a build ERROR), say so in the
  first line of the note and finish what you safely can.
