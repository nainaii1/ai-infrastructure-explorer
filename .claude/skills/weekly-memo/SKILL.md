---
name: weekly-memo
description: Write the weekly fund-desk memo from the analysts' X posts: supply-chain picture, accumulate list, analyst board, market wrap, pushback. Updates the scorecard, adds 2-4 developments to the guide, refreshes the public page (desk-public.js), sends a Telegram summary. Use when the operator says "/weekly-memo", "run the desk", "weekly memo", "weekly review", or when the scheduled weekly task fires.
---

# Weekly desk memo

**First, read `desk/store/HANDOVER.md`** (private status, zones, open issues and the checklist for the next memo). It is no longer in CLAUDE.md.

The desk turns the X analysts (`desk/analysts.json`) into a fund desk. They
pitch; you are the research head who reads everything, checks the claims that
matter, and writes the memo; the operator decides and trades. Research support,
not advice.

Work from the project root. Commands are run for the operator; he does not use
a terminal.

## The desk's job (set 11 Nov 2026)

The operator's objective: **find and time a few AI-infrastructure names that
can multiply, without a bad run eating the money he lives on.** He is the PM;
the desk briefs and times; sizing, cash and positions live only in his separate
portfolio dashboard, and he places the trades. Every memo serves three lanes on
the Signals page:

- **Fund**: the long-term ETF sleeve (SMH, QQQ), bought in steps.
- **Shots**: inflection names that could multiply. Most watchlist names sit here.
- **Core list**: large-cap calls. Since 5 Dec 2026 a core row opens a new
  scorecard call against SMH only when it carries `"scorecard": true`, and only
  when the operator asks for one. Calls already open stay open until the row
  leaves `accumulate`.

`python3 desk/build.py` computes the rest: the tide, freezes, each name's state
against its lines, the setup lab and order sheet, and the one-way feed
`desk/store/signals.json` that the portfolio dashboard reads. The desk holds no
money (since 5 Dec 2026): never write a balance, pot, position size, share count
or cost into the memo, the Telegram note or any desk file. Read
`desk/store/decision.txt` after the build: it is the decision sheet in plain
text and opens the Telegram summary. Never write a watchlist ticker or a level
from it into a tracked file.

### Rules from the 14 Nov 2026 memo on (`build.py` enforces them)

- **`sleeve`** on every accumulate, track and watch row: `fund`, `shot` or
  `core`. A shot is a name whose case rests on an inflection not yet in the
  numbers. Watchlist names (action `track`) get the same full row as scored
  calls.
- **`levels.breakBelow`** on every accumulate and track row: half a typical
  day's range under the floor the buy line rests on (`support.py` prints it).
  A daily close below it **freezes buying** on that name. The buy line is the
  floor plus the larger of 3% or half a typical day's range.
- **No line-chasing.** `build.py` refuses a memo that lowers a frozen name's
  buy line unless the row carries `"reargued": {"text": "...", "source":
  "https://..."}`: a new sourced fact about the business, never "it is cheaper
  now". Without one, keep last week's lines and say it is frozen.
- **Shots need an upside case and milestones**, instead of "cheap against
  peers":
  `"upside": {"case": "what must be true for 3x or more", "multiple": 3,
  "by": "2028", "math": "revenue x margin x multiple = price, shown",
  "sources": ["https://..."]}` and
  `"milestones": [{"what": "...", "by": "YYYY-MM-DD", "source": "https://...",
  "status": "pending|hit|missed"}]`. Update each status every week. A `hit`
  milestone unlocks the last third of that name's steps; a `missed` one is
  said plainly in the thesis. `valuation` is still required: for a
  pre-earnings name say what it is valued on.
- **Optional levels**, all judged on the daily close: `buyAbove` (a
  buy-on-strength trigger), and for a watchlist name he has
  chosen to cap, his two exit steps `exit1`, `exit2` and `buyBack`. Never add
  exits he has not chosen; list watchlist names whose mode is undecided in
  `flags` as one question.
