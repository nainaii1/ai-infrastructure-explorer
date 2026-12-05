#!/usr/bin/env python3
"""One-file copy of the page (guide + desk) for the operator's phone.

Inlines style.css, data.js, a SLIM desk.js and app.js into a single HTML file
that is published as a PRIVATE claude.ai artifact after each weekly memo (see
the weekly-memo skill). It holds levels and the watchlist, so it is written to
desk/store/ (gitignored) and must never be committed or made public.

    python3 desk/build.py && python3 desk/snapshot.py

Slimmed on 5 Dec 2026 so it stays small enough to republish (target: under
about 500 KB; it was 2.7 MB):
  * no built-in fonts: the page falls back to the phone's own serif, sans and
    mono faces; CSS comments, spacing and rules no page element can use go
  * app.js loses comments and indentation; the styles, the guide and the desk
    data ship as gzip text the page unpacks on open (the browser's own
    DecompressionStream; the page stays hidden until its styles are in)
  * desk data: the latest issue only, events since the issue before it, about
    four months of daily closes for the names on the page, open analyst stances
    (and those closed in the last 30 days), the latest alerts and orders, no
    back-test detail (Level lab)
Nothing is changed in docs/: only the copy is slim.
"""
import base64
import gzip
import json
import re
import sys
from datetime import date, timedelta

from common import ROOT, SITE, STORE

OUT = STORE / "snapshot" / "desk.html"
TARGET = 500_000
SESSIONS = 95                      # daily closes kept per name (charts draw 66 to 90)


# ---------------------------------------------------------------- css

def themed(css):
    """The artifact viewer sets data-theme on the root, so each dark token
    block must also answer an explicit light or dark choice."""
    def fix(m):
        body = m.group(1).strip().rstrip(";")
        return ('@media (prefers-color-scheme: dark) {{ :root:not([data-theme="light"]) {{ {0}; color-scheme: dark; }} }}\n'
                ':root[data-theme="dark"] {{ {0}; color-scheme: dark; }}').format(body)
    return re.sub(r"@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}\s*\}", fix, css)


def dynamic_prefixes(code):
    """Class prefixes app.js completes at run time (`st-${state}`, 'lz-' + x)."""
    return set(re.findall(r"([a-z][a-z0-9]*-)\$\{", code)) | set(re.findall(r"'([a-z][a-z0-9]*-)'\s*\+", code))


def prune_selectors(css, code):
    """Drop selectors that name a class the page never writes. Conservative:
    a class counts as used if its name appears anywhere in the page code, or it
    starts with a prefix the code completes at run time."""
    dyn = dynamic_prefixes(code)

    def used(c):
        return c in code or any(c.startswith(p) for p in dyn)

    def rule(m):
        keep = [s for s in m.group(1).split(",") if all(used(c) for c in re.findall(r"\.([A-Za-z_][\w-]*)", s))]
        return "{}{{{}}}".format(",".join(keep), m.group(2)) if keep else ""
    return re.sub(r"([^{}@;]+)\{([^{}]*)\}", rule, css)


def minify_css(css, code):
    css = themed(css)
    css = re.sub(r"@font-face\s*\{[^}]*\}", "", css)          # built-in fonts: the phone's own faces instead
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{};,>])\s*", r"\1", css)
    css = prune_selectors(css, code)
    css = re.sub(r"@media[^{]+\{\}", "", css)                  # media blocks left empty
    css = re.sub(r"\{([^{}]*)\}", lambda m: "{" + re.sub(r"(?<=[\w-]):\s+", ":", m.group(1)).rstrip(";") + "}", css)
    return css


# ---------------------------------------------------------------- js

REGEX_AFTER = set("(,=:[!&|?{};+-*%<>~^")
PUNCT = set("{}()[];,:?=+-*/<>!&|%^~.")


