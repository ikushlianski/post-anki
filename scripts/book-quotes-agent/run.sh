#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOG_DIR="$HOME/Library/Logs/post-anki"
LOG_FILE="$LOG_DIR/book-quotes.log"
SUPPORT_DIR="$HOME/Library/Application Support/PostAnki/book-quotes"
MARKER="$SUPPORT_DIR/trigger-button"
RUNNING="$SUPPORT_DIR/running.json"

umask 077
mkdir -p "$LOG_DIR" "$SUPPORT_DIR"

stamp() {
  while IFS= read -r line || [ -n "$line" ]; do
    printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$line"
  done
}

log() {
  echo "$1" | stamp >> "$LOG_FILE"
}

trigger="daily"
consumed="$MARKER.consumed.$$"

if [ -e "$MARKER" ]; then
  trigger="button"
fi

owns_running=0

trap 'if [ "$owns_running" -eq 1 ]; then rm -f "$RUNNING"; fi' EXIT
trap 'exit 143' INT TERM

running_pid() {
  sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$RUNNING" 2>/dev/null | head -n 1
}

try_claim_running() {
  local temp="$RUNNING.$$.tmp"

  printf '{"trigger":"%s","startedAt":"%s","pid":%s}\n' "$trigger" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$$" > "$temp"

  if ln "$temp" "$RUNNING" 2>/dev/null; then
    rm -f "$temp"
    return 0
  fi

  rm -f "$temp"
  return 1
}

if ! try_claim_running; then
  other="$(running_pid || true)"

  if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
    log "book-quotes run refused: another run is already in progress (pid $other)"
    exit 0
  fi

  rm -f "$RUNNING"

  if ! try_claim_running; then
    log "book-quotes run refused: another run is already in progress"
    exit 0
  fi
fi

owns_running=1

if [ "$trigger" = "button" ] && mv "$MARKER" "$consumed" 2>/dev/null; then
  rm -f "$consumed"
fi

cd "$REPO_ROOT"

log "book-quotes run started ($trigger)"

set +e
npm run import:book-quotes -- "$@" --trigger "$trigger" 2>&1 | stamp >> "$LOG_FILE"
status="${PIPESTATUS[0]}"
set -e

log "book-quotes run finished with exit code $status"

if [ "$status" -ne 0 ]; then
  osascript -e 'display notification "Book quotes import failed. Run scripts/book-quotes-agent/install.sh check for details." with title "Post Anki"' >/dev/null 2>&1 || true
fi

exit "$status"
