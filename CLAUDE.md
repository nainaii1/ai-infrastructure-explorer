# CLAUDE.md

All project rules live in `AGENTS.md`, shared with Codex and Antigravity. Put
new rules there, not here.

@AGENTS.md

## Claude-only notes

- **Routines** are Claude Code skills in `.claude/skills/` (`weekly-memo`,
  `daily-digest`, `event-update`, `log-development`). `.agents/skills/` links
  to the same folders for other tools, so edit them only in `.claude/skills/`.
- **Scheduled runs** are Claude desktop scheduled tasks: `ai-desk-daily-digest`
  (10:20 and 23:20 MYT) and `ai-desk-weekly-memo` (Saturday 13:30 MYT). Their
  prompts live in `~/.claude/scheduled-tasks/<id>/SKILL.md` and point at
  `AGENTS.md` and the routines. Change a path here, change it there too.
- **Preview:** the `explorer` server in `.claude/launch.json` serves `docs/`
  on port 8791. The browser pane shows a `file://` page without its scripts,
  so use the server.
- **Phone copy:** weekly-memo step 5b publishes
  `desk/store/snapshot/desk.html` (about 430 KB since 5 Dec 2026) as a
  PRIVATE artifact, to the link in `desk/store/snapshot/artifact-url.txt`:
  `publish_files` sends it from disk, so the live page need not be read.
