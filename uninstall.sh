#!/bin/bash
# Reeisawake uninstaller
set -uo pipefail
PY=/usr/bin/python3
BASE="$HOME/.reeisawake"
BIN="$BASE/bin/reeisawake"
UIDN="$(id -u)"

echo "Restoring normal sleep…"
sudo -n /usr/bin/pmset -a disablesleep 0 2>/dev/null || sudo /usr/bin/pmset -a disablesleep 0

for label in dev.reeisawake.daemon dev.reeisawake.watchdog dev.reeisawake.weekly dev.reeisawake.app; do
  launchctl bootout "gui/$UIDN/$label" 2>/dev/null || true
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
echo "✔ Background service removed"
rm -rf "$HOME/Applications/Reeisawake.app" && echo "✔ Mac app removed"
SB="$(defaults read com.ameba.SwiftBar PluginDirectory 2>/dev/null || true)"
for d in "$SB" "$HOME/Library/Application Support/xbar/plugins"; do
  [[ -n "$d" && -f "$d/reeisawake.10s.sh" ]] && rm -f "$d/reeisawake.10s.sh" && echo "✔ Menu bar icon removed"
done

[[ -f "$BIN" ]] && "$PY" "$BIN" remove-hooks
sudo rm -f /etc/sudoers.d/reeisawake && echo "✔ Permission rule removed"

read -r -p "Delete settings and the audit log in $BASE too? [y/N] " a || a=""
if [[ "$a" =~ ^[Yy] ]]; then rm -rf "$BASE"; echo "✔ Deleted $BASE"; else echo "Kept $BASE"; fi
echo "You can remove the 'Reeisawake' PATH line from ~/.zshrc if you like. Bye! 👋"
