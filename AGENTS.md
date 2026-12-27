# AGENTS.md: AI Infrastructure Explorer + fund desk

The one rulebook for any AI agent working in this folder: Antigravity (Gemini,
the main tool since 6 Dec 2026), Codex, Claude Code, or whatever comes next. `CLAUDE.md` only points here, so keep
every project rule in this file. People should start with `README.md`. Paths
are relative to the project root.

## Who you work for

- **Mike** (also nainaii), in Malaysia (MYT, GMT+8). A crypto and finance
  professional, not a software engineer, who does not use a terminal. Run the
  commands yourself and explain each change in one plain-English line.
- Currency is MYR by default (also USD, HKD, SGD). Write dates as DD Mon YYYY
  and times in MYT.
- When a request is vague, ask a few questions first, all in one list.
- **Never make up a number.** Prices, balances, percentages, dates: read them
  from a source or the desk's files, compute them, or say "not available" and
  why.
- **Check it works before saying done:** run it, or open the page.
- **Money talk is research support, not advice.** Give levels, sizing logic
  and what would change the view. Mike places the trades.
- **Never ask for, store or type a seed phrase or wallet private key.** Mike
  pastes tokens into `desk/.env`; agents never type them. The same goes for
  `SEC_CONTACT`, his contact email for the SEC radar.
- **Scheduled runs have nobody to answer.** Finish what you safely can and put
  anything missing or failed at the top of the report.
- **Anything visual** (pages, decks, video) follows the house style in
  `~/.claude/HOUSE_STYLE.md` on this Mac. Read it before designing. Never use
  the Claude or Anthropic name or logo.

## The objective (set 11 Nov 2026)

Find and time a few AI-infrastructure names that can multiply, without a bad
run eating the money Mike lives on. Mike is the PM: the desk briefs and times;
sizing, cash and positions live only in his separate portfolio dashboard (since
5 Dec 2026), and Mike places the trades. Judge every change by whether it
helps decide what to buy, when, and when to stop.

**The lean desk (5 Dec 2026).** Mike is a retail investor and the desk is his
personal AI analyst. He reads one page and a 3-line note in 2-3 minutes a week,
30-60 seconds on a day something material happens, 5-10 minutes on the first
Saturday of the month. The weekly issue answers five questions: what is
happening in the chain, where the next opportunities are, what to buy, hold,
avoid or exit and why, what changed, and how good the record is. In his words:
discovering new opportunities matters more than re-reading the same names;
never force a call; keep the X analysts' insight (they show the retail
narrative) without following their convictions; keep an honest record. Each
idea is **long** (12-36 months) or **short** (weeks to 3 months, with an end
date). The old lanes (fund, shots, core) live on only inside the adapter that
feeds alerts and `signals.json`.

**The model portfolio and the briefs (6 Dec 2026; Long/Short upgrade 17–18 Dec 2026).**
Mike wants clear direction and an honest simulated track record over the next
few months before following with real money. Every weekly issue and every
**pre-open brief** (Monday and Wednesday 20:30 MYT, before the US open) carries
a `fund`: target weights in % of a **Long/Short Model Portfolio** (SMH plus
long `buy`/`hold` ideas and short `short`/`avoid`/`exit` ideas; 15% cap per
name, 40% cap on the short book, 20% on short-horizon ideas, up to 130% gross).
**Global markets open (18 Dec 2026) + Physical AI & Robotics layer (26 Dec 2026) + Trade Hunter Escalator (27 Dec 2026):**
Any market is fair game — US, Japan, Korea, Hong Kong, Taiwan, Europe (plus
options and perps). Keep discovering quiet leaders early (like Elite Material
and Alchip) wherever they trade; Mike will arrange broker access for non-US
markets as needed. Layer 12 (`robotics`: Physical AI & robotics) competes for
the same Model Portfolio weights alongside semis: use global actuator/motion
makers (`2049.TW`, `4583.TW`, `6324.T`, Taiwan MOPS robotics basket) as factory
proof, with an ~80% trading focus on liquid US momentum and short plays (`BOT`,
`HUMN`, `KOID`, `SYM`, `TER`, `TSLA`, plus SEC dilution/NAV-premium checks).
`desk/hunter.py` (free `yfinance` + SEC EDGAR + GitHub API) runs Mon–Fri before
the US open and supplies live global OHLCV (including Japan/TPEx `#N/A` sheet
gaps), short % of float, options IV, volume-backed breakouts (2025–2026
walk-forward PASSED: `+14.18%` avg / `+10.10%` edge vs SMH, `-12%` stop), and
dilution/NAV trap alarms (blind dilution shorting FAILED: 66% squeezed — never
naked-short parabolas). `docs/data.js` is frozen as a reference archive unless
Mike asks via `/log-development`. The record scores the Model Portfolio against SMH with Long vs Short attribution. No personal
watchlist is shown in the main flow (replaced by the **Hype & Narrative
Radar**). Keep all prose short and bullet-ready (never dense walls of text).
The desk never holds a dollar amount; Telegram carries the 3-line notes.

