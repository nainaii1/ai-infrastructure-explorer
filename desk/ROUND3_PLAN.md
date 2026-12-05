# Round 3 Plan: The Evidence Desk (Clean Edition)

> **Date:** 4 Dec 2026 (supersedes the 17 Nov 2026 draft in `desk/store/ROUND3_PLAN.md`).
> **How to use this file:** Build one phase per session, in order. Read `AGENTS.md` and `desk/store/HANDOVER.md` first. Run commands for the operator, explain changes in plain English (briefly translate any finance or technical jargon), and check every phase works before closing.

## Why Round 3

1. **Full separation from personal finances.** `ai-supply-desk` is a pure AI hardware supply-chain research and signal engine. Personal balances, cash, share counts, cost basis, and portfolio P&L belong strictly in the separate portfolio dashboard project. Data flows **one way only**: `ai-supply-desk` exports a clean signal feed (`desk/store/signals.json`) that the portfolio dashboard (or its agent) can read. `ai-supply-desk` never reads `portfolio.json`.
2. **Shift from late social opinion to early primary evidence.** The desk's own records show that X analysts are often late or crowded, and no back-tested quick-trade setup beat buying on any day. Round 3 adds four primary-evidence layers: same-day SEC dilution/insider alerts, official monthly/10-day Asia factory data ("The Tape"), simple thesis health checks with a quarterly bottleneck shift map, and a crowding warning light on the X roster.

## Operator Decisions (4 Dec 2026)

- **Full separation:** Unplug `portfolio.json` from `ai-supply-desk`. Replace personal holdings tracking with a plain ticker watchlist (`desk/store/watchlist.json`, private/gitignored). Export a clean one-way read-only feed at `desk/store/signals.json` for the separate portfolio dashboard.
- **No personal post-mortem:** Phase 0 from the 17 Nov draft is dropped.
- **Large-cap scorecard:** Stop opening *new* SMH benchmark calls on large-cap names the operator does not trade. Keep existing `calls.json` history untouched.
- **Shorts:** Keep `avoid` rows as plain sourced bear cases only. No shorting or perp-DEX plumbing.
- **Scope:** Keep the watchlist focused on the AI hardware supply chain; non-hardware positions stay only in the separate portfolio dashboard.
- **Never mention any personal net-worth goal** anywhere in this project.
- **No equity options, no Korean DART key, no fragile web scrapers, no order placement.**

## Ground Rules (Every Phase)

1. **Stack:** Plain Python (standard library only), no long-running daemon. `docs/` stays five hand-written files (`index.html`, `style.css`, `app.js`, `data.js`, `check.py`) plus generated `desk.js` / `desk-public.js`. Offline `file://` opening and Design D styling must keep working.
2. **One-way boundary:** `ai-supply-desk` must never read or modify `portfolio.json`. The only bridge to the separate portfolio dashboard is the read-only `desk/store/signals.json` export (plus the opt-in `desk/sync_theses.py` dry-run/sync helper for price levels).
3. **Public repo hygiene:** This repo is public (GitHub Pages). Nothing from `desk/store/`, `desk/memos/`, `docs/desk.js`, or `desk/.env` (watchlist tickers, money, levels, CIK maps, emails, tokens) may ever enter a tracked file or commit message. Scan the staged diff before every commit.
4. **Records are immutable:** Never rewrite past memos, `calls.json`, or `stances.json`. Gate new memo schema requirements behind a `RULES3_FROM` date constant in `desk/build.py`.
5. **Evidence before rules (Rule 9):** Every new signal (filings, tape, crowding) is shown as **information** and explicitly labelled `"not tested yet"` where relevant. Never auto-block or auto-change price zones on an untested signal.
6. **Testing & checks:** Test new logic on a scratch copy first; use `--dry-run` for anything that sends Telegram. Before committing: `python3 docs/check.py` (0 errors), `python3 desk/build.py` (no ERRORS, idempotent), and verify the rendered page at desktop and phone widths via `python3 -m http.server 8791 --bind 127.0.0.1 --directory docs`.

