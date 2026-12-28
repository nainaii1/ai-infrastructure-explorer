#!/usr/bin/env python3
'''Validate the generated public snapshot without requiring private inputs.'''
import json
from datetime import date, datetime, timezone
from pathlib import Path

p = Path(__file__).with_name("desk-public.js")
s = p.read_text(encoding="utf-8")
d = json.loads(s[s.index("{"):s.rindex("}") + 1])
allowed = {"built", "pricesAsOf", "bench", "issues", "record", "analysts"}
assert set(d) == allowed, "unexpected public snapshot fields"
built = datetime.fromisoformat(d["built"].replace("Z", "+00:00"))
assert built.tzinfo is not None, "build timestamp needs a timezone"
assert isinstance(d["issues"], list) and d["issues"], "missing public issues"
assert isinstance(d["record"], list) and isinstance(d["analysts"], list), "unexpected public record structure"
dates = [date.fromisoformat(issue["date"]) for issue in d["issues"]]
assert dates == sorted(set(dates), reverse=True), "duplicate or out-of-order issue dates"
assert dates[0] <= built.date(), "issue dated after build"
assert all(isinstance(issue.get("headline"), str) for issue in d["issues"]), "invalid issue headline"
age = (datetime.now(timezone.utc).date() - dates[0]).days
print(f"Public issue: {dates[0]} | bundle built: {built.isoformat()} | age: {age} days")
if age > 8:
    print("::warning::Public research issue is stale; the bundle build date does not mean research is current.")