## What this is

One web page with two parts.

- **The guide** (`docs/`): a static, offline-first field guide to the AI
  hardware supply chain. `docs/data.js` is the curated product.
- **The desk** (`desk/`): follows 13 X analysts (two sceptic seats,
  @FundaAI and @labubu_trader, two macro seats, @GavinSBaker and
  @citrini, plus robotics seats @GoingBallistic5 and @TheHumanoidHub; the roster is `desk/analysts.json`), collects their posts twice a day (10:00 and 23:00 MYT),
  reads the official numbers (Taiwan's monthly sales for the whole market,
  Korea's chip exports, TrendForce, SEC filings) and writes a weekly
  **issue** (`desk/memos/issues/`): the chain layer by layer, up to three
  new opportunities, the list (buy, hold, avoid or exit, each with a
  buy-up-to price, an exit trigger and a next check), what changed, and the
  record. The weekly memos it replaced (`desk/memos/*.json`, to 5 Dec 2026)
  stay readable.

The page follows design D (1 Dec 2026), built from the house style's Nate Parrott
study: warm paper and ink (Night mode keeps the same character), Newsreader heads,
DM Sans and DM Mono, all built into `style.css`. Purple is the desk's own colour
(its chip logo, its cursor, the live price, the product drawings); blue only marks
selection; green and red only data. Five pages: **This week**, **Record**, **Signals**
(private: the tide, what needs a look, the tape of official factory
numbers, the watchlist and every tracked name against its lines, in lanes; no money), **Workings** (the full memo, folded) and **Guide** (The chain,
Storylines, Timeline: rebuilt 1 Dec 2026 as an explainer site, each of the 12 layers drawn as
the real thing it makes or runs on; since 6 Dec 2026 The chain is a mind map with a storyline
bar and a reading panel, and the guide reads as a dense research page, not a landing page). A menu bar runs across the top on a computer; a tab bar sits at
the bottom on a phone. Search with ⌘K or `/`.

This week shows the newest issue (since 5 Dec 2026): the headline and the list
at a glance, what changed, each idea on a field coloured by its verdict with its
working in folds, the next opportunities, the chain layer by layer, the record and a
two-week calendar. "Older memos" opens the design-D canvas of the old memos, marked
as superseded. Record, Signals and Workings still read the old memos and the legacy
scorecard until the page is rebuilt.
The public site has no `desk.js`, so it shows a public This week and Record
from `desk-public.js`, then the Guide.

**Viewing it on this Mac.** Start a local server and open the link:

```
python3 -m http.server 8791 --bind 127.0.0.1 --directory docs
```

Then open `http://localhost:8791/#week`. This shows the full private desk,
charts included, because `docs/desk.js` sits on this Mac. Double-clicking
`docs/index.html` in Chrome or Safari works too. A preview pane that shows a
`file://` page as a still picture runs no scripts, so it looks empty or loses
its charts; use the server. The public site has no `desk.js`, so it shows no
charts, calls or Signals by design.

The old v1 system (scoring, tiers, expert seats, claims ledger, vault, price
plumbing) is archived at git tag `v1-archive` and is not to be revived.

## Layout

```
AGENTS.md          this rulebook
CLAUDE.md          points here, plus Claude-only notes
README.md          what it is, for people
docs/              the web page; GitHub Pages serves this folder from main
  index.html       the page
  style.css        the styles
  app.js           rendering and routing
  data.js          THE GUIDE: hand-edited, public
  check.py         validates data.js
  desk-public.js   generated: the public slice of the weekly issue (tracked)
  desk.js          generated: the private desk pages (gitignored)
desk/              the automation: plain Python, standard library only
  *.py             the scripts (table below)
  analysts.json    the roster (edit to add or drop an analyst)
  CLOUD_BRIEF.md   prompt for a hand-started cloud run (public: no data)
  agent.py         runs one routine with Antigravity (agy), for launchd
  launchd/         the background jobs and the three AI runs, prompts/ holds
                   the AI runs' prompts (installed copies of the jobs live in
                   ~/Library/LaunchAgents)
  memos/           issues/ (the weekly issue, since 5 Dec 2026), the old
                   weekly memos, events/ (private, gitignored)
  store/           everything collected and computed (private, gitignored)
    HANDOVER.md    dated status: read it first for any desk work
    archive/       retired notes and the Nov 2026 cloud reports
  .env             TELEGRAM_BOT_TOKEN and SEC_CONTACT (never committed)
.agents/skills/    the four routines, one SKILL.md each (since 6 Dec 2026)
.claude/skills/    links to the same routines, for Claude Code
```

## Hard rules

1. **The page stays five hand-written files in `docs/`:** `index.html`,
   `style.css`, `app.js`, `data.js`, `check.py`. No frameworks, no build step,
   no CDN, no fetch of local files. Opening `docs/index.html` from disk
   (`file://`) must work. The page also loads `desk.js` (private) and
   `desk-public.js` (public slice) when they are present.
2. **`docs/data.js` is hand-maintained and valid JSON** after the
   `window.DATA =` prefix. Edit it directly; never generate it. (`desk.js` and
   `desk-public.js` are the generated files, written by `desk/build.py`.)
3. **No number without a source.** A fact, development, valuation or memo
   figure carries a URL. Prices come only from the Google Sheet snapshot. Say
   "not available" instead of estimating.
4. **No live data in the guide.** Prices, multiples and scorecards live only
   in the desk (dated memos). Never put a price into `data.js`.
5. **Automation lives only in `desk/`, and stays small:** plain Python,
   standard library, no long-running process. No scoring of posting
   frequency, no expert seats, no ledger of analysts' claims, no extra pages.
   (The desk's own forecasts are scored in `desk/ledger.py`; the crowd read in
   `desk/scan.py` counts who is talking about a name, not how often an
   analyst posts.)
6. **The repo is public (GitHub Pages).** Everything the desk collects or
   writes is gitignored: `desk/store/`, `desk/memos/`, `docs/desk.js`,
   `desk/.env`. The store holds the private watchlist (`watchlist.json`),
   plans and levels: no watchlist ticker or level from it goes into a tracked
   file, a commit message or anything public. Since 5 Dec 2026 the desk holds
   no money at all: no balance, pot, position size, share count or cost
   anywhere in it (the model fund's target weights in %, since 6 Dec 2026,
   are not money) (`build.py` refuses to write `signals.json` if one appears).
   **The desk never reads or writes Mike's `portfolio.json`** (another
   project). The only bridge to his portfolio dashboard is the one-way
   `desk/store/signals.json` (below), plus `desk/sync_theses.py` for level
   numbers, dry run unless Mike says yes. Never commit or
   quote subscriber (paid) posts; `data.js` cites free sources only.
   **One exception, since 27 Nov 2026:** `docs/desk-public.js` is tracked and
   published. `desk/public.py` builds it from a whitelist (no watchlist, plans,
   amounts, zones, break lines or entry prices; calls as % returns only) and
   cuts any sentence that looks private. Widen that whitelist only when Mike
   says so.
