# Shared by the three hooks. Sourced, not run.
# HANDOFF_FILE: path relative to the project root. May hold strftime codes for a daily log,
# e.g. log/%Y/%Y-%m-%d.md. Default: PROGRESS.md.

HANDOFF_PATTERN="${HANDOFF_FILE:-PROGRESS.md}"

# project_root <hook input json>
project_root() {
  local cwd
  cwd=$(printf '%s' "$1" | jq -r '.cwd // empty' 2>/dev/null)
  printf '%s' "${CLAUDE_PROJECT_DIR:-${cwd:-$PWD}}"
}

# The path a handoff written now goes to, relative to the root.
handoff_path() { date +"$HANDOFF_PATTERN"; }

# latest_handoff_path <root>: newest existing file that matches the pattern, relative to the root.
# Dated names sort by date, so the last match is the newest.
latest_handoff_path() {
  local glob f last=""
  glob=$(printf '%s' "$HANDOFF_PATTERN" | sed 's/%[A-Za-z]/*/g')
  local IFS=
  cd "$1" 2>/dev/null || return 0
  for f in $glob; do [ -f "$f" ] && last="$f"; done
  printf '%s' "$last"
}
