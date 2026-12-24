#!/usr/bin/env bash
# PostToolUse hook (Read, Edit, Write, NotebookEdit): keep the registry that guard.sh reads.
#
# After an edit: record it, so other sessions can see it.
# After a read: if another session, or another agent of this session, edited the file since this agent last
# read or edited it, add one note next to the file's contents. Then record the read, which also settles the
# outside edit: the agent now has the current file, and neither this note nor guard.sh repeats for it.
#
# Edits made through Bash (sed, redirects, git checkout) are not seen: only the file tools are recorded.
# Settings (environment): COLLISION_MODE=off disables the plugin. COLLISION_WINDOW, COLLISION_DIR: see lib.sh.
# Any failure exits 0 with no output.

set -uo pipefail

[ "${COLLISION_MODE:-block}" = "off" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

parse_input || exit 0
NOW=$(date +%s) || exit 0

if [ "$TOOL" = "Read" ]; then
  HIT=$(pending "$NOW")
  append R "$NOW" || exit 0
  if [ -n "$HIT" ]; then
    describe "${HIT#*$'\t'}" "${HIT%%$'\t'*}" "$NOW"
    TEXT="collision: ${WHO} edited this file ${AGO} and may still be at work in this checkout. What you just read includes that change. It is deliberate work: keep it, and if your change conflicts with it, tell the user instead of overwriting."
    jq -nc --arg c "$TEXT" '{hookSpecificOutput:{hookEventName:"PostToolUse",additionalContext:$c}}' 2>/dev/null
  fi
else
  append W "$NOW" || exit 0
fi

trim "$NOW"
exit 0