7. **Curated, not exhaustive.** A company joins the guide only by sitting on
   a constraint. The accumulate list may name others; the guide does not have
   to.
8. **Before committing:** `python3 docs/check.py` (0 errors) and
   `python3 desk/build.py` (no ERRORS). Before pushing, check the diff holds
   no amounts, zones or watchlist tickers.
9. **Evidence before levels.** A level, setup or timing rule is shown as
   tradable only when the lab says so (`desk/setups.py`: realistic entries, no
   look-ahead, judged against buying on any day). On 11 Nov 2026 no
   quick-trade setup passed and plain monthly buying beat both timing rules
   for the fund. Say that plainly; never dress a line up as an edge. A
   buy-up-to price is a valuation, not a timing signal: it carries its
   valuation logic and its source.
10. **Amounts live outside the desk.** Since 5 Dec 2026 reserve, pots, risk
    per trade and position sizes live only in Mike's portfolio dashboard. The
    desk gives verdicts, buy-up-to prices, exit triggers, alert levels and,
    since 6 Dec 2026, the model fund's target weights in % (`fund` in each
    weekly issue and brief; rules in `.agents/skills/weekly-update/SKILL.md`
    step 6, enforced by `build.py`). It never computes an amount. The record
    scores the fund against SMH (`ledger.py`: it moves to each issue's weights
    at the first SMH close after the issue and drifts until the next).
    Research support, not advice.
11. **The record (since 5 Dec 2026).** `desk/ledger.py` rebuilds
    `desk/store/ledger.json` from the issues on every build. An idea opens at
    the first issue that lists it and is priced at the first close after that
    date (a weekly snapshot, marked approx, only when the sheet has no daily
    bars). It turns when an issue changes its verdict and closes when an issue
    drops it, flips it to the other side, or its short-term `until` date
    passes. Returns are measured against SMH (hold counts as long; avoid and
    exit as short), split-safe, and summed by horizon; forecasts are scored
    with a Brier score against their base rate. Names marked suspect in
    `desk/store/integrity.json` are not scored. The September to December
    scorecard (`calls.json`, `stances.json`) was frozen on 5 Dec 2026 as the
    legacy record, losses included; nothing opens there any more. Never edit
    `ledger.json`, `calls.json` or `stances.json` by hand, and never rewrite
    an old issue to change the record.
