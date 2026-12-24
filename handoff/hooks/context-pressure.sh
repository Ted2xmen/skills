#!/usr/bin/env bash
# UserPromptSubmit hook: when the session's context passes a limit, ask Claude to write a handoff at the
# next natural stopping point and recommend /clear or /compact.
#
# Context size = input + cache read + cache creation tokens of the last main-agent API call in the
# transcript. Subagent calls and anything before the latest compaction are ignored.
# The full note appears once per band (limit, limit + step, ...). Other turns get a one-line reminder.
#
# Settings (environment): HANDOFF_LIMIT (default 150000), HANDOFF_STEP (default 50000),
# HANDOFF_FILE (default PROGRESS.md), HANDOFF_PRESSURE=off disables this hook.
# Any failure exits 0 with no output: the hook never blocks a turn.

set -uo pipefail

[ "${HANDOFF_PRESSURE:-on}" = "off" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

LIMIT="${HANDOFF_LIMIT:-150000}"
STEP="${HANDOFF_STEP:-50000}"
case "$LIMIT" in '' | *[!0-9]*) LIMIT=150000 ;; esac
case "$STEP" in '' | *[!0-9]* | 0) STEP=50000 ;; esac

INPUT=$(cat)
TRANSCRIPT=$(printf '%s' "$INPUT" | jq -r '.transcript_path // empty' 2>/dev/null)
SESSION=$(printf '%s' "$INPUT" | jq -r '.session_id // "nosession"' 2>/dev/null)
[ -n "$TRANSCRIPT" ] && [ -f "$TRANSCRIPT" ] || exit 0

# The newest usage is near the end, so the last few hundred lines are enough.
TOTAL=$(tail -n 400 "$TRANSCRIPT" 2>/dev/null | jq -R 'fromjson? // empty' 2>/dev/null | jq -s '
  ([to_entries[] | select(.value.type == "system" and .value.subtype == "compact_boundary") | .key] | last) as $cb
  | [ to_entries[] | select($cb == null or .key > $cb) | .value
      | select(.type == "assistant" and (.isSidechain // false | not)
               and (.message.model // "") != "<synthetic>" and .message.usage != null) ]
  | last
  | if . == null then empty else
      (.message.usage | (.input_tokens // 0) + (.cache_read_input_tokens // 0) + (.cache_creation_input_tokens // 0))
    end' 2>/dev/null)
case "$TOTAL" in '' | *[!0-9]*) exit 0 ;; esac

STATE_DIR="${TMPDIR:-/tmp}/claude-handoff-$(id -u)"
mkdir -p "$STATE_DIR" 2>/dev/null
STATE="$STATE_DIR/$(printf '%s' "$SESSION" | tr -c 'A-Za-z0-9_-' '_')"

if [ "$TOTAL" -le "$LIMIT" ]; then
  rm -f "$STATE" 2>/dev/null # under the limit again, for example after /compact: re-arm the full note
  exit 0
fi

BAND=$(((TOTAL - LIMIT) / STEP))
LAST=$(cat "$STATE" 2>/dev/null)
FILE=$(handoff_path)

if [ "$BAND" != "$LAST" ]; then
  printf '%s' "$BAND" >"$STATE" 2>/dev/null
  NOTE="Context pressure: this session's context is about $((TOTAL / 1000))K tokens (limit $((LIMIT / 1000))K). Do not interrupt or rush the current work because of this note.
At the next natural stopping point (a unit of work finished and verified, not mid-task or mid-debug):
1. Use the handoff skill to write a handoff to ${FILE} in the project root.
2. End that reply by recommending CLEAR or COMPACT, with one line of why. Default to CLEAR: a fresh session plus a written handoff is cheaper and sharper than a long summary. Choose COMPACT only if something essential cannot be written down.
3. Tell the user to run /clear (or /compact), then to send a message, in their language, that says: read the last HANDOFF in ${FILE} and continue with its next step.
If the user declines, do not recommend it again until the next full context-pressure note."
else
  NOTE="Context pressure: about $((TOTAL / 1000))K tokens. The earlier context-pressure note still applies, unless the user already declined. Act on it only at a natural stopping point."
fi

printf '%s' "$NOTE" | jq -Rs '{hookSpecificOutput:{hookEventName:"UserPromptSubmit",additionalContext:.}}' 2>/dev/null
exit 0
