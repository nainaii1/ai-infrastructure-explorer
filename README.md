# AI Infrastructure Explorer

[**Live explorer**](https://nainaii1.github.io/ai-infrastructure-explorer/)

A source-linked guide to the hardware supply chain behind AI. The project helps readers understand who supplies each layer, where capacity is constrained, which narratives are competing, and what has changed based on dated evidence.

## What it does

- Explore 12 supply-chain layers, including physical AI and robotics, with company dossiers.
- Trace narrative connections and dated developments to public filings, company disclosures and other attributed sources.
- Read the public research issues and historical record, with returns distinguished from personal holdings. Public issue dates and build timestamps are shown separately; refreshing a bundle does not mean the underlying research is current.

## Architecture

`docs/data.js` (curated source-linked guide) → `docs/check.py` (schema and reference checks) → browser UI in `docs/` → GitHub Pages.

The independently generated `docs/desk-public.js` is the public research projection. The private operating data, collector configuration and portfolio records are not part of the public app. The source code supports separate private and public views. Research is not investment advice.

## Run and verify

```sh
python3 -m http.server 8000 --directory docs
# Open http://localhost:8000
python3 docs/check.py
python3 docs/check_public.py
node --check docs/app.js
```

[Public data validation](https://github.com/nainaii1/ai-infrastructure-explorer/actions/workflows/public-quality.yml) checks the guide schema, public snapshot shape, issue-date ordering and JavaScript syntax. Stale issues are flagged separately from structural failures.

## Repository guide

| Path | Purpose |
| --- | --- |
| `docs/index.html`, `docs/style.css`, `docs/app.js` | Browser interface |
| `docs/data.js` | Curated supply-chain dataset |
| `docs/desk-public.js` | Generated public research projection |
| `docs/check.py`, `docs/check_public.py` | Validation |
| `desk/` | Research/build source; the private runtime inputs are excluded |

Use a feature branch, validate before merge, distinguish observation dates from publication timestamps, and keep private inputs out of Git. Built with AI-assisted development and human review of source evidence.