12. **Blind second opinion.** Every new idea, and every idea on the first
    Saturday of the month, is re-checked by a fresh agent that sees only
    prices, history, the tape, the SEC log and the web, never the desk's own
    view (`.agents/skills/weekly-update/blind-recheck.md`), run as a separate
    `agy -p` process per name. Check what it claims against the sources before
    using it.

## Routines

Each routine is a plain-Markdown `SKILL.md` that any agent can follow. The
files live in `.agents/skills/<name>/` (since 6 Dec 2026) and are linked from
`.claude/skills/<name>/`, so edit them in one place.

| Routine | When | What |
|---|---|---|
| `weekly-update` | Saturday 13:30 MYT (scheduled; skipped if a weekly issue is dated that Friday or Saturday), or "run the desk" | Gather, re-judge the list, spend most of the run on discovery (the scan, the analysts' new names), blind second opinion, set the model fund, write `desk/memos/issues/<date>.json`, build, 0-3 sourced guide developments, a 3-line Telegram note, commit and push only `docs/data.js` and `docs/desk-public.js`. The first Saturday of the month adds a blind re-check of every idea |
| `preopen-brief` | Monday and Wednesday 20:30 MYT (scheduled), or "brief me" | Re-judge the list on the latest prices and news, set the model fund's weights, write a `brief` issue (no new ideas: those wait for Saturday's second opinion), build, a 3-line Telegram note with the direction. Commits nothing |
| `daily-check` | 10:30 MYT Sunday to Friday (scheduled), or "anything I need to know" | Read everything new; log official numbers (the tape); write event reads for calendar items and next checks, settling forecasts; write an `update` issue if a verdict must change; Telegram only on one of six material triggers |
| `log-development` | Mike shares a filing, release or post | One dated, sourced entry in `docs/data.js` |

### Brief and daily check reporting

- **Pre-open brief.** Lead with the model fund's target weights, any moves
  and why. Then give the price against the desk line for the closest decision,
  the most important fact behind the call, and the next check. Keep the full
  list in the issue. Use the sheet's market close date when citing a close.
  Check upcoming release times against the issuer or agency and give them in
  MYT. If the run finishes after the open, label it as late.
- **Daily check.** Lead with a changed verdict, a hit exit line, or the most
  important new reading against the desk's threshold. Include watchlist
  notices even when the idea list is unchanged. Use the notice and alert logs
  to say whether an alert was already sent or is still pending. Follow the
  existing Telegram triggers and let the regular alert job send its own
  notices. Keep a short dated summary in the run log so it can be read after
  `daily.txt` is overwritten.
- **Verify the outcome.** Put any issue that limits the read up front, with
  the affected source. Give the price cut-off and distinguish a fresh run
  from complete coverage. Verify the dated issue or daily log, the build
  result, and the Telegram send result when applicable before reporting
  completion. Label any score as model-fund or idea-list performance and give
  the period or price date used.

The old routines (`weekly-memo`, `daily-digest`, `event-update`) were retired
on 5 Dec 2026 and are kept at git tag `v2-memo-archive`.

**Session close.** When Mike says "close the session" or "update everything":
add a dated entry to `desk/store/HANDOVER.md`, bring `README.md` (and this
file, if a rule changed) up to date, run the two checks, then commit and push
straight to `main` (no branch or PR for this repo). Read live numbers from
`desk/store/` and `launchctl list`; never carry a number forward from a doc.

## What runs on its own

**Background jobs (launchd, plain Python, no AI).** Logs go to
`~/Library/Logs/desk-<name>.log`.

