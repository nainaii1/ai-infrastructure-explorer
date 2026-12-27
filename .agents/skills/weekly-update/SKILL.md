---
name: weekly-update
description: The Saturday update of the AI supply desk. Re-judge the list, look for new opportunities, set the model fund's weights, write the weekly issue (desk/memos/issues/), refresh the record and the guide, and send a 3-line Telegram note. The first Saturday of each month adds a blind re-check of every idea. Use when the operator says "/weekly-update", "run the desk", "weekly update", "weekly memo", or when the scheduled weekly task fires.
---

# Weekly update (since 5 Dec 2026; replaced the weekly memo)

**First, read `desk/store/HANDOVER.md`** (private status and open issues).

The desk is the operator's personal AI analyst. He reads one page and a
3-line note in 2-3 minutes; the work behind it is yours. The issue answers
five questions: what is happening in the chain, where the next opportunities
are, what to buy, hold, avoid or exit and why, what changed, and how good the
record is. Since 6 Dec 2026 it also runs the **model fund**: target weights in
% of a paper fund, so the operator gets a direction ("move X from 5% to 10%"),
never an amount. He reads it on a computer, not a phone. Research support, not advice. Work from the project root and run
the commands yourself; he does not use a terminal.

## What matters most

1. **Discovery.** His first priority is finding new opportunities, not
   re-reading the same names. Spend most of the run on step 3.
2. **Never force a call.** No new opportunity, no change to the list: say so.
   "No edge, the price looks fair" is a good answer.
