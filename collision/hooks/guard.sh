#!/usr/bin/env bash
# PreToolUse hook (Edit, Write, NotebookEdit): stop one edit when another session, or another agent of this
# session, edited the file after this agent last read or edited it.
#
# The agent is working from a copy that lacks the other party's change. The hook denies the call once, with
# the reason and what to do, and records that the agent has been told. The retry goes through, so the hook
# cannot wedge a session. A deny is used because a PreToolUse note reaches the agent only together with the
# tool result, which is after the edit.
#
# Settings (environment): COLLISION_MODE=block (default), warn (a note instead of a deny) or off.
# COLLISION_WINDOW: seconds an edit stays relevant (default 1800). COLLISION_DIR: where the registry lives.
# Any failure exits 0 with no output: the edit goes ahead.

set -uo pipefail

MODE="${COLLISION_MODE:-block}"
[ "$MODE" = "off" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

parse_input || exit 0
NOW=$(date +%s) || exit 0
HIT=$(pending "$NOW")
[ -n "$HIT" ] || exit 0

# Record that this agent has been told. If that cannot be written, say nothing: a deny that cannot be
# cleared would repeat for ever.
append R "$NOW" || exit 0

describe "${HIT#*$'\t'}" "${HIT%%$'\t'*}" "$NOW"
TEXT="collision: ${WHO} edited ${FILE} ${AGO}, after you last read it. Your copy of the file lacks that change."

if [ "$MODE" = "warn" ]; then
  TEXT="${TEXT} If this edit failed, read the file again and redo it on the current contents. If it went through, read the file now and check that the other change is still there. That change is deliberate work: keep it, and if yours conflicts with it, tell the user instead of overwriting."
  jq -nc --arg c "$TEXT" '{hookSpecificOutput:{hookEventName:"PreToolUse",additionalContext:$c}}' 2>/dev/null
  exit 0
fi

TEXT="${TEXT} This edit was not applied. Read the file again, then redo the edit on the current contents. The other change is deliberate work: keep it, and if yours conflicts with it, tell the user instead of overwriting. This stop happens once per outside edit, so the retry goes through."
jq -nc --arg r "$TEXT" \
  '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$r}}' 2>/dev/null
exit 0