| Job | When (MYT) | What |
|---|---|---|
| `com.aie.desk-collect` | 10:00 and 23:00 | `desk/collect.py`: analyst timelines via the free fxtwitter API, plus whatever Mike forwarded to the Telegram bot (subscriber posts, replies, screenshots). Price alerts run inside every pass (`desk/alerts.py` against `desk/store/levels.json`), then the SEC radar (`desk/filings.py`), then the tape's Taiwan read (`desk/tape.py`, sends nothing) |
| `com.aie.desk-preopen` | Mon-Fri 21:00 | Refreshes the latest prices (never a memo's dated snapshot), rebuilds `docs/desk.js`, sends any once-only notice (freeze, thaw, trigger, exit step, tradable setup). US prices are the last close |
| `com.aie.desk-backup` | 23:30 | Pushes `desk/store/` and `desk/memos/` to the PRIVATE repo `nainaii1/ai-desk-private` |

Install or reload a job:
`cp desk/launchd/<job>.plist ~/Library/LaunchAgents/ && launchctl load ~/Library/LaunchAgents/<job>.plist`.

**AI runs (since 6 Dec 2026: Antigravity through launchd).** Three launchd
jobs run `desk/agent.py <routine>`, which starts Antigravity's command line
(`~/.gemini/bin/agy -p`, unattended, in this folder) with the prompt in
`desk/launchd/prompts/<routine>.txt`. A failed run sends a one-line Telegram
note. The runner is Python, not a shell script: macOS lets the scheduled
Python read `~/Documents`, but not a scheduled shell. Logs:
`~/Library/Logs/desk-agent-<routine>.log`.

| Job | When (MYT) | Routine |
|---|---|---|
| `com.aie.desk-agent-daily-check` | Sun-Fri 10:30 | `daily-check` |
| `com.aie.desk-agent-preopen-brief` | Mon and Wed 20:30 | `preopen-brief` |
| `com.aie.desk-agent-weekly-update` | Sat 13:30 | `weekly-update` |

To run one now by hand: `python3 desk/agent.py preopen-brief`. To switch tool,
change only the command in `desk/agent.py`. The Claude desktop scheduled
tasks (`ai-desk-daily-digest`, `ai-desk-weekly-memo`) were paused on 6 Dec
2026; never run both, or Telegram gets two notes.

## The discovery scan (`desk/scan.py`, since 5 Dec 2026)

Once a week (`python3 desk/scan.py --brief --refresh`) the scan reads the
exchange's monthly revenue table for every Taiwan-listed electronics and power
company (TWSE and TPEx, both tables, `mopsov.twse.com.tw`), cached in
`desk/store/scan/`, and writes `desk/store/scan.json`:

- **Layers:** a fixed basket of Taiwan suppliers per chain layer (codes
  checked against their Chinese names). A layer is heating when its median
  three-month growth beats the three months before by 5% or more (growth
  compared as multiples), cooling when it trails by 5% or more or the newest
  month is not up on the year. Demand, neoclouds and equipment have no basket
  ("No read").
- **Leads:** companies with at least NT$300m a month now and NT$100m a year
  earlier, three-month growth of 30% or more (each month capped at +200% for
  ranking) and a speed-up of 10 points or more. Complete months only (a month
  counts from the 11th of the next); early reporters are listed apart.
- **Crowd read:** cashtags and a short name map counted in the analysts'
  posts, last 14 days against the 8 weeks before: crowded (5+ accounts),
  building (2+ accounts and well above the earlier rate), quiet.

A lead is where to look, not a buy: it becomes an idea only with a valuation
check, a price on the sheet and a blind second opinion. Information only, not
tested yet (Rule 9). Private.

Each desk name's crowd read also goes to `signals.json` (`crowding`, since
6 Dec 2026). Whether "crowded" predicts worse returns against SMH is tested
only once the post store holds 26 weeks (it starts 10 Sep 2026, so about
11 Mar 2027): forward 20-session returns after crowded reads against all
reads, walk-forward, in `desk/setups.py`. It becomes a rule only if it passes
and Mike approves. This and the issue's own fields replaced Round 3's
Phases 4 and 5 (`desk/ROUND3_PLAN.md`).

## The SEC radar (`desk/filings.py`, since 5 Dec 2026)

Every collector run reads the free EDGAR feed
(`data.sec.gov/submissions/CIK##########.json`, never `efts.sec.gov`) for each
US-filing name the desk follows (watchlist, issue ideas and track rows, hunt list) and logs new
filings. It names itself with `SEC_CONTACT` from `desk/.env` (the SEC asks
automated readers for a contact; without it the run skips with a one-line
reminder). Each desk ticker is matched to its SEC filer by ticker, then by the
dashboard aliases, and kept only if the SEC's company name matches the desk's;
`settings.secTicker` in `filings.json` maps a line whose US filer trades under
another ticker. Non-US lines and funds are marked "not covered".

| Class | Forms | What happens |
|---|---|---|
| Share sale | S-1, S-3, S-3ASR, F-1, F-3, F-3ASR, 424B1-424B5, 424B7, FWP, 8-K item 3.02 | Telegram once. A 424B/FWP cover is opened: plain debt is logged only; shares, convertibles and unclear covers alert |
| Insider | Form 4 codes P and S only, Form 144 | Telegram at USD 250k+ sale or 100k+ buy (`settings.sellUSD`, `buyUSD`). Unreadable: "not read", never guessed |
| Major holder | 13D, 13G and amendments | the next daily check |
| Late | NT 10-Q, NT 10-K, NT 20-F | Telegram once |
| Periodic | 8-K item 2.02, 10-Q, 10-K, 20-F, 40-F, 6-K | logged only |

