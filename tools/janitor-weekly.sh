#!/bin/sh
# Weekly report-only janitor: disk state + worktree audit for one repo.
# Deletes nothing, archives nothing. Output is a dated markdown report the
# operator reviews; any cleanup follows the worktree-cleanup playbook gates.
#
# Usage: tools/janitor-weekly.sh [repo-dir] [out-dir]
# Defaults: repo = PES checkout parent of this script's repo root detection
# fails, use cwd; out = ~/.config/pes/janitor
set -eu
REPO="${1:-$PWD}"
OUT="${2:-$HOME/.config/pes/janitor}"
mkdir -p "$OUT"
STAMP=$(date +%Y%m%d-%H%M%S)
REPORT="$OUT/janitor-$STAMP.md"
AUDIT="$REPO/plugins/pes/skills/pes-mode/scripts/worktree-audit.sh"
{
  echo "# Janitor report $STAMP (report-only)"
  echo
  echo "Repo: $REPO"
  echo
  echo '## Disk'
  df -h / | tail -n 1
  echo
  echo '## Worktree audit'
  if [ -x "$AUDIT" ]; then
    GIT_OPTIONAL_LOCKS=0 bash "$AUDIT" "$REPO" || echo "worktree-audit.sh failed (exit $?) — see playbook worktree-cleanup"
  else
    echo "worktree-audit.sh not found at $AUDIT"
  fi
} > "$REPORT"
echo "$REPORT"