3. **3-Lens discipline.** Every idea combines **Fundamental** (official tape,
   what today's price assumes, SEC check), **Technical** (trend vs 50/200-day,
   key levels, tide — keeping tested rules distinct from reference levels), and
   **Narrative / Catalyst** (X crowd read, story shift, pre-committed "if X
   prints, do Y" playbook). "It is cheap" alone is not a case.
4. **The X analysts & Hype Radar.** Use them for the crowd read (quiet,
   building, crowded), the most talked-about public names, and narrative
   drivers (e.g. Anthropic `$ANT`, OpenAI IPO watch) mapped to liquid
   supply-chain proxies. "Crowded & slowing" is a short/exit radar; "quiet &
   accelerating" is where longs are hunted.
5. **Official numbers first — global markets open (18 Dec 2026) & Physical AI / Robotics (26 Dec 2026).**
   The tape, Taiwan monthly sales, Korea exports, SEC filings and company
   releases come before anyone's relay. Any market is open — **US, Japan,
   Korea, Hong Kong, Taiwan, Europe** (plus options and perps). Keep
   discovering quiet leaders early across the whole global supply chain
   (as the scan did with Elite Material and Alchip) wherever they are listed;
   Mike will arrange access to Asian markets when a strong opportunity appears.
   For Layer 12 (`robotics`), pair global actuator factory proof (Taiwan MOPS
   robotics basket, HIWIN `2049.TW`, Apex `4583.TW`, Harmonic Drive `6324.T`)
   with an **~80% focus on liquid US momentum and short plays** (`BOT`, `HUMN`,
   `KOID`, `SYM`, `TER`, `TSLA`), checking SEC share sales and closed-end NAV
   premiums before any long or short call.
6. **Scannable writing — no walls of text.** Write every `assumes`, `think`,
   `buyUpToLogic`, `exitIf`, `plain`, and `changed` field as 2–3 short,
   punchy sentences (<=22 words each) so they render cleanly as bullet points.
   Put raw multiple lists (P/E, EV/EBITDA, net cash, ROE, GM) inside
   `valuation.text` separated by semicolons so the page renders them as metric
   chips, never buried inside `assumes`. No number without a source.
7. **Long, Short, and horizon.** Ideas may be `buy`, `hold`, `short`, `avoid`
   or `exit`. A `short`-horizon idea needs a dated catalyst and `until`, at
   most six months out. A `long`-horizon idea is 12-36 months.

How the record scores (desk/ledger.py, never edited by hand): an idea opens
the first issue that lists it and closes when an issue drops it, turns it the
other way, or its `until` passes. Entry and exit are the first daily close
AFTER the issue's date. Buy and hold earn the stock's move minus SMH's; avoid
and exit earn SMH's move minus the stock's. Hold means "keep if owned, don't
add", and it is scored like a buy: if a hold lags SMH, it should have been
an exit. Forecasts are scored with a Brier score against their base rate.

## 0. When

Saturday 13:30 MYT (scheduled). Skip only if a `weekly` or `monthly` issue
is already dated this Friday or Saturday: run `python3 desk/build.py`, send a
one-line note, stop. **Monthly mode** is the first Saturday of the month
(date 1-7): step 4 for every idea and every watchlist name, the three blind
layers of the chain after a results season (step 5), plus the monthly box
(step 6).

## 1. Gather

```bash
python3 desk/collect.py --skip-if-recent 60   # posts, the bot inbox, alerts, SEC radar, Taiwan panel
python3 desk/prices.py                         # today's dated snapshot; prints any DATA CHECK line
python3 desk/hunter.py --brief                 # Trade Hunter: yfinance global bars, volume breakouts, short float, IV, SEC traps, GitHub pulse
python3 desk/scan.py --brief --refresh         # discovery: Taiwan leads, layer temperatures, the crowd
python3 desk/prep.py --since <last issue date> # the week's posts -> desk/store/reading.md
python3 desk/tape.py show --days 8
python3 desk/filings.py --recent 168
python3 desk/build.py                          # prints the record line and any forecast past its date
```

Read the latest issue in `desk/memos/issues/`, any event files since it in
`desk/memos/events/`, the scan brief, `reading.md` (tape and SEC blocks
first; open any screenshot it lists), `desk/store/integrity.json` and the
build's output. A `DATA CHECK SUSPECT` row means that price is wrong: do not
use it, and say so in the note. `python3 desk/prices.py --moves <last
snapshot date>` gives true weekly moves (the sheet's Chg1W column is wrong;
never use it).

## 2. Re-judge the list

For every idea in the latest issue:

- **Next check.** If its date has passed, read the named source and judge
  the number against the threshold. Then set the next check.
- **Exit if.** If it was hit, the verdict becomes exit (or avoid). Say so
  plainly in `changed`.
- **Forecasts.** Settle every forecast whose source has printed: add
  `{"q": "<the question as written>", "outcome": true|false, "source": "<url>"}`
  to `resolved`. Read the source; never settle from memory. A forecast never
  changes once made.
- **No line-chasing.** A verdict or `buyUpTo` changes only on a new sourced
  fact about the business, never because the price moved. Say what changed
  and link it in `changed`.
- **Crowd.** Copy each name's read from `desk/store/scan.json` (crowd rows),
  with `crowdWhy` (accounts and mentions). A name the analysts write out
  instead of a cashtag needs an entry in `ALIASES` in `desk/scan.py`.

Copy the `track` rows (watchlist names: levels and the operator's capped
exits) unchanged, except in monthly mode. Never name a watchlist ticker in a
tracked file or a commit message.

## 3. Discover

Work through, in order:

1. The scan's **Taiwan leads** (large, fast and speeding up) and **early
   reporters** (the month still filling in).
2. **Layer temperatures**: a layer turning (heating to steady, steady to
   cooling) is a reason to look at its leaders and its suppliers.
3. The crowd: **building** and **NEW** names, and quiet names in heating
   layers (not yet consensus).
4. The analysts' posts: leads only.
5. The guide's companies (`docs/data.js`).

Pick at most 3 **opportunities**, and only names with official evidence. Each
says what would make it a buy and when we will know. An opportunity becomes
an **idea** only with all of: a price on the sheet (see "New names" below),
sourced valuation numbers, the five-line case, 2-3 forecasts, and a blind
second opinion (step 4). The operator may hold Taiwan, Korea, Hong Kong,
Japan, Europe and US listings; size is not a reason to skip a name, but a
small name needs its dilution checked (SEC radar for US filers; say "not
covered" otherwise).

**New names on the sheet.** Prices come only from the Google Sheet. A new
idea needs a row on its main tab and a six-column block on `price_history`
(the ticker in row 1 and
`=GOOGLEFINANCE("EXCH:TICKER","all",TODAY()-1460,TODAY(),"DAILY")` under it,
then a blank column; add columns at the end of the tab first if it is full);
the Google Sheets connector can write both. Without daily closes the record
prices it from weekly snapshots and marks it "approx". If GOOGLEFINANCE has
no data for the listing, it stays an opportunity. Taiwan main-board names
work as `TPE:<code>`; **TPEx names (`.TWO`) are not carried by
GOOGLEFINANCE** (`TPEX:`, `TWO:` and `TPE:` all return #N/A, tested 5 Dec
2026), so they cannot become ideas until the operator approves another price
source.

## 4. The blind second opinion

When an idea opens, when one may close, and monthly for every idea and
watchlist name: start one fresh agent per name with
`.agents/skills/weekly-update/blind-recheck.md`, filled in. It writes
`desk/store/recheck/<ticker>.json`.

A fresh agent is a separate process that has seen nothing of this run. With
Antigravity, write the filled brief to `desk/store/recheck/<ticker>-brief.md`
and run, one name at a time:

```bash
~/.gemini/bin/agy -p "$(cat desk/store/recheck/<ticker>-brief.md)" --print-timeout 1200s
```

(Claude: one background sub-agent per name. Codex: `codex exec` with the
brief.) If no fresh process can be started, skip the step and say so at the
top of the note. Then verify it before you use it:

- prices, closes, highs and lows against `history.json`;
- Taiwan revenue against the cached tables in `desk/store/scan/`;
- insider trades against `filings.json`;
- guidance and balance-sheet figures against the filing (`pdftotext` reads a
  PDF that a web fetch cannot).

Remove anything you cannot verify, and say so in the row's `secondOpinion`.
Where your view and the second opinion differ, keep both: the row's verdict
is yours, and `secondOpinion.verdict` is theirs.

## 5. The chain

One row per layer from the scan's layer temperatures: the rule's
temperature, one line with the official number behind it, and its source URL.
Override the rule only with a named official number, keeping `ruleTemp` (on
5 Dec 2026 memory read "heating" on three-month blocks, while Nanya's
month-to-month revenue had flattened and TrendForce saw NAND prices falling).
A layer with no official monthly number says `unknown`.

**The three blind layers** (demand, neoclouds, equipment) have no monthly
table. In monthly mode, when a new quarter's results have come out since the
last monthly issue, rate them from the companies' own releases, filings or
calls (never a relay or an analyst's summary):

- demand: the big cloud buyers' capital-spending guidance (Microsoft,
  Alphabet, Amazon, Meta): raised against their last guidance is heating,
  held is steady, cut is cooling.
- neoclouds: contracted backlog or revenue guidance of the listed neoclouds
  (CoreWeave and its peers), same test.
- equipment: orders, backlog or guidance of the chip-tool makers (ASML
  bookings, Applied Materials, Lam Research, KLA, Tokyo Electron), same test.

Name the number and the quarter in `line` and link the source (the build
refuses a rated row without one). Weekly issues copy the rating forward with
its date ("as of Q4 results, <the release date>"); after 120 days it goes back to
`unknown`. If the sources disagree or are not out, keep `unknown` and say
why. This replaced Round 3's quarterly bottleneck map (6 Dec 2026).

## 6. Write `desk/memos/issues/<date>.json`

`desk/build.py` validates it (format 3). The 5 Dec 2026 issue is a full
example.

```json
{
  "version": 3, "kind": "weekly|monthly|brief|update", "date": "YYYY-MM-DD",
  "headline": "One sentence on the week.",
  "chain": [{"layer": "memory", "temp": "heating|steady|cooling|unknown", "ruleTemp": "only when you override",
             "line": "the number and what it means", "source": "https://..."}],
  "opportunities": [{"name": "...", "ticker": "...", "layer": "...", "what": "what would make it a buy",
                     "by": "YYYY-MM-DD", "check": "the data point", "crowd": "quiet|building|crowded",
                     "sources": ["https://..."]}],
  "ideas": [{
    "ticker": "TICKER", "name": "Company", "currency": "USD", "layer": "foundry",
    "verdict": "buy|hold|short|avoid|exit", "horizon": "long|short", "until": "YYYY-MM-DD (short only)",
    "confidence": "low|medium|high",
    "expression": "optional: shares / calls / puts / futures (research support, never sizing)",
    "assumes": "what today's price implies, in numbers",
    "think": "where we differ, and why",
    "whyNow": "the catalyst and its date",
    "exitIf": "the fact or price that ends it",
    "nextCheck": {"date": "YYYY-MM-DD", "what": "...", "threshold": "good / bad", "source": "https://..."},
    "buyUpTo": 0, "buyUpToLogic": "the valuation behind it, with the source",
    "shortAbove": null, "shortAboveLogic": "for short verdict: price floor and logic",
    "exitBelow": null, "exitAbove": null,
    "technical": {"trend": "up|down|range", "summary": "price vs 50/200-day and key structure"},
    "narrative": {"story": "what the market is obsessing over", "playbook": [{"if": "...", "then": "..."}]},
    "crowd": "quiet|building|crowded", "crowdWhy": "...",
    "forecasts": [{"q": "...", "p": 0.6, "base": 0.4, "by": "YYYY-MM-DD", "source": "https://..."}],
    "valuation": {"text": "...", "source": "https://..."},
    "caseAgainst": "...", "plain": "two sentences for the operator",
    "secondOpinion": {"date": "...", "verdict": "...", "how": "...", "file": "desk/store/recheck/..."},
    "sources": ["https://..."]
  }],
  "track": ["the watchlist rows, copied"],
  "calendar": [{"date": "YYYY-MM-DD", "ticker": "TICKER", "event": "...", "source": "https://..."}],
  "fund": {
    "direction": "one line: what to do now, e.g. Hold SMH; add MU up to 10% under its buy-up-to; keep 30% cash while the tide is out",
    "cash": 30, "cashWhy": "why this much cash",
    "weights": [{"ticker": "SMH", "weight": 50, "why": "the core"}, {"ticker": "TICKER", "weight": 10, "why": "..."}],
    "moves": [{"ticker": "TICKER", "from": 5, "to": 10, "why": "the fact that moved it"}]
  },
  "forecasts": [], "resolved": [],
  "changed": ["three to five lines: what changed and why, the one that matters first"]
}
```

`buy` needs `buyUpTo`. `exitBelow` (optional) must sit under `buyUpTo`; a
close under it freezes the name and alerts. A watchlist name that is also an
idea carries the operator's capped exits as
`"capped": {"exit1": n, "exit2": n, "buyBack": n}` and leaves the track list.
Give every calendar item for a listed name its `ticker`; the daily check uses
it. Hyperscaler results (MSFT, GOOGL, AMZN, META, ORCL) get a ticker too.

### The model portfolio (Long/Short, global markets open — updated 18 Dec 2026)

Every weekly, monthly and brief issue carries `fund`: target weights in % of
a **Long/Short Model Portfolio** (simulated track record vs SMH). The record
moves the portfolio to them at the first SMH close after the issue and scores
it against SMH (return, worst drawdown, long vs short P&L attribution, and
1.5%/yr short borrow drag). Percentages only: never an amount, a share count
or "your holdings".

- **Global markets open:** Any market (US, Japan, Korea, Hong Kong, Taiwan,
  Europe) is eligible whenever it has a price on the sheet, sourced valuation
  numbers, and passes the blind second opinion. Keep hunting quiet leaders
  across Taiwan/Asia as well as US liquid plays.
- **Long side (`"side": "long"`, default):** SMH (the core) and ideas marked
  `buy` or `hold` in the same issue. One single-stock long is capped at 15%
  (SMH exempt).
- **Short side (`"side": "short"`):** SMH or ideas marked `short`, `avoid` or
  `exit` in the same issue. One single-stock short is capped at 15%; total
  short book is capped at 40%.
- **Gross & cash:** Either cash-backed (`longs + shorts + cash = 100%`) or
  pair-trade mode (`longs + cash = 100%`, unfunded shorts up to `130%` gross
  and `40%` short book). Short-horizon ideas (long or short) together cap at
  20%.
- Buy longs only at or under `buyUpTo`; open shorts only at or above
  `shortAbove` (or on a clear breakdown/narrative shift). A `hold` is not
  added to.
- Cash follows the tide (`decision.txt`): more cash when it is out, less when
  it is in. Say why in `cashWhy`. Cash is risk control, not a timing edge.
- `moves` lists every weight that changed since the last issue with a fund,
  including a close to 0% and `"ticker": "CASH"`. No change: an empty list and
  a direction that says "No change: <why>".
- Never force a move or a short. Change a weight only for a sourced fact, a
  verdict change, a price crossing its level, or the tide.

**Monthly mode** adds `"monthly": {"rank": [ideas best to worst against SMH,
one line each], "postMortems": [one line per idea closed this month: what we
got right or wrong], "roster": "one add or drop suggestion with the numbers,
or none"}` and the re-checked watchlist names: each either becomes an idea or
stays a track row with fresh levels.

## 7. Build and check

```bash
python3 desk/build.py     # must print no ERRORS; read the "record:" line and every WARNING
```

Check the page: start `python3 -m http.server 8791 --bind 127.0.0.1 --directory docs`
in the background, open `http://localhost:8791/#week` (a browser tool, or at
least `curl -s localhost:8791/desk.js | grep -c '"fund"'`), confirm the issue
and the fund show, then stop the server.

## 8. The guide (frozen archive since 27 Dec 2026)

`docs/data.js` is frozen as a reference archive to keep weekly compute focused on
trade setups and the Trade Hunter. Do not spend weekly run time editing
`docs/data.js` unless Mike explicitly asks via `/log-development`. Still run
`python3 docs/check.py` (0 errors) before pushing `docs/desk-public.js`.

## 9. Telegram

Write `desk/memos/issues/<date>-telegram.txt`, plain text, three lines (four
in monthly mode), anything broken first:

```
DESK · <date>
1. Fund: <the direction line> (<moves, e.g. MU 5→10%, cash 30→25%>)
2. <the change that matters, or a new opportunity, or "No change: <why>">
3. Record: fund <x>% vs SMH <y>%, <n> ideas · Next: <date> <event>
```

```bash
python3 desk/send.py desk/memos/issues/<date>-telegram.txt
```

The full issue is on the page at `http://localhost:8791/#week` on the Mac.
(The phone copy, a Claude artifact, stopped on 6 Dec 2026: the operator reads
on a computer.)

## 10. Commit and push (public files only)

Commit only `docs/data.js` and `docs/desk-public.js`, as `weekly: issue
<date> guide and public note`, and push to `main`. First check `git diff
--stat` lists nothing else, and grep both files for amounts, "zone" and the
tickers in `desk/store/watchlist.json`: none may appear. What the public page
shows is the operator's choice; widen `desk/public.py` only when he says so.

## Rules

- A claim from an analyst is a claim: say whose it is, or check it.
- No money on the desk: no balance, position size, share count or cost.
- Report failures at the top of the note: the collector down, a sheet price
  failing a data check, a claim you could not check, a step skipped.
