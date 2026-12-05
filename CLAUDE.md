# CLAUDE.md

All project rules live in `AGENTS.md`, shared with Antigravity and Codex. Put
new rules there, not here.

@AGENTS.md

## Claude-only notes

- **Since 6 Dec 2026 Mike runs the desk with Antigravity (Gemini).** Claude
  Code may still open this folder; follow `AGENTS.md` like any other agent.
- **Routines** live in `.agents/skills/` (`weekly-update`, `preopen-brief`,
  `daily-check`, `log-development`); `.claude/skills/` links to them.
- **Scheduled runs** are launchd jobs that start Antigravity (`desk/agent.py`).
  The Claude desktop scheduled tasks `ai-desk-daily-digest` and
  `ai-desk-weekly-memo` are paused: never turn them back on while the launchd
  jobs run, or Telegram gets two notes.
- **Preview:** the `explorer` server in `.claude/launch.json` serves `docs/`
  on port 8791.
- **Phone copy:** retired on 6 Dec 2026 (Mike reads on a computer). The
  private artifact in `desk/store/snapshot/artifact-url.txt` is no longer
  updated.