---

## Phase 1. Full Portfolio Separation, `signals.json` Export, and Housekeeping

**Goal:** Make `ai-supply-desk` a clean, self-contained research & signal desk with a stable one-way JSON feed for the separate portfolio dashboard, and clear the small open maintenance gaps.

### Work

1. **Decouple personal finances:**
   - Remove the `portfolio.json` read path from `desk/build.py` and `desk/plan.py` (retire `desk/money.py`; keep no code that opens `portfolio.json` or computes RM cash, reserves, pots, share counts, cost basis, or net worth).
   - Migrate private `desk/store/holdings.json` to `desk/store/watchlist.json` (`{"since": "...", "tickers": [...]}` — plain ticker list only, no quantities, no cost basis, no ownership label). Keep backward-compatible fallback read of `holdings.json` during transition if needed, or migrate cleanly and note it in `HANDOVER.md`.
   - Update `desk/plan.py`: keep market **tide**, **break-line freezes**, **close-basis triggers**, **zone states**, **once-only Telegram notices**, **decision sheet** (`decision.txt`, without RM amounts or pots), **hedge chatter**, and **roster health**. Remove `capital()`, RM `room` sizing, and `pos` (units/avgCost/P&L).
   - Update `desk/build.py` and `weekly-memo` / `daily-digest` / `event-update` skills so memos and digests never reference personal pots, RM sizing, or "your holdings" (use "watchlist" / "tracked names"). Stop opening new SMH scorecard calls on large-cap core rows unless explicitly requested; preserve existing `calls.json` records intact.
2. **One-way dashboard feed (`desk/store/signals.json`):**
   - Have `desk/build.py` write `desk/store/signals.json` (private, gitignored) on every build, with a clean, versioned schema:
     ```json
     {
       "schemaVersion": 1,
       "built": "ISO timestamp",
       "pricesAsOf": "ISO timestamp",
       "memoDate": "YYYY-MM-DD",
       "tide": { "state": "in|turning|out", "bench": "SMH", "price": 0, "ma50": 0, "ma200": 0, "above50": 0, "counted": 0, "text": "..." },
       "tickers": {
         "TICKER": {
           "name": "...",
           "action": "accumulate|watch|trim|avoid|track",
           "sleeve": "fund|shot|core",
           "state": "frozen|exit2|exit1|trigger|add|buy|wait|above|trim|watch|noprice",
           "price": 0,
           "currency": "USD",
           "distBuyPct": 0,
           "frozen": null,
           "levels": {},
           "conviction": "low|medium|high",
           "thesis": "...",
           "invalidation": "...",
           "test": null,
           "nextEvent": null,
           "health": null,
           "filings": null,
           "crowding": null
         }
       },
       "tape": [],
       "bottleneckMap": null,
       "notices": []
     }
     ```
   - Update `desk/sync_theses.py` to read from `desk/store/signals.json` (still dry-run by default; supports `--write` only on explicit operator confirmation; never touches `portfolio.json`).
   - Document the `signals.json` contract briefly in `AGENTS.md` so the portfolio dashboard agent knows the exact file path and fields to read.
3. **UI update (`docs/index.html`, `docs/app.js`, `docs/style.css`):**
   - Replace the "My book" tab (RM pots, cash, positions) with a clean **Signals** (or **Watchlist**) view in Design D: market tide banner, active alerts/freezes/triggers, tracked-name cards with price charts + zone lines + next event, and the quick-trade setup lab. Zero RM amounts, zero holdings/pots, zero "Hide holdings" toggle needed once personal money is gone (keep public `desk-public.js` privacy gate strict as before).
4. **Housekeeping:**
   - Fix the analyst roster count in `AGENTS.md` and `README.md` (currently 11 analysts in `desk/analysts.json`, with 2 sceptic seats and 2 macro seats).
   - Slim `desk/snapshot.py` so the single-file private phone copy (`desk/store/snapshot/desk.html`) builds small enough to share/republish reliably (target under ~500 KB: drop redundant/legacy CSS, skip base64 fonts in the snapshot or use system fallbacks, and include only the latest issue + active signals rather than full multi-month history).

