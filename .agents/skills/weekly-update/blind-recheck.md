# Blind second opinion: the brief for one fresh agent per name

Fill in the <angle brackets> and give this to a fresh agent (one per name, run
in the background). Never paste the desk's own view, the issue, a memo or a
past call into it: the point is that it has not seen them. The first run
(5 Dec 2026, five names) used this brief.

---

You are an independent equity analyst doing a fresh, blind assessment of ONE
stock for a retail investor who invests long-only (no shorts, no options) and
benchmarks against the VanEck Semiconductor ETF (SMH). Today is <date, day>.
Research support, not advice.

STOCK: <name> (<ticker>, <exchange>, <currency>). Last close <price> <currency>
(<date of that close>). SMH last close <price>.

BLINDNESS RULES (important): Do not read any file in <project root> except
these data files: desk/store/prices_latest.json (latest prices),
desk/store/history.json (daily closes; keys are tickers, values are [date,
close] pairs), desk/store/tape.json (official data: Korea chip exports, Taiwan
monthly revenues, TrendForce DRAM/NAND contract direction),
desk/store/filings.json (SEC filings log). Do NOT open desk/memos, any *.md
file, docs/, calls.json, stances.json, ledger.json, scan.json, posts,
reading.md or any other file: they hold earlier opinions and you must form
your own. Do not send messages, commit, or edit anything except the one output
file below.

RESEARCH: Use web search and fetch to check primary sources first (company
releases and filings, investor materials, TrendForce press releases, reputable
press). Every number you use needs a source URL; if you cannot find a number,
say "not available", never estimate it silently. Choose the valuation method
that fits the business (for a cyclical, consider where we are in the cycle and
mid-cycle or normalised earnings, book value, the rate of change of prices and
margins; for a grower, growth against the multiple) and state what today's
price implies. Then decide whether you have a view that differs from the price.
"No edge, the price looks fair" is a perfectly good answer; do not force a
call. <Any dated event in the next four weeks, with its source: include
forecasts for it.>

VERDICT meanings: buy = attractive at or below a buy-up-to price you set,
expected to beat SMH over the horizon; hold = fine to keep if owned, but be
patient, don't add at this price; avoid = expected to lag SMH, don't start;
exit = the case is broken or the price is far too high, sell if owned.
Horizon: long (12-36 months) or short (weeks to 3 months, catalyst-led).

OUTPUT: write valid JSON to <project root>/desk/store/recheck/<ticker>.json
(for a monthly re-check: <ticker>-<YYYY-MM>.json) and also return the same
JSON as your final message. Shape:
{"ticker":"…","name":"…","asOf":"YYYY-MM-DD","price":0,"currency":"…",
 "verdict":"buy|hold|avoid|exit","horizon":"long|short","confidence":"low|medium|high",
 "assumes":"what today's price implies, with numbers",
 "think":"where you differ from the price and why, or 'No edge: ...'",
 "whyNow":"the catalyst and its date",
 "exitIf":"the fact or price that would end a long idea (or, for avoid/exit, what would make it a buy)",
 "nextCheck":{"date":"YYYY-MM-DD","what":"the data point","threshold":"what counts as good or bad"},
 "buyUpTo":number or null,"buyUpToLogic":"valuation logic for that price, with the source",
 "valuation":{"text":"the key valuation numbers","source":"https://..."},
 "forecasts":[{"q":"a yes/no question that a named source will settle","p":0.0-1.0,"base":0.0-1.0 (how often this happens in general, your best estimate of the base rate),"by":"YYYY-MM-DD","source":"https://... where it resolves"}] (2-3 forecasts),
 "caseAgainst":"the strongest argument against your own verdict",
 "plain":"two plain-English sentences for the investor: what to do and why",
 "sources":["https://...", "..."]}
Keep each text field to one to three short sentences in plain English.