- **`voices`** (required): what each seat is DOING, not only saying.
  `[{"handle": "ren_stocks", "doing": "long|adding|hedged|trimming|raising
  cash|short|mixed|quiet", "note": "one sentence", "change": {"date":
  "YYYY-MM-DD", "text": "what changed"}, "conflict": "paid promotion, a
  referral code, a disclosed position", "url": "https://x.com/..."}]`.
  `change` and `conflict` only when true. A seat selling something is a
  conflict: say so.
- **`hunt`** (optional, at most five): names not on the watchlist that could become
  shots. `[{"ticker", "name", "why", "trigger": "what makes it a shot row",
  "checks": {"constraint", "size", "inflection", "funding", "analyst",
  "missed"}, "sources": []}]`. `size` uses the sheet's market cap; `funding`
  looks at the share count trend and cash; `missed` is what the crowd has not
  priced.
- **Tide.** When the page says the tide is out, every row's plan is first step
  only. Do not argue a name into a bigger step because it fell.
- **Quick trades.** The setup lab decides what is tradable; on 11 Nov 2026
  nothing was (no setup beat buying on any day once entries were realistic).
  Never present a level as a quick trade the lab has not passed.
- **SEC filings (since 5 Dec 2026).** `reading.md` now opens with the SEC
  block from `desk/filings.py`: share sales (424B, S-3, S-1, 8-K item 3.02),
  open-market insider buys and sales (Form 4 codes P and S), planned sales
  (Form 144), 5% holders (13D/13G) and late notices for the week's names. They
  are primary evidence with a filing link: cite the filing, not a post about
  it. Information only, not tested yet (Rule 9): a filing never moves a line
  or freezes a name on its own; if one changes the case, say so in the thesis
  or `flags` with the link. Non-US lines show "not covered".
- **The tape (since 5 Dec 2026).** `reading.md` opens with the tape block
  from `desk/tape.py`: official factory numbers printed in the window (Korea
  chip exports, the Taiwan panel's monthly revenue with y/y and m/m,
  TrendForce DRAM/NAND contract price direction) and what is not out yet.
  Use them in `picture.now` and `picture.next` ahead of any analyst's relay
  of the same number, and cite the source URL the tape gives. If a print is
  missing that should be out, look it up and log it with `tape.py add` (see
  the daily-digest routine) before writing. Information only, not tested yet:
  a print never moves a line on its own.
- **Reading.** After the tape and SEC blocks, `reading.md` has "On your names first": posts that name
  a watchlist, plan or hunt-list ticker. Read that block first, then the roster. Roles are in `desk/analysts.json`.
- **Roster health** (first memo of each month): read `rosterHealth` in
  `desk/store/brain.json` and suggest one add or drop in `flags`, with the
  numbers. The operator decides.

## 0. When to run (set 28 Oct 2026)

**Saturday 13:30 MYT is the main run, and it always runs** (moved from 10:00 on 12 Nov 2026 so it starts after the weekly usage reset at 13:00). By then every
market is shut, so the sheet holds closing prices everywhere (no intraday mix).
The week's US results (Tue–Thu after the close), Korean and Taiwanese results
and the Friday close are all in, and the operator has the weekend to read it.
Between Saturdays, results reach the desk through `event-update`, triggered by
the daily digest the morning after.