def minify_js(src):
    """Remove comments and leading indentation outside strings, template text
    and regex literals. Never renames or reorders anything."""
    out, i, n = [], 0, len(src)
    stack = []                       # template nesting: counts of open braces inside ${ }
    last = ""                        # last significant character written outside text
    line_start = True
    while i < n:
        c = src[i]
        in_tpl = stack and stack[-1] is None
        if in_tpl:                   # inside template text: copy as is
            if c == "\\":
                out.append(src[i:i + 2]); i += 2; continue
            if c == "`":
                stack.pop(); out.append(c); i += 1; last = "`"; continue
            if src.startswith("${", i):
                stack.append(0); out.append("${"); i += 2; last = "{"; continue
            out.append(c); i += 1; continue
        if line_start and c in " \t":
            i += 1; continue
        line_start = False
        if c in " \t":                       # a run of spaces between tokens: keep one only where two words meet
            j = i
            while j < n and src[j] in " \t":
                j += 1
            prev, nxt = (out[-1][-1:] if out else ""), src[j:j + 1]
            if not ((prev in PUNCT or nxt in PUNCT or nxt in "\n") and not (prev == nxt and prev in "+-")):
                out.append(" ")
            i = j
            continue
        if c == "\n":
            if out and out[-1] != "\n":
                out.append("\n")
            line_start = True; i += 1; continue
        if src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
            continue
        if src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in "'\"":
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == "\\" else 1
            out.append(src[i:j + 1]); i = j + 1; last = c; continue
        if c == "`":
            stack.append(None); out.append(c); i += 1; continue
        if c == "/" and (last in REGEX_AFTER or last == "" or (out and re.search(r"\b(return|typeof|case|in|of)\s*$", "".join(out[-12:])))):
            j, cls = i + 1, False                  # a regex literal: copy to its closing slash
            while j < n and (src[j] != "/" or cls):
                if src[j] == "\\":
                    j += 1
                elif src[j] == "[":
                    cls = True
                elif src[j] == "]":
                    cls = False
                j += 1
            out.append(src[i:j + 1]); i = j + 1; last = "/"; continue
        if stack:
            if c == "{":
                stack[-1] += 1
            elif c == "}":
                if stack[-1] == 0:
                    stack.pop()                  # the ${ } closes: back into template text
                    out.append(c); i += 1; continue
                stack[-1] -= 1
        out.append(c)
        if not c.isspace():
            last = c
        i += 1
    return "".join(out)


# ---------------------------------------------------------------- data

def read_js(path, var):
    text = path.read_text(encoding="utf-8")
    start = text.index("window.{} =".format(var)) + len("window.{} =".format(var))
    return json.loads(text[start:].strip().rstrip(";"))


def packed(var, obj):
    """The data (or, given a string, the styles) as gzip, base64 text in a
    string: about a quarter of its size. The page unpacks it with the browser's
    own DecompressionStream (no library, nothing loaded from outside), then
    starts the app."""
    text = obj if isinstance(obj, str) else json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    return "window.{}={};".format(var, json.dumps(base64.b64encode(gzip.compress(text.encode("utf-8"), 9, mtime=0)).decode("ascii")))


# Runs last: unpack the styles, the guide and the desk, then show the page and
# start the app (wrapped in __boot so it waits for them). The page is hidden
# until then (HIDE), so it never flashes unstyled. A browser without
# DecompressionStream (older than iOS 16.4) gets a plain note instead.
HIDE = '<style id="__hide">body{visibility:hidden}</style>'
LOADER = """(function(){
function show(){var h=document.getElementById('__hide');if(h)h.remove()}
function note(t){show();var p=document.createElement('p');p.style.cssText='margin:16px;padding:14px 16px;border:1px solid currentColor;border-radius:10px;font:15px/1.5 system-ui';p.textContent=t;document.body.prepend(p)}
if(!window.DecompressionStream){note('This phone copy needs a newer browser (iOS 16.4 or later). The full desk is on the Mac.');return}
function unpack(b){var s=atob(b),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}
Promise.all([unpack(window.__CSS),unpack(window.__DATA).then(JSON.parse),unpack(window.__DESK).then(JSON.parse)]).then(function(r){var st=document.createElement('style');st.textContent=r[0];document.head.appendChild(st);show();window.DATA=r[1];window.DESK=r[2];__boot()}).catch(function(e){note('This phone copy could not open its data ('+e+'). The full desk is on the Mac.')})
})();"""