The first sight of a name backfills 12 months silently; documents are opened
up to 80 a run (90-second budget), newest first, so a backfill finishes over a
few runs. Information only, not tested yet (Rule 9): a filing never freezes a
name or moves a line. `python3 desk/filings.py --dry-run` tests without saving
or sending; `--recent HOURS` and `--since DATE` print the log for the daily check
and the weekly update.

## The tape (`desk/tape.py`, since 5 Dec 2026)

Official factory numbers on the day they print, kept in the private
`desk/store/tape.json` (`{approved, panel[], entries[], lastRun, problems, fails}`).
Each entry is `{series, period, date, value, unit, yoy, mom, source, via}` plus,
for price notes, `direction` (up|flat|down) and a signed `low`/`high` range;
`checked` when an exchange feed confirmed it, `revised` keeps any old figure,
`backfill` marks history pulled after the fact. `build.py` refuses a bad entry
(ERROR): ISO date, numbers, a source URL, no duplicate.

| Series | Source | Who logs it |
|---|---|---|
| `kr.chips.10d`, `kr.chips.20d`, `kr.chips.month` | Korea Customs Service / trade ministry, or Yonhap relaying them (11th, 21st, 1st) | the daily check: `tape.py add` |
| `tw.rev.<code>` (the panel, 12 names Mike approved 5 Dec 2026) | the exchange's monthly revenue table on `mopsov.twse.com.tw` (TWSE and TPEx; `-KY` names sit in the foreign table), checked by the TWSE and TPEx open-data feeds | the collector, every run |
| `dram.contract`, `nand.contract` | TrendForce's own press notes only | the daily check: `tape.py add` |

Nothing is estimated: a figure not out yet is not written. A feed-checked
month is final; a table that later differs is noted, not taken. The Taiwan
hosts need Python's strict certificate rule relaxed (their certificates lack a
Subject Key Identifier); verification stays on. Information only, not tested
yet (Rule 9). Private: the tape is not in `desk-public.js` (Mike, 5 Dec 2026).
`python3 desk/tape.py due | show --days N | check | taiwan | backfill`.

## Handover (desk work only)

Dated status, the record, the checklist for the next issue and open
issues live in the private `desk/store/HANDOVER.md`. Every desk routine, and
any conversation with Mike about the desk, reads it first: its "Standing
notes" section holds his preferences and decisions that a past agent kept in
its own memory (moved there on 6 Dec 2026). Ordinary coding sessions do not
need it.

## Desk files

```
desk/analysts.json    the roster
desk/collect.py       10:00 + 23:00 MYT: timelines + Telegram inbox -> desk/store/posts/
desk/prices.py        price snapshot from the Google Sheet -> desk/store/prices/ (memo) and prices_latest.json (collector)
desk/support.py       chart floors from the sheet's price_history tab (gid 175825543) for support-based levels
desk/ta.py            back-tests every moving average and floor on that history -> desk/store/ta.json (build.py runs it)
desk/prep.py          bundles a window of posts -> desk/store/reading.md
desk/build.py         validates issues, memos and events, rebuilds the record, writes docs/desk.js and docs/desk-public.js
desk/ledger.py        the record: replays the issues into ideas and forecasts, prices them against SMH -> desk/store/ledger.json
desk/scan.py          the discovery scan: Taiwan's whole-market monthly sales, layer temperatures, leads, the crowd read -> desk/store/scan.json
desk/public.py        the public slice (whitelist + private-sentence cut) -> docs/desk-public.js
desk/send.py          sends a text file to Mike's Telegram
desk/alerts.py        zone alerts: price vs the issue's levels, Telegram on a zone change
desk/filings.py       SEC radar: share sales, insider trades, 5% holders, late notices -> desk/store/filings.json; Telegram once per filing over a line
desk/tape.py          the tape: Korea chip exports, the Taiwan panel's monthly revenue, DRAM/NAND contract direction -> desk/store/tape.json
desk/backup.py        nightly copy of store + memos to the private backup repo
desk/plan.py          the brain: tide, freeze on a close below a break line, lanes, one decision row per name, notices, hedge chatter, roster health
desk/setups.py        the trade brain: setup lab, order sheet (no sizes), paper record, fund lab
desk/sync_theses.py   reads signals.json; shows changed level numbers for the dashboard's theses.json (dry run unless --write)
desk/snapshot.py      one-file copy of the page -> desk/store/snapshot/desk.html (the phone copy; retired 6 Dec 2026, kept)
desk/agent.py         runs one AI routine with Antigravity (agy -p), for the launchd jobs; Telegram on failure
desk/common.py        shared plumbing: paths (ROOT, SITE = docs/, DESK, STORE), JSON, Telegram
desk/CLOUD_BRIEF.md   prompt for a hand-started cloud run
```