### Check
- `python3 docs/check.py` → 0 errors.
- `python3 desk/build.py` → no ERRORS; running it twice produces identical output.
- `desk/store/signals.json` exists, parses cleanly, and contains zero RM amounts, cash figures, share counts, or cost basis.
- `python3 desk/snapshot.py` produces a working single-file HTML under ~500 KB.
- Open `http://localhost:8791/#week` and all tabs at desktop and phone width: clean Design D layout, zero console errors.
- Privacy scan on `git diff --cached` passes before committing.

---

## Phase 2. Dilution & Insider Radar (`desk/filings.py`, new)

**Goal:** Alert the operator the same day any tracked US company files paperwork to issue/sell new shares (dilution) or when executives make meaningful open-market buys or sells.

### Work

1. **Source & auth header:**
   - Use the free SEC EDGAR per-company feed: `https://data.sec.gov/submissions/CIK##########.json` (10-digit zero-padded CIK). Never use `efts.sec.gov` (returns 403).
   - Read `SEC_CONTACT` from `desk/.env` for the SEC-required `User-Agent` header (any normal email address works; no SEC account or signup is required). If `SEC_CONTACT` is missing, skip cleanly and print a one-line plain-English reminder of what to paste into `desk/.env`.
2. **Coverage:**
   - Cover every US-filing ticker across the watchlist, active memo rows, and hunt list (including ADRs that file 6-Ks/F-3s).
   - Store the ticker → CIK map and seen accession numbers in private `desk/store/filings.json`. Verify each CIK against the company name returned by SEC.
   - Explicitly mark non-US tickers without SEC filings as `"covered": false` so the UI displays `"Filings: not covered (non-US)"` instead of looking blank.
3. **Filing classes & alerts:**
   | Class | SEC Forms | Action |
   |---|---|---|
   | Share sale / dilution | `S-1`, `S-3`, `S-3ASR`, `F-1`, `F-3`, `424B1`–`424B5`, `FWP`, `8-K` (Item 3.02) | Telegram alert once per new filing, same run |
   | Open-market insider trade | `Form 4` (parse XML for transaction codes `P` = open-market buy or `S` = open-market sale only; ignore grants/exercises/tax `A`, `M`, `F`, `G`), `Form 144` | Telegram alert when USD value meets threshold (default: USD 250k+ sale, USD 100k+ open-market buy; configurable in private store). If XML fails to parse, log `"insider filing, not read"` — never guess |
   | Major holder | `SC 13D`, `SC 13G` (+ amendments) | Log and include in next daily digest |
   | Late filing | `NT 10-Q`, `NT 10-K` | Telegram alert once |
   | Earnings / periodic | `8-K` (Item 2.02), `10-Q`, `10-K`, `6-K` | Log only (`event-update` already covers results) |
4. **Integration:**
   - Call `filings.run(...)` inside `desk/collect.py` under `stage_limit`, after price alerts. First run backfills the last 12 months silently (no Telegram flood) and sleeps politely between SEC requests.
   - Surface per-ticker filing summaries (latest share-sale date, 12-month share-sale count, latest open-market insider buy/sell, `covered`, SEC URL) in `desk/store/signals.json`, `desk/prep.py` (top of `reading.md`), `docs/app.js`, and `decision.txt`.
   - Information only (Rule 9): does not auto-freeze or alter zones. Update `weekly-memo` and `daily-digest` skills to read the filings block.

### Check
- Test on a scratch copy with `--dry-run`: backfill catches known past share-sale filings on tracked US issuers; a second run produces zero duplicate alerts; injecting one fake new accession triggers exactly one formatted Telegram draft; non-US tickers display `"not covered"`.
- Privacy scan: no private ticker list, CIK map, or email in any tracked file.

