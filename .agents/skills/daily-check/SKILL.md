---
name: daily-check
description: The once-a-day check of the AI supply desk (about 10:30 MYT). Read what is new, judge it against each idea's exit trigger and next check, log the official numbers, settle forecasts, write event reads, and send Telegram only when something material happened. Use when the operator says "/daily-check", "anything I need to know", "Micron reported, what now", "update the call on X", or when the scheduled daily task fires.
---

# Daily check (since 5 Dec 2026; replaced the twice-daily digest and the event update)

**First, read `desk/store/HANDOVER.md`** (private status and open issues).

Most days the operator hears nothing. He gets a Telegram note only when
something on the list below happened, and it takes him 30-60 seconds. You
still read everything every day. Research support, not advice.

**Saturday before 13:30 MYT: stop.** The weekly update covers it. Monday and
Wednesday evenings the pre-open brief (`preopen-brief`) sets the fund; the
morning check still runs.

## 1. Gather

```bash
python3 desk/collect.py --skip-if-recent 60
python3 desk/prep.py --hours 25
python3 desk/build.py
python3 desk/tape.py due
python3 desk/filings.py --recent 25
```

Read the latest issue in `desk/memos/issues/` (ideas, `nextCheck`, `exitIf`,
`calendar`), event files since it, `reading.md` (open any screenshot it
lists), `desk/store/notices.json`, the last day of `desk/store/alerts.json`,
`desk/store/integrity.json`, and the build's output (the record line, any
WARNING, any DATA CHECK).

## 2. Log the official numbers (the tape)

`tape.py due` says what should have printed:

- **Korea chip exports** (full month on the 1st, first 10 days on the 11th,
  first 20 days on the 21st, or the next working day). From Korea Customs,
  the trade ministry, or Yonhap relaying them. Log the chip figure exactly as
  printed:
  `python3 desk/tape.py add --series kr.chips.10d --period YYYY-MM --value <US$ bn> --yoy <% as printed> --date <release day> --source <URL> --note "<what it covers>"`.
  No growth rate printed means no `--yoy`; never work one out.
- **TrendForce DRAM and NAND contract prices**, from TrendForce's own page only:
  `python3 desk/tape.py add --series dram.contract --period 2027Q1 --direction up|flat|down [--low N --high N] --unit "% QoQ" --source <URL> --note "<the wording>"`.
  Ranges are signed (a 0-5% fall is `--low -5 --high 0`).
- **The Taiwan panel** logs itself. The scan (weekly) reads the whole market.

A figure not out yet is not logged.

## 3. Events and next checks

For every `calendar` item with a ticker dated today or in the last 3 days,
and every idea whose `nextCheck.date` has arrived, with no event file yet:
read the primary source (the company release, the filing, the exchange table)
and write `desk/memos/events/<today>-<ticker>.json`:

```json
{
  "date": "YYYY-MM-DD", "ticker": "MU", "event": "Micron fiscal Q1 2027 results",
  "verdict": "confirms|mixed|breaks",
  "headline": "What happened and what it means for the idea.",
  "summary": ["The number against the next check's threshold.", "What it means for the exit trigger.", "What the analysts said, named."],
  "numbers": [{"text": "Revenue $X vs guidance $61.5bn ± $1.5bn", "source": "https://..."}],
  "callImpact": "Keep / the verdict should change, and why.",
  "resolved": [{"q": "<a forecast's question as written>", "outcome": true, "source": "https://..."}],
  "sources": ["https://..."]
}
```

Judge against the idea's `nextCheck.threshold` first, then its `exitIf`.
`breaks` means the exit trigger was hit. Settle every forecast the source
settles, in `resolved`. Hyperscaler results (MSFT, GOOGL, AMZN, META, ORCL)
get a capex read: `confirms` if next year's capex outlook rose or held,
`breaks` if cut, `mixed` otherwise; `callImpact` names the ideas it touches.
For a `nextCheck`, set the next one in the weekly update.

**When a verdict must change now** (an exit trigger hit, or a fact that ends
the case): copy the latest issue to `desk/memos/issues/<today>.json` with
`"kind": "update"`, change only those rows, and list what changed in
`changed`. If the issue has a `fund` and a changed row is now avoid or exit,
set its weight to 0 in `fund.weights` (drop the row), add it to cash, and list
it in `fund.moves`; `build.py` refuses a fund that holds an avoid or exit. The record closes or turns the idea at the next close. Never change
a `buyUpTo` because the price moved; that waits for a sourced fact and the
weekly update.

## 4. Is it material?

Only these send a note:

1. An idea's **exit trigger** hit (an event `breaks`, or a close under
   `exitBelow`: a freeze in `notices.json`).
2. An idea **opened, closed or changed verdict** (an update issue).
3. A result or filing **changes the case** for a name on the list
   (an event `breaks` or `mixed` with a changed call).
4. A **share sale or a large insider trade** on a listed name (the SEC radar
   marks it `[alerted]` or `[over a line]`).
5. The **market weather** changed: the tide line in `decision.txt` moved (in,
   turning, out).
6. Something **broken for two days** that would stop the Saturday update: the
   collector's last run over 36 hours old, prices over 48 hours old on a
   weekday, a `DATA CHECK SUSPECT` on a listed name, a tape problem, a failed
   scheduled run.

A price reaching an idea's buy-up-to price is material the first time
(`alerts.json` says when). Everything else waits for Saturday. Nothing
material: send nothing, and write one line to `desk/store/daily.txt` saying
what you read.

## 5. The note (only when material)

Write `desk/store/daily.txt`, plain text, under 600 characters:

```
DESK · <date>
<what happened, one line, with the link>
<what it means for the idea: keep / changed to <verdict> / exit trigger hit>
Next: <date> <what>
```

```bash
python3 desk/send.py desk/store/daily.txt
```

Nothing to commit: the desk's files are private. If an event changes the
guide's picture, follow `log-development` for `docs/data.js` and commit that
only.

## Rules

- Read the release, not a post about it. A number you did not read in a
  source is "not available".
- An analyst's claim is a claim: name whose it is, or mark it "unconfirmed".
- Never quote subscriber posts (PAID, SCREENSHOT).
- No money: no balance, position size or "your holdings".
