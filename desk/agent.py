#!/usr/bin/env python3
"""Run one desk routine with Antigravity's command line (agy), unattended.
Called by the com.aie.desk-agent-* launchd jobs (Python, not a shell: macOS
lets the scheduled Python read this folder, not a scheduled shell). The prompt
is desk/launchd/prompts/<routine>.txt. If the run fails, Telegram says so.

    python3 desk/agent.py daily-check | preopen-brief | weekly-update
"""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AGY = Path.home() / ".gemini" / "bin" / "agy"
LIMIT = {"weekly-update": "10800s"}          # others: one hour


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    routine = sys.argv[1]
    prompt = ROOT / "desk" / "launchd" / "prompts" / (routine + ".txt")
    if not prompt.exists():
        print("no prompt", prompt)
        return 2
    os.chdir(ROOT)
    env = dict(os.environ)
    env["PATH"] = os.pathsep.join([str(Path(sys.executable).parent), str(AGY.parent), "/usr/local/bin",
                                   "/opt/homebrew/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"])
    print("===", time.strftime("%d %b %Y %H:%M MYT"), routine, flush=True)
    rc = subprocess.call([str(AGY), "-p", prompt.read_text(encoding="utf-8"),
                          "--print-timeout", LIMIT.get(routine, "3600s")], env=env)
    print("=== exit", rc, "at", time.strftime("%H:%M"), flush=True)
    if rc != 0:
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
            f.write("DESK · the {} run failed (exit {}) at {} MYT. Log: ~/Library/Logs/desk-agent-{}.log".format(
                routine, rc, time.strftime("%d %b %H:%M"), routine))
        subprocess.call([sys.executable, str(ROOT / "desk" / "send.py"), f.name], env=env)
        os.unlink(f.name)
    return rc


if __name__ == "__main__":
    sys.exit(main())