---

## Phase 3. Real Factory Numbers — "The Tape" (`desk/store/tape.json`)

**Goal:** Capture official supply-chain shipment and pricing numbers on the day they are published, before X analysts relay them.

### Work

1. **No fragile web scrapers.** Build this as scheduled "data days" inside the existing `daily-digest` skill:
   | Day (MYT) | Series | Primary Source |
   |---|---|---|
   | 1st, 11th, 21st | South Korea chip exports (10-day and full-month) | Korea Customs Service release or Yonhap |
   | By the 10th | Monthly revenue for a fixed panel of ~10–12 Taiwanese supply-chain firms (foundry, packaging, substrates, servers, optics, power) | Company IR releases or Taiwan exchange page |
   | When published | DRAM & NAND contract price direction | TrendForce public press notes |
2. **Panel approval:** At the start of Phase 3, propose the ~10–12 Taiwanese names with a one-line plain-English reason for each so the operator can approve the list once.
3. **Storage & validation:**
   - Append sourced entries to private `desk/store/tape.json`: `{"series", "date", "value", "unit", "yoy", "source"}`. If a figure is not out yet, write nothing and note `"not out yet"` — never estimate.
   - Validate `tape.json` in `desk/build.py` (ISO date, numeric value, valid URL) and pass it to `desk/store/signals.json` and `docs/desk.js`.
   - Render clean compact sparklines / latest readings in `docs/app.js`.

### Check
- Validated sample entries render cleanly in the UI and appear in `signals.json`; missing/unreleased days cause zero errors.

---

## Phase 4. Simple Case Health & Lightweight Bottleneck Shift Map

> **Status, 6 Dec 2026: not built as written; covered by the 5 Dec lean desk.** Mike agreed. Case health lives in each idea of the weekly issue: `assumes` (what the price implies), `nextCheck` (a sourced good/bad threshold), `exitIf` / `exitBelow` (the walk-away), and 2-3 forecasts scored with a Brier score, which is stricter than a self-graded "holding" label. Hunt rows became the issue's `opportunities`, fed by `desk/scan.py`. The bottleneck map became the issue's `chain`: the scan rates 8 of 11 layers monthly from official Taiwan sales; the three blind layers (demand, neoclouds, equipment) are rated in monthly mode after each results season from primary sources (weekly-update step 5). No `assumptions`/`redLines` schema, no `bottleneck-map` skill, no `RULES3_FROM` gate, no new page strip. `signals.json` keeps `health: null` and `bottleneckMap: null`.

**Goal:** Keep every tracked thesis honest with a few verifiable checkpoints, and run a quarterly primary-source scan to spot where hardware shortages are moving next.

### Work

1. **Simple Case Health (weekly memo, date-gated via `RULES3_FROM` in `desk/build.py`):**
   - Each active tracked row (`accumulate`, `track`, or `shot` sleeve) carries:
     - `assumptions`: 3 to 5 short plain-English facts that must stay true (`{"text", "verify", "status": "holding|weakening|broken", "asOf", "source"}`). Any `weakening` or `broken` item requires a source URL. A new share-sale filing from Phase 2 must be addressed here.
     - `redLines`: 1 to 2 plain-English walk-away conditions (`{"condition", "action"}`).
   - `desk/plan.py` computes a plain summary per ticker (e.g., `4/4 holding`, or `1 broken` + the broken text) and exports it to `signals.json`, `decision.txt`, and `docs/app.js`.
   - Keep `hunt` rows lightweight (no bloated 15-field rubric): ticker, name, exchange/currency, bottleneck layer, plain-English `why` + `trigger`, sourced `upside` math, valuation sanity check (`ok | rich | red`, with reason + source), and a 1–2 sentence `inversion` (why informed investors might pass). Global scope (any market).
