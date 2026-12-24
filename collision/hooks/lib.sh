# Shared by guard.sh and record.sh. Sourced, not run.
#
# The registry is one append-only TSV file shared by every session of this user on this machine:
#   <epoch>  <R|W>  <actor>  <absolute path>
# R = the actor read the file, or was told about an outside edit. W = the actor edited it.
# The actor is the session id, plus "/<agent id>" inside a subagent or teammate, so that a subagent and its
# parent count as two parties.
# Order in the file is what matters: an outside edit is "pending" for an actor when another actor's W for
# that path comes after the actor's own last record for it. Time only expires old records.

REG_DIR="${COLLISION_DIR:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}/collision}"
REG="$REG_DIR/registry.tsv"
WINDOW="${COLLISION_WINDOW:-1800}"
case "$WINDOW" in '' | *[!0-9]* | 0) WINDOW=1800 ;; esac
TRIM_BYTES=300000 # compact the registry once it is larger than this
TRIM_KEEP=1000    # and never keep more records than this

# parse_input: read the hook input from stdin. Sets TOOL, SID, ACTOR and FILE. Returns 1 when there is
# nothing to act on. jq prints the path last, so a path keeps its spaces and backslashes.
parse_input() {
  local out aid
  out=$(jq -r '(.session_id // "" | tostring), (.agent_id // "" | tostring), (.tool_name // "" | tostring),
               (.tool_input.file_path // .tool_input.notebook_path // "" | tostring)' 2>/dev/null) || return 1
  {
    IFS= read -r SID
    IFS= read -r aid
    IFS= read -r TOOL
    FILE=$(cat)
  } <<INPUT
$out
INPUT
  [ -n "$SID" ] && [ -n "$FILE" ] || return 1
  SID=${SID//[^A-Za-z0-9_.-]/_}
  aid=${aid//[^A-Za-z0-9_.-]/_}
  ACTOR="$SID"
  [ -n "$aid" ] && ACTOR="$SID/$aid"
  FILE=$(canonical "$FILE")
  # A tab or a line break in the path cannot be stored in the registry. Leave such a file alone.
  case "$FILE" in *$'\t'* | *$'\n'* | *$'\r'*) return 1 ;; esac
  return 0
}

# canonical <path>: the path with its directory resolved through symlinks, so that /tmp/x and /private/tmp/x
# are one file. The last component is not resolved. A directory that does not exist yet stays as written.
canonical() {
  local d b
  case "$1" in */*) ;; *) printf '%s' "$1"; return 0 ;; esac
  d=${1%/*}
  b=${1##*/}
  [ -n "$d" ] || d=/
  d=$(cd "$d" 2>/dev/null && pwd -P) || { printf '%s' "$1"; return 0; }
  printf '%s/%s' "${d%/}" "$b"
}

# pending <now>: print "<epoch>\t<actor>" for the newest edit of FILE by another actor that came after
# ACTOR's last record for it and is inside the window. Prints nothing when there is none.
pending() {
  [ -f "$REG" ] || return 0
  ME="$ACTOR" TARGET="$FILE" awk -F'\t' -v now="$1" -v w="$WINDOW" '
    BEGIN { me = ENVIRON["ME"]; target = ENVIRON["TARGET"] }
    NF != 4 || $4 != target { next }
    $3 == me { ts = ""; next }
    $2 == "W" { ts = $1; who = $3 }
    END { if (ts ~ /^[0-9]+$/ && now - ts <= w) print ts "\t" who }' "$REG" 2>/dev/null
}

# append <R|W> <now>: add one record for ACTOR and FILE. One short write, so parallel appends do not mix.
append() {
  mkdir -p "$REG_DIR" 2>/dev/null || return 1
  { printf '%s\t%s\t%s\t%s\n' "$2" "$1" "$ACTOR" "$FILE" >>"$REG"; } 2>/dev/null
}

# trim <now>: once the registry is large, keep only records inside the window, and of those only the last one
# per kind, actor and path. That is all pending() needs. One trim runs at a time (a lock directory; a lock
# older than a minute is taken to be left over and is removed). A record that another session appends while
# the trim runs can be lost; the cost is one missed or one repeated notice.
trim() {
  local size tmp lock
  size=$(wc -c <"$REG" 2>/dev/null) || return 0
  size=${size//[^0-9]/}
  [ -n "$size" ] && [ "$size" -gt "$TRIM_BYTES" ] || return 0
  lock="$REG.lock"
  find "$lock" -maxdepth 0 -mmin +1 -exec rmdir {} \; 2>/dev/null
  mkdir "$lock" 2>/dev/null || return 0
  tmp="$REG.tmp.$$"
  awk -F'\t' -v min="$(($1 - WINDOW))" '
    NR == FNR { last[$2 FS $3 FS $4] = FNR; next }
    NF == 4 && $1 ~ /^[0-9]+$/ && $1 >= min && last[$2 FS $3 FS $4] == FNR' "$REG" "$REG" 2>/dev/null |
    tail -n "$TRIM_KEEP" >"$tmp" 2>/dev/null && mv -f "$tmp" "$REG" 2>/dev/null || rm -f "$tmp" 2>/dev/null
  rmdir "$lock" 2>/dev/null
  return 0
}

# describe <other actor> <epoch> <now>: sets WHO and AGO for the notice text.
describe() {
  local mins=$((($3 - $2) / 60))
  case "$1" in
    "$SID" | "$SID"/*) WHO="another agent in this session (a subagent, a teammate or the main agent)" ;;
    *) WHO="another Claude Code session (${1:0:8})" ;;
  esac
  if [ "$mins" -lt 1 ]; then AGO="less than a minute ago"; else AGO="${mins} min ago"; fi
}
