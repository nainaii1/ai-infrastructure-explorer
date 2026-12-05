# CLAUDE.md

All project rules live in `AGENTS.md`, shared with Codex and Antigravity. Put
new rules there, not here.

@AGENTS.md

## Claude-only notes

- **Routines** are Claude Code skills in `.claude/skills/` (`weekly-update`,
  `daily-check`, `log-development`; the old `weekly-memo`, `daily-digest` and
  `event-update` are at git tag `v2-memo-archive`). `.agents/skills/` links
  to the same folders for other tools, so edit them only in `.claude/skills/`.
- **Scheduled runs** are Claude desktop scheduled tasks: `ai-desk-daily-digest`
  (titled "AI desk: daily check", 10:30 MYT Sunday to Friday) and
  `ai-desk-weekly-memo` (titled "AI desk: weekly update", Saturday 13:30
  MYT). Their prompts live in `~/.claude/scheduled-tasks/<id>/SKILL.md` and
  point at `AGENTS.md` and the routines. Change a path here, change it there
  too.
- **Blind second opinion:** the weekly update starts one fresh background
  agent per name with `.claude/skills/weekly-update/blind-recheck.md`; never
  paste the desk's own view into it.
- **Preview:** the `explorer` server in `.claude/launch.json` serves `docs/`
  on port 8791. The browser pane shows a `file://` page without its scripts,
  so use the server.
- **Phone copy:** weekly-update step 9 publishes
  `desk/store/snapshot/desk.html` (about 430 KB since 5 Dec 2026) as a
  PRIVATE artifact, to the link in `desk/store/snapshot/artifact-url.txt`:
  `publish_files` sends it from disk, so the live page need not be read.
