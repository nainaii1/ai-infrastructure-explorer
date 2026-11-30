# CLAUDE.md — AI Infrastructure Explorer + fund desk

Rebuilt from scratch on 18 Sep 2026 as a static guide. On 24 Sep 2026 the
operator asked for the automation back in a narrower form: a **fund desk** that
follows ten X analysts (three of them sceptic seats), collects their posts automatically, and turns them
into a weekly memo. The old v1 system (scoring, tiers, expert seats, claims
ledger, vault, price plumbing) stays archived at git tag `v1-archive` and is not
to be revived; the desk replaces it with something much smaller. Read
`README.md` first.

## The objective (set 11 Nov 2026)

The operator wants the desk to **find and time a few AI-infrastructure names
that can multiply, without a bad run eating the money he lives on.** He is the
PM; the desk briefs, sizes and times; he places the trades. It works in three
lanes: a long-term ETF **fund**, **shots** (inflection names, where his
holdings sit) and the scored **core list**. Judge every change by whether it
helps him decide what to buy, how much, and when to stop.

## What this is

Two parts, one page:

- **The guide** (`index.html`, `style.css`, `app.js`, `data.js`, `check.py`): a
  static, offline-first field guide to the AI hardware supply chain. `data.js`
  is the curated product.
- **The desk** (`desk/`): collects the analysts' posts twice a day (10:00 and 23:00 MYT), and a weekly
  memo turns them into four things the operator asked for: the supply-chain
  picture now and next, an accumulate list, the analyst bull/bear board, and a
  market wrap. It renders from `desk.js` in four tabs (since 25 Nov 2026):
  **This week** (the issue: verdict, calls, record, squeeze, dates; no holdings
  or amounts), **Record**, **My book** (private money and lanes) and
  **Workings** (the full memo, folded). The guide sits under **Guide**, with a
  What's new block on top. Since 29 Nov 2026 the page is a night-first app: a sidebar on the desk (pages with
  keys 1-5, the issue's index, the chain's 11 layers), a tab bar and large titles on
  the phone, search (⌘K or /), company sheets that slide up, and on This week the
  analysts as stories (tap through), a hero card, front tiles and a Brief / Full
  switch. The public site (no `desk.js`) shows a public This
  week and Record from `desk-public.js`, then the Guide.

## Hard rules

1. **Guide files stay five.** `index.html`, `style.css`, `app.js`, `data.js`,
   `check.py`. No frameworks, no build step, no CDN, no fetch of local files.
   `file://` must work. The page also loads `desk.js` (private) and
   `desk-public.js` (the public slice) if present.
2. **`data.js` is hand-maintained and valid JSON** after the `window.DATA =`
   prefix. Edit it directly; never generate it. (`desk.js` and `desk-public.js`
   are the generated files, written by `desk/build.py`.)
3. **No number without a source.** A fact, development, valuation or
   memo figure carries a URL. Prices come only from the Google Sheet snapshot.
   Say "not available" instead of estimating.
4. **No live data in the guide.** Prices, multiples and scorecards live only in
   the desk (dated memos). Never put a price into `data.js`.
5. **Automation lives only in `desk/`, and stays small:** plain Python, standard
   library, no long-running process. No scoring of posting frequency, no expert
   seats, no claims ledger, no extra pages.
6. **The repo is public (GitHub Pages).** Everything the desk collects or writes
   is gitignored: `desk/store/`, `desk/memos/`, `desk.js`, `desk/.env`. Since
   11 Nov 2026 the store also holds money (`book.json`, `money.json`,
   `brain.json`, `decision.txt`): no amount, holding or level from them goes
   into a tracked file, a commit message or anything public. The operator's
   `portfolio.json` (another project) is read-only, always. Never
   commit or quote subscriber (paid) posts; `data.js` cites free sources only.
   **One exception, since 27 Nov 2026:** `desk-public.js` is tracked and
   published. `desk/public.py` builds it from a whitelist (no holdings, plans,
   amounts, zones, break lines or entry prices; calls as % returns only) and
   cuts any sentence that looks private. Widen that whitelist only when the
   operator says so.
7. **Curated, not exhaustive.** A company joins the guide only by sitting on a
   constraint. The accumulate list may name others; the guide does not have to.
8. **Run `python3 check.py` (0 errors) and `python3 desk/build.py` (no ERRORS)**
   before committing.
9. **Evidence before levels.** A level, setup or timing rule is shown as
   tradable only when the lab says so (`desk/setups.py`: realistic entries, no
   look-ahead, judged against buying on any day). On 11 Nov 2026 no quick-trade
   setup passed and plain monthly buying beat both timing rules for the fund.
   Say that plainly; never dress a line up as an edge.
10. **Sizing is the operator's arithmetic.** Reserve, pots and risk per trade
   are his numbers in `desk/store/book.json`. Change them only when he says so.
   Research support, not advice.

## Routines (skills in `.claude/skills/`)