2. **Quarterly Bottleneck Shift Map (new skill `bottleneck-map`):**
   - Runs once a quarter after hyperscaler and Nvidia earnings (by hand or one-off trigger; no new recurring daemon).
   - For each of the Guide's 11 layers, checks primary releases/calls for 2–4 representative companies and records:
     - Tightness light: `tightening | steady | easing` (plus arrow vs. prior quarter).
     - One short sourced quote (≤15 words + URL) on supply/lead times/allocation, plus hard numbers where disclosed (utilisation, lead times, purchase commitments).
     - `"not available"` if no free primary source exists (never silently fill with an unlabelled relay).
   - Identifies the 2 fastest-tightening layers and proposes 2–5 smaller listed suppliers (any market) as candidates for the weekly memo's `hunt` list, plus any Guide `constraint` text that looks stale (operator approves before any `docs/data.js` edit).
   - Stored in `desk/memos/maps/<date>.json`, validated in `desk/build.py`, exported to `desk/store/signals.json`, and displayed as an 11-layer strip on the desk + optional lens on the Guide's Chain view (hidden on the public site when `desk.js` is absent).

### Check
- Old memos still validate cleanly; a test memo dated on/after `RULES3_FROM` fails validation if `assumptions`/`redLines` are missing or a `broken` assumption lacks a URL.
- Sample quarterly map renders cleanly with directional arrows and hides cleanly when `desk.js` is absent.

---

## Phase 5. Crowding Warning Light (`desk/plan.py`)

> **Status, 6 Dec 2026: built, in a different place.** The crowd read is `crowd()` in `desk/scan.py` (distinct roster accounts in 14 days against the 8 weeks before; quiet / building / crowded; marked not tested), copied into every idea and opportunity of the weekly issue. On 6 Dec 2026 `desk/build.py` began passing it to `signals.json` (`crowding`; renamed listings looked up under the SEC radar's name-checked symbol; `namesCounted: false` where only cashtags count). Not built: the bull-minus-bear board balance (the stance board was frozen on 5 Dec 2026). **Still to do, about 11 Mar 2027:** the walk-forward test in item 4 below, once 26 weeks of posts exist (the store starts 10 Sep 2026).

**Goal:** Use the 11-analyst X roster for what it is best at — measuring when a trade is getting crowded.

### Work

1. In `desk/plan.py` (beside `chatter()`): for each tracked ticker per week, count distinct roster authors mentioning it in `desk/store/posts/` (cashtag or company alias; reposts count once per author) against its own 8-week average, alongside the weekly board's bull-minus-bear balance.
2. Assign a simple state: `quiet | normal | crowded` (e.g., `"Crowd: crowded (7 of 11 this week)"`), explicitly flagged `"tested": false` / `"not tested yet"` on the page (Rule 9).
3. Export in `desk/store/signals.json` and render on the desk cards in `docs/app.js`.
4. Once 26 weeks of post history accumulate, add a walk-forward check in `desk/setups.py` comparing forward 20-session returns vs. SMH after crowded weeks against all weeks. Only promote to a rule if it passes and the operator approves.

### Check
- Hand-verify mention counts for one ticker against `desk/store/posts/` (confirming repost deduplication).

---

## Phase Order

| Phase | Focus | Notes |
|---|---|---|
| **1** | Full portfolio separation + `signals.json` feed + housekeeping (`snapshot.py`, roster count) | Foundation; enables clean one-way handoff to portfolio dashboard |
| **2** | SEC Dilution & Insider Radar (`desk/filings.py`) | Needs `SEC_CONTACT` email pasted in `desk/.env` (any email; no SEC account needed) |
| **3** | Real Factory Numbers ("The Tape") | Propose Taiwan ~10–12 company panel for operator approval first |
| **4** | Simple Case Health + Quarterly Bottleneck Shift Map | Covered by the 5 Dec issue format (status note above, 6 Dec 2026) |
| **5** | Crowding Warning Light | Built in `scan.py`, fed to `signals.json` 6 Dec 2026; the test waits for about 11 Mar 2027 |

*(Avoid starting a heavy build session on Friday; weekly memo runs Saturday 13:30 MYT.)*
