#!/usr/bin/env python3
"""Keep the portfolio dashboard's thesis file in step with the desk's lines.

The dashboard (another project) shows each name's price lines from its own
theses.json. The desk moves those lines in memos and event updates, so the two
drift apart. Since 5 Dec 2026 this reads ONLY the desk's one-way feed,
desk/store/signals.json (written by build.py), and copies ONLY the level
numbers that differ:

    buyBelow  -> buy_below                 addBelow  -> add_below
    stopAbove -> stop_adding_above         trimAbove -> trim_above
    exit1     -> exit_step1_close_below    exit2     -> exit_step2_close_below
    buyBack   -> buy_back_close_above

Nothing else in the file is touched: no wording, no events, no money. It never
opens portfolio.json. Lines that come from the operator's own standing plans
are his to edit and are skipped.

    python3 desk/sync_theses.py           dry run (the default): print what would change
    python3 desk/sync_theses.py --write   only on the operator's yes: back the file up, then write
"""
import json
import os
import shutil
import sys
from datetime import datetime
from pathlib import Path

from common import SIGNALS, STORE, load_json

THESES = Path(os.path.expanduser("~/Documents/Claude/port_dashboard_2026/theses.json"))
FIELDS = {"buyBelow": "buy_below", "addBelow": "add_below", "stopAbove": "stop_adding_above", "trimAbove": "trim_above",
          "exit1": "exit_step1_close_below", "exit2": "exit_step2_close_below", "buyBack": "buy_back_close_above"}


def main():
    feed = load_json(SIGNALS, None)
    if not isinstance(feed, dict) or feed.get("schemaVersion") != 1:
        print("signals.json missing or not schema 1: run python3 desk/build.py first; nothing changed")
        return 1
    names = feed.get("tickers") or {}
    try:
        raw = THESES.read_text(encoding="utf-8")
        T = json.loads(raw)
    except Exception as ex:
        print("theses.json not read ({}); nothing changed".format(ex))
        return 1
    # The dashboard may use a newer ticker than the desk's key (after a rename):
    # book.json's aliases map the dashboard name to the desk's.
    alias = load_json(STORE / "book.json", {}).get("aliases", {})
    changes = []
    for h in T.get("holdings", []):
        s = names.get(h.get("ticker")) or names.get(alias.get(h.get("ticker")))
        if not s or s.get("levelsFrom") == "your plan" or "levels" not in h:
            continue                                  # the operator's own plans are his to edit
        for k, f in FIELDS.items():
            new, old = (s.get("levels") or {}).get(k), h["levels"].get(f)
            if new is not None and new != old:
                changes.append((h["ticker"], f, old, new))
                h["levels"][f] = new
    print("desk lines from signals.json (memo {}, prices {})".format(feed.get("memoDate"), feed.get("pricesAsOf")))
    if not changes:
        print("theses.json already matches the desk's lines")
        return 0
    for t, f, old, new in changes:
        print("{:8} {:24} {} -> {}".format(t, f, old, new))
    if "--write" not in sys.argv:
        print("\ndry run: {} number(s) would change. Run with --write only on the operator's yes.".format(len(changes)))
        return 0
    backup = THESES.with_name("theses.json.bak-{}".format(datetime.now().strftime("%Y%m%d-%H%M%S")))
    shutil.copy2(THESES, backup)
    THESES.write_text(json.dumps(T, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("\nwrote {} number(s); backup at {}".format(len(changes), backup.name))
    return 0


if __name__ == "__main__":
    sys.exit(main())
