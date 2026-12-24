#!/usr/bin/env bash
# PreCompact hook: append a short marker (time, trigger, branch, last commit) to the handoff file.
# It writes only when the file already exists, so a project that does not use handoffs stays untouched.
# It prints nothing, because Claude Code reads this hook's stdout as instructions for the summary.
# HANDOFF_COMPACT_LOG=off disables this hook.

set -uo pipefail

[ "${HANDOFF_COMPACT_LOG:-on}" = "off" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

INPUT=$(cat)
ROOT=$(project_root "$INPUT")
FILE="$ROOT/$(handoff_path)"
[ -f "$FILE" ] || exit 0

TRIGGER=$(printf '%s' "$INPUT" | jq -r '.trigger // "auto"' 2>/dev/null)
{
  printf '\n## Compact %s (%s)\n' "$(date '+%Y-%m-%d %H:%M')" "$TRIGGER"
  if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf '\nBranch: %s. Last commit: %s\n' "$(git -C "$ROOT" branch --show-current 2>/dev/null)" \
      "$(git -C "$ROOT" log -1 --format='%h %s' 2>/dev/null)"
  fi
} >>"$FILE" 2>/dev/null
exit 0