In `desk/memos/` (all private): `issues/<date>.json` (the weekly issue, format
3, and `update` issues between Saturdays; `<date>-telegram.txt` beside them),
`events/<date>-<ticker>.json` (event reads, with any forecasts they settle),
and the old weekly memos `<date>.json` (to 5 Dec 2026).

In `desk/store/` (all private): `watchlist.json` (`{"since", "tickers"}`:
tickers only, no quantities, cost or ownership; each gets a memo row with
action `track`, never scored; it replaced `holdings.json` on 5 Dec 2026),
`book.json` (lanes, ticker aliases for the dashboard, standing level plans; no
money), `signals.json` (the one-way feed, below), `filings.json` (the SEC
radar: settings, the ticker -> CIK map, seen filings; private), `tape.json`
(the tape: the Taiwan panel and every official reading; private),
`ledger.json` (the record since 5 Dec 2026: written only by `ledger.py`),
`integrity.json` (price checks: names marked suspect are not scored; `prices.py
--check` and `--clear`), `scan.json` and `scan/` (the discovery scan and its
cached tables), `recheck/` (the blind second opinions), `daily.txt` (the
daily check's note), `calls.json` and `stances.json` (the legacy scorecard and
analyst record, frozen on 5 Dec 2026; the old copies are in
`archive/pre-freeze-2026-12-05/`), `levels.json` (alert levels), `alerts.json` (every
alert sent), `history.json` (daily closes for the charts), `posts/`,
`prices/`, and the files `build.py` writes: `brain.json`, `decision.txt`,
`frozen.json`, `notices.json`, `setups.json`, `trades.json`, `ta.json`,
`signals.json`. The pre-5 Dec 2026 `book.json`, `holdings.json` and
`money.json` sit in `archive/pre-round3-2026-12-05/` (private); nothing reads
them.

## The signals feed (`desk/store/signals.json`, since 5 Dec 2026)

The one-way, read-only bridge to Mike's portfolio dashboard. `build.py`
rewrites it on every build (only when something other than `built` changed),
and refuses to write it if a money field appears. The dashboard, or its agent,
reads it; the desk never reads anything back. Private: never commit it.

```
schemaVersion  1 (a breaking change bumps it)
built          ISO time of the build (UTC)
pricesAsOf     ISO time of the newest prices (UTC)
memoDate       YYYY-MM-DD of the latest memo
tide           { state: in|turning|out, bench: "SMH", price, asOf, ma50, ma200,
                 above50, counted, text, rule }
tickers        { "<TICKER>": {
                   name, action: accumulate|watch|trim|avoid|track,
                   verdict: buy|hold|avoid|exit|null, horizon: long|short|null
                     (from the issue, since 5 Dec 2026; null on a track row),
                   sleeve: fund|shot|core, onWatchlist: bool,
                   state: frozen|exit2|exit1|trigger|add|buy|wait|above|trim|watch|noprice,
                   stateText, price, priceFrom, currency, distBuyPct (% above the buy line),
                   frozen: null | { since, close, line, source },
                   levels: { buyBelow, addBelow, stopAbove, trimAbove, breakBelow,
                             buyAbove, exit1, exit2, buyBack } (only those set),
                   levelsFrom: "issue YYYY-MM-DD" | "memo YYYY-MM-DD" | "event YYYY-MM-DD" | "your plan",
                   conviction: low|medium|high, thesis, invalidation,
                   test: null | { metric, threshold, sourceName, source, by },
                   nextEvent: null | { date, text },
                   filings: null | { covered: false, why, label }
                          | { covered: true, secName, secUrl, since, shareSales12m,
                              lastShareSale: null | { date, form, kind, url },
                              lastInsiderBuy / lastInsiderSell: null | { date, who, role,
                                sharesTraded, valueUSD, plan10b5, url },
                              late12m, insiderPending, note }   (SEC radar, since 5 Dec 2026)
                   health: null   (not built: the issue's nextCheck, exitIf and scored
                     forecasts cover case health; Round 3 Phase 4, 6 Dec 2026)
                   crowding: null | { read: quiet|building|crowded, accounts14, mentions14,
                     before14 (mentions per 14 days in the 8 weeks before), new, symbol
                     (the symbol counted: its own, or the US one the SEC radar matched),
                     namesCounted (false: cashtags only), roster, asOf, tested: false }
                     (the scan's crowd read, since 6 Dec 2026; null when the scan cannot
                     count the name)
               } }
tape           [{ series, label, group: korea|taiwan|memory, layer, period, date,
                  value, unit, yoy, mom, direction, low, high, source, checked }]
                 the newest reading of each series (since 5 Dec 2026; information only)
bottleneckMap  null  (not built: the issue's chain covers it; Round 3 Phase 4, 6 Dec 2026)
fund           null | { from: issue date, direction, cash: %, weights: { "<TICKER>": % } }
                 the model fund's target weights (since 6 Dec 2026; % only, never an amount)
notices        [{ date, ticker, kind, text }]   once-only notices, newest first
```