| Skill | When | What |
|---|---|---|
| `weekly-memo` | Saturday 13:30 MYT, after the weekly usage reset at 13:00 (scheduled, always runs unless a memo was written Fri/Sat), or "run the desk" | Collect, price snapshot, read everything, check claims, write the memo (sleeves, break lines, upside and milestones on shots, voices, hunt list), update scorecard, 2-4 sourced guide developments, refresh `desk-public.js`, commit and push those two files, Telegram summary led by the decision sheet. Mid-week by hand: warn if a list result or hyperscaler capex print is under 48h away |
| `daily-digest` | 10:20 and 23:20 MYT daily, Saturday morning skipped (scheduled) | 60-second Telegram digest of the last ~12h: action box, by name, bulls vs sceptics, next 7 days; morning run triggers event updates |
| `event-update` | Day after a calendar event for a listed name or a hyperscaler (triggered by the daily digest or a one-off scheduled task) | Short sourced read: confirms / mixed / breaks the call, judged against the memo's named `test`; hyperscalers get a "capex read"; may reset alert levels |
| `log-development` | Operator shares a filing, release or post | One dated, sourced entry in `data.js` |

**Also automatic:** price alerts run inside every collector pass (`desk/alerts.py`
against `desk/store/levels.json`); a nightly backup at 23:30 MYT pushes
`desk/store/` and `desk/memos/` to the PRIVATE repo `nainaii1/ai-desk-private`
(launchd `com.aie.desk-backup`, log `~/Library/Logs/desk-backup.log`).
Before the US open, Mon–Fri 21:00 MYT, a pre-open job refreshes the latest
prices (never a memo's dated snapshot), rebuilds `desk.js` with the brain, and
sends any once-only notice (freeze, thaw, trigger, exit step, tradable setup) (launchd `com.aie.desk-preopen`, plist in
`desk/`, log `~/Library/Logs/desk-preopen.log`). Pre-open, US prices are the
last close.

The collector runs on its own at 10:00 and 23:00 MYT (launchd `com.aie.desk-collect`, log at
`~/Library/Logs/desk-collect.log`). It reads timelines through the free
fxtwitter API and picks up whatever the operator forwarded to the Telegram bot
(subscriber posts, replies, screenshots). It exits after each run, so there is
no bot process to crash.

## Handover (read only for desk work)

Dated status, zones, scorecard, the checklist for the next memo and open issues
live in the private file `desk/store/HANDOVER.md` (gitignored). The desk skills
read it first. Ordinary coding sessions do not need it.

The operator does not use a terminal. Run the commands for him and describe the
change in plain language.

## Desk files

```
desk/analysts.json    the roster (edit to add/drop an analyst)
desk/collect.py       10:00 + 23:00 MYT: timelines + Telegram inbox -> desk/store/posts/
desk/prices.py        price snapshot from the Google Sheet -> desk/store/prices/ (memo) and prices_latest.json (collector)
desk/support.py       chart floors from the sheet's price_history tab (gid 175825543) for support-based levels
desk/ta.py            back-tests every moving average and floor on that history: how often each held, what followed -> desk/store/ta.json (build.py runs it)
desk/prep.py          bundle a window of posts -> desk/store/reading.md
desk/build.py         validate memos, keep the scorecard, write desk.js and desk-public.js
desk/public.py        the public slice (whitelist + private-sentence cut) -> desk-public.js, tracked and published
desk/send.py          send a text file to the operator's Telegram
desk/alerts.py        zone alerts: price vs the memo's levels, Telegram on a zone change
desk/backup.py        nightly copy of store + memos to the private backup repo
desk/money.py         reads the operator's portfolio file READ-ONLY -> desk/store/money.json (liquid money, positions)
desk/plan.py          the brain: tide, freeze on a close below a break line, capital and pots, one decision row per name, notices, hedge chatter, roster health
desk/setups.py        the trade brain: setup lab (resting-order and next-open entries, vs "any day"), order sheet, paper record, fund lab
desk/sync_theses.py   copies changed level numbers to the dashboard's theses.json (dry run unless --write)
desk/store/book.json  the operator's sizing rules (reserve, pots, risk per trade, sleeves, his own standing plans): private
desk/store/brain.json, decision.txt, frozen.json, notices.json, setups.json, trades.json   written by build.py: private
desk/common.py        shared plumbing
desk/.env             TELEGRAM_BOT_TOKEN (never committed)
desk/memos/           one JSON memo per week + its Telegram text (private)
desk/memos/events/    event updates between memos (<date>-<ticker>.json)
desk/store/calls.json the scorecard: opened/closed only by build.py, never by hand
desk/store/stances.json analyst track record: one row per stance run, never by hand
desk/store/levels.json  alert levels (latest memo + later events), built by build.py
desk/store/holdings.json the operator's holdings (tickers only, private): action "holding", levels + alerts, never scored
desk/store/alerts.json  every alert sent
desk/store/history.json daily closes from the sheet's price_history tab (build.py), for the page's charts
desk/store/cloud-reports/ local copies of the cloud reports (originals on ai-desk-private, branch claude/desk-reports)
desk/snapshot.py      one-file copy of the page -> desk/store/snapshot/desk.html, published weekly as a PRIVATE artifact for the phone
CLOUD_BRIEF.md        the prompt for a hand-started cloud daily brief (public: no holdings, no data)
```

## Data shape (guide)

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

The memo shape is documented in `.claude/skills/weekly-memo/SKILL.md` and
enforced by `desk/build.py`. From the 14 Nov 2026 memo on it also needs a
`sleeve` and `levels.breakBelow` per row, an `upside` case and `milestones` on
shots, and a `voices` section; `hunt` is optional.

Private companies use an uppercase slug as `ticker` (`OPENAI`) with
`listed: false`; the page renders the name instead of the slug.

## Voice

Short sentences. Plain words. The bull and bear cases are both written to be
believed. In the guide, "watch" names a trigger, never a price level. In the
memo, the accumulate zone is a price range with its valuation logic and sizing;
it is research support, not advice.
