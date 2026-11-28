#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOG_DIR="$HOME/Library/Logs/post-anki"
LOG_FILE="$LOG_DIR/book-quotes.log"

umask 077
mkdir -p "$LOG_DIR"

stamp() {
  while IFS= read -r line || [ -n "$line" ]; do
    printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$line"
  done
}

cd "$REPO_ROOT"

echo "book-quotes run started" | stamp >> "$LOG_FILE"

set +e
npm run import:book-quotes -- "$@" 2>&1 | stamp >> "$LOG_FILE"
status="${PIPESTATUS[0]}"
set -e

echo "book-quotes run finished with exit code $status" | stamp >> "$LOG_FILE"

if [ "$status" -ne 0 ]; then
  osascript -e 'display notification "Book quotes import failed. Run scripts/book-quotes-agent/install.sh check for details." with title "Post Anki"' >/dev/null 2>&1 || true
fi

exit "$status"
