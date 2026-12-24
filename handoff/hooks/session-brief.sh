#!/usr/bin/env bash
# SessionStart hook: give the new session the git state and the last handoff.
# Without a handoff file it prints the git state only. Outside a git repo and without a handoff file it
# prints nothing. HANDOFF_BRIEF=off disables this hook.
# Any failure exits 0: the hook never blocks a session.

set -uo pipefail

[ "${HANDOFF_BRIEF:-on}" = "off" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

INPUT=$(cat)
ROOT=$(project_root "$INPUT")
BRIEF=""
add() { BRIEF="${BRIEF}${1}"$'\n'; }

if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  BRANCH=$(git -C "$ROOT" branch --show-current 2>/dev/null)
  add "Branch: ${BRANCH:-detached}. Last commit: $(git -C "$ROOT" log -1 --format='%h %s' 2>/dev/null || echo none)"
  STATUS=$(git -C "$ROOT" status --porcelain 2>/dev/null)
  if [ -n "$STATUS" ]; then
    COUNT=$(printf '%s\n' "$STATUS" | wc -l | tr -d ' ')
    add "Working tree: ${COUNT} changed path(s). Some may belong to another session or to the user, so re-read a file before you edit it."
    add "$(printf '%s\n' "$STATUS" | head -15)"
    [ "$COUNT" -gt 15 ] && add "... and $((COUNT - 15)) more"
  else
    add "Working tree: clean"
  fi
fi

FILE=$(latest_handoff_path "$ROOT")
if [ -n "$FILE" ]; then
  # The last "## HANDOFF" section, up to the next level-2 heading. No handoff yet: the file's tail.
  SECTION=$(awk '/^## /{on=/^## HANDOFF/; if (on) buf=""} on{buf=buf $0 "\n"} END{printf "%s", buf}' "$ROOT/$FILE" 2>/dev/null)
  if [ -n "$SECTION" ]; then
    add ""
    add "Last handoff, from ${FILE}. It is a note from an earlier session: check its claims against the code, and continue it only if the user asks for that work."
  else
    SECTION=$(tail -n 12 "$ROOT/$FILE" 2>/dev/null)
    [ -n "$SECTION" ] && add "" && add "End of ${FILE}, which has no handoff yet:"
  fi
  LINES_TOTAL=$(printf '%s\n' "$SECTION" | wc -l | tr -d ' ')
  add "$(printf '%s\n' "$SECTION" | head -n 80 | cut -c1-500 | head -c 7000)"
  if [ "$LINES_TOTAL" -gt 80 ] || [ "${#SECTION}" -gt 7000 ]; then add "(cut here: read ${FILE} for the rest)"; fi
fi

[ -n "$BRIEF" ] || exit 0
printf '%s' "$BRIEF" | jq -Rs '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:.}}' 2>/dev/null
exit 0
