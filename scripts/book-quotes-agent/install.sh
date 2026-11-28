#!/usr/bin/env bash
set -euo pipefail

LABEL="com.postanki.book-quotes"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$HERE/../.." && pwd)"
LOG_DIR="$HOME/Library/Logs/post-anki"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SUPPORT_DIR="$HOME/Library/Application Support/PostAnki/book-quotes"
DOMAIN="gui/$(id -u)"

install_agent() {
  local node_bin

  if ! command -v node >/dev/null 2>&1; then
    echo "node not found on PATH" >&2
    exit 1
  fi

  node_bin="$(dirname "$(command -v node)")"

  mkdir -p "$LOG_DIR" "$HOME/Library/LaunchAgents"

  sed \
    -e "s|__REPO_ROOT__|$REPO_ROOT|g" \
    -e "s|__LOG_DIR__|$LOG_DIR|g" \
    -e "s|__NODE_BIN__|$node_bin|g" \
    -e "s|__HOME__|$HOME|g" \
    "$HERE/$LABEL.plist" > "$PLIST.tmp"

  plutil -lint "$PLIST.tmp"
  mv "$PLIST.tmp" "$PLIST"

  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true

  local attempt

  for attempt in 1 2 3 4 5; do
    if launchctl bootstrap "$DOMAIN" "$PLIST"; then
      break
    fi

    if [ "$attempt" -eq 5 ]; then
      exit 1
    fi

    sleep 1
  done

  echo "Installed $LABEL (daily at 07:30)."
  echo "Log: $LOG_DIR/book-quotes.log"
}

uninstall_agent() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"

  echo "Removed $LABEL. Support files and logs are kept; see the README to remove them."
}

print_state() {
  local state="$SUPPORT_DIR/state.json"

  if [ ! -f "$state" ]; then
    echo "Status file:        none yet (no real run has finished)"
    return 0
  fi

  node -e '
    const fs = require("fs");
    let s;
    try { s = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
    catch { console.log("Status file:        unreadable"); process.exit(0); }
    console.log("Last run:           " + (s.lastRunAt ?? "unknown"));
    for (const [site, o] of Object.entries(s.sites ?? {})) {
      console.log("Site " + site + ": " + (o.ok ? "ok" : "failed") + ", fetched " + o.fetched + (o.error ? ", error: " + o.error : ""));
    }
    console.log("Filed:              " + s.filed);
    console.log("Already present:    " + s.alreadyPresent);
    console.log("Remaining unfiled:  " + s.remainingUnfiled);
    console.log("Last error:         " + (s.lastError ?? "none"));
  ' "$state"
}

check_agent() {
  print_state

  if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
    echo "Agent loaded:       yes"
  else
    echo "Agent loaded:       no"
  fi
}

case "${1:-}" in
  install) install_agent ;;
  uninstall) uninstall_agent ;;
  check) check_agent ;;
  *)
    echo "Usage: install.sh install | uninstall | check" >&2
    exit 2
    ;;
esac