def slim_desk(K):
    """The latest issue and what the Signals, This week and Record pages need."""
    memos = K.get("memos") or []
    latest = memos[:1]
    since = memos[1]["date"] if len(memos) > 1 else (latest[0]["date"] if latest else "")
    names = set((K.get("levels") or {})) | {c["ticker"] for c in K.get("calls") or []} | {K.get("bench"), "QQQ"}
    names |= {a["ticker"] for m in latest for a in m.get("accumulate", [])}
    cut = (date.today() - timedelta(days=30)).isoformat()
    track = []
    for a in K.get("track") or []:
        rows = [r for r in a.get("rows") or [] if not r.get("ended") or (r["ended"].get("date") or "") >= cut]
        track.append(dict(a, rows=rows))
    out_alerts = (K.get("alerts") or [])[:6]
    out = dict(K, memos=latest, events=[e for e in K.get("events") or [] if e.get("date", "") >= since],
               history={t: v[-SESSIONS:] for t, v in (K.get("history") or {}).items() if t in names},
               track=track, alerts=out_alerts, ta=None)
    out.pop("ta")
    for k in ("moves", "weekly"):                  # the page does not draw these yet (5 Dec 2026)
        out.pop(k, None)
    if out.get("scan"):                            # Signals draws the scan (5 Dec 2026): only the parts it shows
        out["scan"] = {k: v for k, v in out["scan"].items()
                       if k in ("built", "months", "partial", "layers", "leads", "leadCount", "early", "crowd", "crowdRule", "source")}
    brain = dict(out.get("brain") or {})
    if brain.get("setups"):
        st = dict(brain["setups"])
        st["orders"] = (st.get("orders") or [])[:8]
        if st.get("record"):
            st["record"] = dict(st["record"], trades=(st["record"].get("trades") or [])[:10])
        brain["setups"] = st
    out["brain"] = brain
    out["snapshot"] = {"slim": True, "note": "Phone copy: the latest issue only. The full desk is on the Mac."}
    return out


# ---------------------------------------------------------------- page

def main():
    if not (SITE / "desk.js").exists():
        print("no desk.js: run desk/build.py first")
        return 1
    page = (SITE / "index.html").read_text(encoding="utf-8")
    body = page[page.index("<body>") + 6:page.index("</body>")]
    body = re.sub(r'<script src="[^"]+"></script>\s*', "", body)
    body = re.sub(r">\s+<", "><", body)
    app = (SITE / "app.js").read_text(encoding="utf-8")
    code = app + page
    parts = {
        "css": packed("__CSS", minify_css((SITE / "style.css").read_text(encoding="utf-8"), code)),
        "data": packed("__DATA", read_js(SITE / "data.js", "DATA")),
        "desk": packed("__DESK", slim_desk(read_js(SITE / "desk.js", "DESK"))),
        "app": "function __boot(){" + minify_js(app) + "\n}",
    }
    out = "\n".join([
        "<!doctype html>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
        "<title>AI Supply Desk</title>",
        HIDE,
        body.strip(),
        "<script>" + parts["css"] + parts["data"] + parts["desk"] + "</script>",
        "<script>" + parts["app"].replace("</script", "<\\/script") + "</script>",
        "<script>" + LOADER + "</script>",
    ])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(out, encoding="utf-8")
    size = len(out.encode("utf-8"))
    print("wrote {} ({:,} bytes: css {:,}, guide {:,}, desk {:,}, app {:,}){}".format(
        OUT.relative_to(ROOT), size, *(len(parts[k].encode("utf-8")) for k in ("css", "data", "desk", "app")),
        "" if size <= TARGET else "  WARNING: over the {:,}-byte target".format(TARGET)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