- **Scheduled Saturday run:** skip only if a memo was already written on
  Friday or Saturday (under 2 days old). A mid-week memo run by hand does
  **not** block Saturday. To skip: run `python3 desk/collect.py` and
  `python3 desk/build.py`, send a one-line Telegram note ("Weekly memo
  skipped: the last memo was <date>; next one on <next Saturday>"), and stop.
- **By hand, Monday to Friday:** first read the latest memo's calendar. If a
  list name reports, or a hyperscaler gives capex guidance, within the next
  48 hours, tell the operator: a memo now would be overtaken before he reads
  it, so the better move is an `event-update` after the print and the full
  memo on Saturday. If he still wants it, run it; flag in `flags` which prints
  it lands before.
- Calendar dates for list names come from the company's own IR page or
  release. A date from a tracker alone is written "expected" and re-checked by
  the daily digest the day before (on 24 Oct a tracker gave Samsung 30 Oct; it
  was 29 Oct).

## 1. Gather

```bash
python3 desk/collect.py          # fresh posts + anything forwarded to the bot
python3 desk/prices.py           # today's price snapshot from the Google Sheet
```

Window: from the date of the latest `desk/memos/*.json` (or 7 days ago if none)
to today. Then:

```bash
python3 desk/prep.py --since <window start>
```

Read `desk/store/reading.md` in full. Open every `[screenshot file: …]` with
Read, since screenshots are subscriber posts. Read the previous memo so the
accumulate list has continuity. Skim `docs/data.js` layers and narratives for the
existing picture.

## 2. Check what matters

A claim that drives a conclusion (a price hike, a capacity move, an order, a
guidance number) gets checked against a primary source: filing, company
release, reputable press. Use WebSearch/WebFetch. If you cannot confirm it,
it may still appear, but written as "per @handle, unconfirmed". Never
upgrade an analyst's claim into a fact.

## 3. Write `desk/memos/<today>.json`

Valid JSON, this shape (`desk/build.py` validates it):

```json
{
  "date": "YYYY-MM-DD",
  "window": { "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" },
  "headline": "One sentence: the single most important thing this week.",
  "verdict": "Optional (from 28 Nov 2026), under 120 characters: the issue's opening line on This week, two short sentences, the call then the reason (the second is set bold). No figure that is not elsewhere in the memo. Leave it out and the page builds one from the tide and the calls' states.",
  "picture": { "now": ["para", "para"], "next": ["para", "para"] },
  "accumulate": [{
    "ticker": "MU", "name": "Micron", "action": "accumulate|watch|trim|avoid|track",
    "confidence": "low|medium|high",
    "thesis": "Two sentences on why it wins and why now.",
    "whyCheap": "What the market is missing or mispricing.",
    "valuation": { "text": "12x forward P/E vs 22x peer median", "source": "https://..." },
    "catalyst": "Dated or datable event that forces the re-rate.",
    "zone": "Where to accumulate and the logic, e.g. 'below US$X, which is Yx forward earnings'",
    "invalidation": "The fact that kills the idea (a trigger, not a price).",
    "levels": { "currency": "USD", "buyBelow": 1171, "addBelow": 965, "stopAbove": 1171, "trimAbove": 1562 },
    "test": { "metric": "SK hynix share of HBM revenue", "threshold": "holds at or above 45% in Q3", "sourceName": "Counterpoint HBM tracker", "source": "https://...", "by": "YYYY-MM-DD" },
    "analysts": ["handle"], "sources": ["https://x.com/...", "https://..."]
  }],
  "board": [{
    "ticker": "MU",
    "views": [{ "handle": "jukan05", "stance": "bull|bear|mixed", "note": "why, in ≤15 words", "url": "https://x.com/..." }],
    "read": "The desk's one-line read on the ticker, especially where analysts disagree."
  }],
  "market": {
    "summary": ["para"],
    "movers": [{ "ticker": "ALAB", "chg1w": 40.2, "why": "reason", "source": "https://..." }],
    "positioning": [{ "text": "Korean retail bought $300m of leveraged memory products in 1-23 Oct", "source": "https://..." }],
    "calendar": [{ "date": "YYYY-MM-DD", "ticker": "MU", "event": "MU FQ1 earnings", "source": "https://..." }]
  },
  "pushback": ["The strongest bear case against this week's consensus."],
  "flags": ["Gaps: unconfirmed claims, missing prices, collector failures."]
}
```

### How to fill each section

- **Picture.** Now: which layer is the binding constraint and what moved
  this week. Next: what the next 1–3 quarters look like and which signpost
  decides it. Plain words; the operator is not an engineer.
- **Accumulate list.** At most 5 `accumulate`, plus any `watch`/`trim`/`avoid`
  worth saying. A name qualifies only with all four: it sits on a real
  constraint, at least one analyst makes a specific case, the valuation is
  reasonable against peers and growth (sourced: a filing-based number, or a
  named data page), and there is a catalyst. Candidates come from the guide's
  companies plus any ticker an analyst argues for. Carry last week's names
  forward unless the reading changed; say why when an action changes. Removing
  an `accumulate` closes its scorecard call, so do it on purpose.
- **Zone and levels (support + valuation, since 18 Oct 2026).** Run
  `python3 desk/support.py` for daily swing-low floors from the sheet's
  `price_history` tab (add a six-column block there for any new name: the
  ticker in row 1 and `=GOOGLEFINANCE("EXCH:TICKER","all",TODAY()-380,TODAY(),"DAILY")`
  under it, seven columns after the last block; the Google Sheets connector
  can write it. The tab has 80 columns and is full after TSM at BS, so add
  columns first). The
  buy line sits 3% above the floor the stock is testing; the add line is the
  next floor down; stop adding at the valuation ceiling (a sourced forward
  multiple). Take the lower of support and valuation; when the nearest floor
  is far away (a gap), valuation sets the buy line. State a "support broken"
  close in the zone text. The zone is stated as the logic. `levels` carries the same numbers for
  the price alerts: `buyBelow` (top of the accumulate zone), `addBelow` (the
  add-on-a-drop level), `stopAbove` (stop adding; defaults to `buyBelow`),
  in the sheet's currency for that ticker. Required for every `accumulate`
  name; optional for `watch` names with a revisit level. The numbers must
  appear in the zone text too. Never invent a price the sheet or a source
  doesn't give you.
- **Tested lines (since 6 Nov 2026).** Run `python3 desk/ta.py <tickers>`
  before setting levels. It back-tests each moving average and floor on the
  same history: touches, how many held, the 10-session return after, and a
  score pulled towards the all-names rate. Prefer a buy line at a line that has
  held before on this name (two or more tests) and is rising; say in the zone
  text which line it is and its record ("Floor 331.92, held 4 of 4"). A line
  with no judged test is a guess, so say so. Each record also shows the last
  year alone; prefer a line that is still holding in the last year. The pooled
  result on 6 Nov 2026 (four years of bars): no kind of line held much more
  than half the time; the 200-day held 57% overall but 25% in the last year.
  A level is never the whole case. `support.py` floors use the last year only.
- **No chasing (since 28 Oct 2026).** A buy line moves up only when the stock
  has built a new, higher floor and is testing it. When `support.py` prints
  `STRETCHED` (more than 8% up in five sessions), the nearest floor below is an
  old one the stock just reclaimed: keep the last memo's lines and say "hold
  zone, no chasing" in the zone text.
- **Trim level (since 28 Oct 2026).** Every `accumulate` and `track` row
  carries `levels.trimAbove`: the lower of (a) the consensus price target on
  the same valuation page and (b) the forward multiple 25% above the
  stop-adding multiple (8x → 10x). Where the stop-adding line is a chart level,
  not a multiple, use a stated multiple and show it. Write it in the zone text
  ("trim above $X, the consensus target"). The alert says "take some profit,
  if you hold it"; it is a plan, not an instruction.
- **Named test (since 28 Oct 2026).** Every `watch` row needs `test`: the
  metric, the number that passes, the named source that will report it (a
  company release, or a named tracker such as Counterpoint, TrendForce or
  Bernstein, with a URL), and a date if one is known. Use it on `accumulate`
  rows too when one data point decides the call. Never set a test a company
  will not disclose (for example a customer's share) unless a named tracker
  publishes it. The event update judges the result against this test.
- **Watchlist (since 5 Dec 2026; it replaced holdings.json).**
  `desk/store/watchlist.json` (private) lists the tickers the desk tracks
  closely: tickers only, no quantities, cost or ownership. Each gets an
  accumulate-list row with action `track` (older memos say `holding`; the
  build reads both): support-based levels and alerts, a short thesis and
  invalidation, no scorecard call, and no four-test requirement. Write
  "watchlist" or "tracked names", never "your holdings". Never name watchlist
  tickers in `data.js`, commit messages or anything public.
- **Events since the last memo.** Read `desk/memos/events/`. An event marked
  `breaks` means that call should close this week unless you explain why not.
- **Cloud reports (since 1 Nov 2026).** Run `git -C ~/Documents/Claude/ai-desk-private-backup fetch -q origin`
  and read any report on `origin/claude/desk-reports` (`reports/`) dated after
  the last memo; copies of the 2-5 Nov run are in `desk/store/archive/cloud-reports/`. Treat them
  as a colleague's notes: re-check every number you reuse, and answer their
  "for the Saturday memo" questions in `flags`.
- **The page reads the memo (since 1 Nov 2026).** The Desk cockpit draws each
  row's daily closes from the sheet's `price_history` tab over its `levels`,
  and its "Next up" list comes from `market.calendar` and `test.by`. So: give
  `test.by` whenever a date is known, and if a new list name has no
  `price_history` block, add one (or put it in `flags`), or its chart stays
  blank.
- **Board.** Tickers where an analyst took a clear stance in the window; each
  view links the post. 8–15 rows. Put disagreements first. Every view feeds the
  analyst track record (`desk/store/stances.json`, built by `build.py`), so
  record a stance only when the post actually takes one.
- **Track record.** From the fourth memo on, read the track record in
  `desk.js` (`track`). If an analyst's scored calls trail SMH badly over 8+
  calls, say so in `flags` and suggest a replacement; the operator decides.
- **Market.** `chg1w` comes only from `desk/store/prices/<today>.json`.
  Check what period it covers before calling it "the week": on 24 Oct 2026
  the sheet's `Chg1W` measured from the 12 Oct close (about 12 days). In the
  text, prefer the change since the last memo's snapshot (compare the two
  dated price files), and flag the gap. A mover's `why` needs a source or is
  left out. Calendar: next ~3 weeks. Give
  every calendar item for a name on the list its `ticker`: the daily digest
  uses it to trigger an event update the day after. Give the hyperscalers'
  results (MSFT, GOOGL, AMZN, META, ORCL) a `ticker` too: their capex guide
  moves every call on the list, so they get a "capex read" event update. Mark
  unconfirmed dates as "expected" in the event text.
- **Positioning (since 28 Oct 2026).** Answer one question: is the move
  positioning or fundamentals? List 3-5 sourced items in
  `market.positioning`: fund flows or de-grossing (Goldman Prime and similar,
  via posts), retail leverage (Korean leveraged products, SOXL), credit
  (CDS, neocloud bond yields), short interest where reported, and the stretch
  lines from `support.py` (five-session move against SMH, distance from the
  50-day). No flow data feed exists in the desk; every item needs a source,
  and the sheet-based stretch lines cite the sheet.
- **Sceptic and macro seats.** The roster is 11 analysts (`desk/analysts.json`).
  Two sceptic seats argue the other side: @FundaAI (joined 28 Oct 2026) and
  @labubu_trader (5 Nov 2026; a bearish semis trader, short SOXX, macro-led,
  short trade calls rather than research). Two macro seats, @GavinSBaker and
  @citrini, set the wider frame. Read the sceptics first when writing the
  pushback, and put every seat's views on the board like anyone else's.
- **Pushback.** Most of the roster leans bull. Write the other side
  so it could be believed: valuation, capex digestion, double-ordering,
  supply catching up.
- **Paid content.** Posts tagged PAID/forwarded or SCREENSHOT are
  subscriber-only. Use them for judgement; never quote them verbatim, and
  never cite them in `data.js` (the guide is public).

## 4. Build, update the guide, check

```bash
python3 desk/build.py     # must print no ERRORS; opens/closes scorecard calls
```

**Feed the guide (since 27 Nov 2026, operator's choice).** Add 2-4 of the
week's biggest dated developments to `docs/data.js`, newest first, following the
`log-development` rules: read the primary source (company release, SEC filing,
regulator, a named press report), never a subscriber post, and no prices. Add a
company fact when a number matters going forward, and bump `meta.updated`.
Then `python3 docs/check.py` must show 0 errors. A quiet week may add none; say so.

**The public page.** `build.py` also writes `docs/desk-public.js`, the public slice
of the issue (`desk/public.py`): headline, picture, board, voices, market,
pushback, dates and the record as % returns. Watchlist and plan names, zones,
levels, entry prices and money never go in. A sentence that mentions a zone,
a break line, a freeze, the watchlist or "your holding" is cut out and printed as
`WARNING: left off the public page`. Read those lines: if a cut leaves the
public headline or picture thin, write those parts so the market reading
stands on its own and keep the desk's own rules in `flags` and the calls.

The build must also print `signals.json written` or `signals.json unchanged`:
that file is the one-way feed his portfolio dashboard reads (contract in
`AGENTS.md`). The desk never opens his portfolio.

After the build, read `desk/store/decision.txt` and run `python3 desk/sync_theses.py`
(a dry run: it reads `signals.json` and prints which of his dashboard's level
numbers differ from the desk's). In a session with the operator, show him the
list and run it with `--write` only on his yes; in a scheduled run, put the
list in the Telegram note and do not write.

Open `docs/index.html#week` in the browser pane and confirm the issue renders (then `#workings` for the full memo). Use
the `explorer` preview server (`.claude/launch.json`, port 8791, serves `docs/`): the pane
shows a `file://` page as a static snapshot without its scripts. Stop the
server afterwards.

## 5. Send the Telegram summary

Write `desk/memos/<today>-telegram.txt`, plain text, under ~3,200 characters.
It opens with the decision sheet (copy `desk/store/decision.txt` as it is),
then:

```
DESK MEMO · 24 Sep 2026
<headline>

PICTURE
• …(3 bullets)

ACCUMULATE
• MU, accumulate (medium): one line. Zone: … 
• …

BIGGEST DISAGREEMENT
• …

PUSHBACK
• one line

FLAGGED
• …

Full memo: open docs/index.html → This week
```

```bash
python3 desk/send.py desk/memos/<today>-telegram.txt
```

## 5b. Refresh the phone copy (since 2 Nov 2026)

```bash
python3 desk/snapshot.py      # writes desk/store/snapshot/desk.html (private, gitignored)
```

It prints its size (about 430 KB since 5 Dec 2026; a WARNING if over
500 KB). Then publish that file to the SAME private artifact, the link in
`desk/store/snapshot/artifact-url.txt`. With the artifacts tools that send a
file from disk: `get_artifact` with that link for its slug and live version,
`list_files` for the page's path, then `publish_files` with that slug,
`base_version`, the file as that path (normally `index.html`), and
`label: "Memo <date>"`. The bytes go straight from disk, so there is no need
to read the live page first. With an older Artifact tool, pass the link as
`url`, no `icon`, and the same label. Never publish it anywhere else or make
it public: it holds the watchlist and levels. If no artifact tool is
available in this run, say so at the top of the Telegram note and carry on.
Add the link to the Telegram summary's last line ("Phone: <url>").

## 6. Commit and push (public files only)

Commit only `docs/data.js` and `docs/desk-public.js`, as `weekly: memo <date> public
note and guide`, and push to `main` (GitHub Pages updates in a minute or two).
Before committing, check `git diff --stat` lists nothing else, and grep both
files for RM amounts, "zone" and the tickers in `desk/store/watchlist.json`:
none may appear. Everything else (memo, store, `docs/desk.js`) is gitignored and
stays on this Mac.

## Rules

- No number without a source. A price comes from the sheet snapshot; a
  valuation, guidance or capacity number comes from a URL.
- An analyst's claim is a claim. Say whose it is.
- Report failures at the top of the Telegram summary (collector down, sheet
  missing prices, a claim you could not check).