No balance, pot, position size, share count, cost or P&L is ever in it. A
reader should treat every field as research support, not advice.

## Data shapes

The guide (`docs/data.js`):

```
meta:          { title, updated (ISO), disclaimer }
layers[]:      { id, name, stage: demand|compute|supply, summary, constraint, watch }
companies[]:   { ticker, name, layer, hq, listed, what, role, bull, bear, watch,
                 facts[]: { text, asOf (ISO or "Q2 2026"), source } }
narratives[]:  { id, title, status: building|consensus|contested|fading,
                 summary, case, counter, signposts[], companies[] }
developments[]:{ date (ISO), title, summary, companies[], narratives[],
                 sourceType: filing|company|press|analyst, source }
```

Private companies use an uppercase slug as `ticker` (`OPENAI`) with
`listed: false`; the page shows the name instead of the slug.

The issue shape (format 3) is documented in
`.agents/skills/weekly-update/SKILL.md` and enforced by `desk/build.py`; the
5 Dec 2026 issue is a full example. Each idea carries a verdict
(buy|hold|avoid|exit), a horizon (long|short, short with an `until` date),
confidence, what the price assumes, where the desk differs, why now, what ends
it, a next check with a sourced threshold, a buy-up-to price with its logic,
2-3 forecasts with base rates, the crowd read, the case against, a plain
two-sentence summary, its sources and the second opinion. Watchlist names sit
in `track` rows in the old memo shape. `build.py` turns the newest issue into
memo-shaped rows for the alerts, the brain and `signals.json` (buy and hold
become accumulate, avoid stays avoid, exit becomes trim; short is a shot, long
is core). An idea without an exit price has no break line, so it never
freezes. The old memo shape (rows with a `sleeve` and `levels.breakBelow`)
stays valid for the old memos and the track rows. Issue kinds: `weekly`,
`monthly`, `brief` (Mon/Wed pre-open) and `update` (the daily check, one
change). Each weekly, monthly and brief issue carries `fund`: `{direction,
cash, cashWhy, weights: [{ticker, weight, why}], moves: [{ticker, from, to,
why}]}`.

**Capped watchlist names (2 Dec 2026).** Mike set his undecided watchlist names to capped.
A capped row carries `exit1`, `exit2` and `buyBack`: a third of a typical
day's range under chart floors, always below the buy line. Between memos an
event file in `desk/memos/events/` may carry them (its `levels` overlay the
issue's); the next issue copies them into the row. The same lines live in the
portfolio dashboard's `theses.json` (another project): write it only through
its API (`PATCH /api/theses/<ticker>` with the live version), or with
`desk/sync_theses.py --write` (it backs the file up first) on Mike's yes;
never put an amount in it.

## Voice

Short sentences. Plain words. Write the bull and bear cases so both can be
believed. In the guide, "watch" names a trigger, never a price level. In the
issue, every idea has a verdict and a buy-up-to price with its valuation logic
and what would change the view; it is research support, not advice. "No
change" is a good answer. Say "watchlist" or "tracked
names", never "your holdings", and never a position size.

## Agents (since 6 Dec 2026)

Mike moved from Claude to **Antigravity (Gemini)**, with Codex as the
alternative. Both read this file and `.agents/skills/` on their own.

1. **Instructions:** this file. Mike's cross-project rules are in
   `~/.gemini/GEMINI.md` (Antigravity) and `~/.codex/AGENTS.md` (Codex), copies
   of `~/.claude/CLAUDE.md`; update all three together.
2. **Routines:** `.agents/skills/` (real folders); `.claude/skills/` links to
   them.
3. **Scheduled runs:** launchd plus `desk/agent.py` (above). To move to Codex,
   change the command in `desk/agent.py` to `codex exec` with the same prompt
   files, run one daily check by hand, and compare.
4. **Background jobs:** plain Python, no AI; nothing to do.
5. **Tool-specific steps inside the routines:**
   - The blind second opinion (weekly-update step 4) is a separate
     `agy -p` process per name, given only the brief.
   - "Open the screenshot" means view the image with whatever the tool has.
   - The page check uses a local server:
     `python3 -m http.server 8791 --bind 127.0.0.1 --directory docs`, then
     `http://localhost:8791/#week`.
6. **Memory:** past decisions the desk needs are in `desk/store/HANDOVER.md`
   and this file; no tool's private memory is needed.
7. **Retired with Claude (6 Dec 2026):** the phone copy (a private Claude
   artifact; `desk/snapshot.py` stays but no routine runs it) and the Claude
   desktop scheduled tasks (paused).
