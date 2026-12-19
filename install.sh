#!/bin/bash
# Reeisawake installer — by Reema A A Awad (github.com/wavesree)
set -euo pipefail

say()  { printf "\033[1;35m%s\033[0m\n" "$*"; }
ok()   { printf "\033[32m✔\033[0m %s\n" "$*"; }
warn() { printf "\033[33m!\033[0m %s\n" "$*"; }

[[ "$(uname)" == "Darwin" ]] || { echo "Reeisawake only runs on macOS."; exit 1; }

PY=/usr/bin/python3
if ! "$PY" -c 'import sys; assert sys.version_info >= (3, 8)' 2>/dev/null; then
  echo "Python 3 is missing. Run:  xcode-select --install   then run this installer again."
  exit 1
fi

SRC="$(cd "$(dirname "$0")" && pwd)"
UPDATE="${REEISAWAKE_UPDATE:-}"   # set by "reeisawake update": no questions, keep current choices
BASE="$HOME/.reeisawake"
BIN="$BASE/bin/reeisawake"
AGENTS_DIR="$HOME/Library/LaunchAgents"
UIDN="$(id -u)"
USER_NAME="$(id -un)"

# move-aside-begin
# If a path we need as a folder (or program file) is taken by something of the
# wrong type, keep it: move it to a dated backup instead of deleting or failing
# with "Inappropriate file type or format".
move_aside() {
  local path="$1" backup n=1
  [[ -e "$path" || -L "$path" ]] || return 0
  backup="$path.backup-$(date +%Y%m%d-%H%M%S)"
  while [[ -e "$backup" || -L "$backup" ]]; do
    backup="$path.backup-$(date +%Y%m%d-%H%M%S)-$n"; n=$((n + 1))
  done
  mv "$path" "$backup"
  warn "Moved $path aside to $backup (nothing was deleted)"
}
# move-aside-end

# Run as "curl ... | bash", $0 is just "bash", so SRC above becomes the current
# folder, often $HOME, where ~/reeisawake is a folder, not the program file.
# Never touch that folder: if the real source files are not next to this script,
# download a clean copy into ~/.reeisawake/source and run its installer instead.
if [[ ! -f "$SRC/reeisawake" || ! -f "$SRC/app/build.sh" ]]; then
  if [[ -n "${REEISAWAKE_BOOTSTRAPPED:-}" ]]; then
    echo "The downloaded Reeisawake copy looks incomplete. Please download it again from:"
    echo "  https://github.com/wavesree/reeisawake"
    exit 1
  fi
  say "👀 Downloading Reeisawake"
  [[ -d "$BASE" ]] || move_aside "$BASE"
  mkdir -p "$BASE/source"
  curl -fsSL "https://codeload.github.com/wavesree/reeisawake/tar.gz/refs/heads/main" \
    -o "$BASE/source/reeisawake.tar.gz"
  tar -xzf "$BASE/source/reeisawake.tar.gz" -C "$BASE/source"
  rm -f "$BASE/source/reeisawake.tar.gz"
  export REEISAWAKE_BOOTSTRAPPED=1
  # The pipe that delivered this script is used up; read answers from the terminal.
  if [[ -t 1 && -r /dev/tty ]]; then
    exec /bin/bash "$BASE/source/reeisawake-main/install.sh" "$@" < /dev/tty
  else
    exec /bin/bash "$BASE/source/reeisawake-main/install.sh" "$@"
  fi
fi

say "👀 Installing Reeisawake"
[[ -d "$BASE" ]] || move_aside "$BASE"
[[ -d "$BASE/bin" ]] || move_aside "$BASE/bin"
[[ -d "$BASE/logs" ]] || move_aside "$BASE/logs"
[[ -d "$AGENTS_DIR" ]] || move_aside "$AGENTS_DIR"
mkdir -p "$BASE/bin" "$BASE/logs" "$AGENTS_DIR"
# A folder (or link to one) sitting where the program file goes would make
# "install" fail the same way; keep it as a backup and install fresh.
[[ -d "$BIN" ]] && move_aside "$BIN"
chmod 700 "$BASE"
# Tell the running service an install is in progress, so its integrity check doesn't raise a false alarm.
# The program file can lose its executable bit when edited through the GitHub web/API;
# restore it so ./reeisawake works from a clone too.
chmod +x "$SRC/reeisawake" 2>/dev/null || true
touch "$BASE/.installing"
trap 'rm -f "$BASE/.installing"' EXIT
install -m 755 "$SRC/reeisawake" "$BIN"
"$PY" "$BIN" init >/dev/null
"$PY" "$BIN" config source_dir "$SRC" >/dev/null   # lets the menu bar "Update" button find this folder
ok "Program copied to $BIN"

# --- 1. Permission to keep the Mac awake with the lid closed --------------------
say "🔑 Permission to keep your Mac awake with the lid closed"
if sudo -n -l /usr/bin/pmset -a disablesleep 1 >/dev/null 2>&1 && [[ -f /etc/sudoers.d/reeisawake ]]; then
  ok "Permission rule already in place (no password needed)"
elif [[ -n "$UPDATE" ]]; then
  warn "Permission rule missing. Run bash install.sh in Terminal once to add it (needs your password)."
else
echo "macOS only lets an administrator stop lid-close sleep. Reeisawake adds a rule that"
echo "allows ONLY these two exact commands without a password, nothing else:"
echo "    /usr/bin/pmset -a disablesleep 1   (stay awake)"
echo "    /usr/bin/pmset -a disablesleep 0   (sleep normally again)"
echo "You will be asked for your Mac password once."
RULE_TMP="$(mktemp)"
printf '%s ALL=(root) NOPASSWD: /usr/bin/pmset -a disablesleep 0, /usr/bin/pmset -a disablesleep 1\n' "$USER_NAME" > "$RULE_TMP"
if sudo /usr/sbin/visudo -cf "$RULE_TMP" >/dev/null; then
  sudo install -m 440 -o root -g wheel "$RULE_TMP" /etc/sudoers.d/reeisawake
  ok "Permission rule added (/etc/sudoers.d/reeisawake)"
else
  warn "Could not validate the permission rule. Lid-closed mode will not work."
fi
rm -f "$RULE_TMP"
fi

# --- 2. Background service + watchdog ------------------------------------------
say "⚙️  Background service and watchdog"
write_plist() {  # label, args..., extra-xml
  local label="$1" extra="$2"; shift 2
  local args=""
  for a in "$@"; do args+="<string>$a</string>"; done
  cat > "$AGENTS_DIR/$label.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array>$args</array>
  $extra
  <key>StandardOutPath</key><string>$BASE/logs/$label.out.log</string>
  <key>StandardErrorPath</key><string>$BASE/logs/$label.err.log</string>
</dict></plist>
PLIST
  # Stop the old copy and wait until macOS has really unloaded it, then start the new one.
  launchctl bootout "gui/$UIDN/$label" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    launchctl print "gui/$UIDN/$label" >/dev/null 2>&1 || break
    sleep 0.5
  done
  local tries=0
  until launchctl bootstrap "gui/$UIDN" "$AGENTS_DIR/$label.plist" 2>/dev/null; do
    tries=$((tries + 1))
    if [[ $tries -ge 5 ]]; then warn "Could not start $label (restart your Mac, then run bash install.sh again)"; break; fi
    sleep 1
  done
}
write_plist dev.reeisawake.daemon   "<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>" "$PY" "$BIN" daemon
write_plist dev.reeisawake.watchdog "<key>RunAtLoad</key><true/><key>StartInterval</key><integer>60</integer>" "$PY" "$BIN" watchdog
write_plist dev.reeisawake.weekly   "<key>StartCalendarInterval</key><dict><key>Weekday</key><integer>0</integer><key>Hour</key><integer>18</integer><key>Minute</key><integer>0</integer></dict>" "$PY" "$BIN" weekly-report --send --scheduled
ok "Service started (restarts by itself if it crashes)"
ok "Watchdog checks every minute and restores normal sleep if anything goes wrong"
ok "Weekly security report (PDF) goes to your phone every Sunday at 6 pm"

# --- Menu bar app ------------------------------------------------------------------
# Built on this Mac from app/ReeisawakeApp.swift, so macOS doesn't warn about an unknown developer.
PLUGIN_DIR=""
if [[ -d /Applications/SwiftBar.app ]]; then
  PLUGIN_DIR="$(defaults read com.ameba.SwiftBar PluginDirectory 2>/dev/null || true)"
elif [[ -d /Applications/xbar.app ]]; then
  PLUGIN_DIR="$HOME/Library/Application Support/xbar/plugins"
fi
APP_PATH=""
GUIDE=""   # set when the Mac app will show its welcome guide (it asks the questions instead of Terminal)
if command -v swiftc >/dev/null 2>&1; then
  echo "  Building the Reeisawake menu bar app (about a minute)…"
  APP_PATH="$("$SRC/app/build.sh" "$HOME/Applications" 2>"$BASE/logs/app-build.log" | tail -1)" || APP_PATH=""
fi
if [[ -n "$APP_PATH" && -d "$APP_PATH" ]]; then
  ok "Mac app ready: $APP_PATH"
  if [[ -n "$PLUGIN_DIR" && -f "$PLUGIN_DIR/reeisawake.10s.sh" ]]; then
    rm -f "$PLUGIN_DIR/reeisawake.10s.sh"
    ok "Removed the old SwiftBar icon (the app replaces it; you can delete SwiftBar if you like)"
  fi
  if [[ -z "${CI:-}" ]]; then
    write_plist dev.reeisawake.app "<key>RunAtLoad</key><true/><key>LimitLoadToSessionType</key><string>Aqua</string><key>ProcessType</key><string>Interactive</string>" "$APP_PATH/Contents/MacOS/Reeisawake"
    ok "Menu bar app started (👀 = keeping awake, closed eyes = normal). It opens by itself when you log in."
    [[ -z "$UPDATE" ]] && GUIDE=1
  fi
elif [[ -n "$PLUGIN_DIR" ]]; then
  warn "Couldn't build the Mac app (details: $BASE/logs/app-build.log). Using the SwiftBar icon instead."
  mkdir -p "$PLUGIN_DIR"
  install -m 755 "$SRC/extras/menubar/reeisawake.10s.sh" "$PLUGIN_DIR/reeisawake.10s.sh"
  ok "Menu bar icon added (👀 = keeping awake, 💤 = normal)"
else
  warn "No menu bar icon: run  xcode-select --install  and then bash install.sh again"
fi

# --- 3. Claude app mode -----------------------------------------------------------
yesno() { local a; read -r -p "$1 [Y/n] " a || a=""; [[ -z "$a" || "$a" =~ ^[Yy] ]]; }
say "🖥  Use Claude from your phone"
echo "Reeisawake can keep your Mac awake (lid closed too) whenever the Claude app is open,"
echo "so you can keep working with Claude from your phone. The 10% battery floor and heat"
echo "guard still protect your Mac."
if [[ -n "$UPDATE" ]]; then
  ok "Keeping your current choice: $("$PY" "$BIN" claude-app)"
elif [[ -n "$GUIDE" ]]; then
  "$PY" "$BIN" claude-app on >/dev/null; ok "Claude app mode on (you can change it in the welcome window)"
elif yesno "Keep the Mac awake while the Claude app is open?"; then
  "$PY" "$BIN" claude-app on >/dev/null; ok "Claude app mode on"
else
  "$PY" "$BIN" claude-app off >/dev/null; ok "Claude app mode off (use 'reeisawake stay' when you need it)"
fi

# --- 4. Agent hooks (optional) -----------------------------------------------------
say "🤖 Connecting AI coding agents (optional)"
AGENTS=()
if [[ -n "$GUIDE" ]]; then
  echo "  The welcome window on your screen lets you connect Claude Code with one switch."
elif [[ -n "$UPDATE" ]]; then
  # refresh only the agents that are already connected
  grep -qs reeisawake "$HOME/.claude/settings.json" && AGENTS+=(claude)
  grep -qs reeisawake "$HOME/.grok/hooks/reeisawake.json" && AGENTS+=(grok)
  grep -qs reeisawake "${CODEX_HOME:-$HOME/.codex}/hooks.json" && AGENTS+=(codex)
  grep -qs reeisawake "$HOME/.cursor/hooks.json" && AGENTS+=(grokapp)
else
  if [[ -d "$HOME/.claude" ]] || command -v claude >/dev/null; then yesno "Connect Claude Code?" && AGENTS+=(claude); fi
  if [[ -d "$HOME/.grok"   ]] || command -v grok   >/dev/null; then yesno "Connect Grok in the terminal?" && AGENTS+=(grok); fi
  if [[ -d "/Applications/Grok Build.app" ]]; then yesno "Connect the Grok Build app?" && AGENTS+=(grokapp); fi
  if [[ -d "${CODEX_HOME:-$HOME/.codex}" ]] || command -v codex >/dev/null; then
    yesno "Connect Codex (ChatGPT app and terminal)?" && AGENTS+=(codex)
  fi
fi
if [[ ${#AGENTS[@]} -gt 0 ]]; then
  "$PY" "$BIN" setup-hooks "${AGENTS[@]}"
elif [[ -z "$GUIDE" ]]; then
  echo "  No coding agents connected (that's fine). Later:  reeisawake setup-hooks claude"
fi

# --- 5. Command in your terminal ------------------------------------------------
for rc in "$HOME/.zshrc" "$HOME/.bash_profile"; do
  if [[ -f "$rc" || "$rc" == "$HOME/.zshrc" ]] && ! grep -q '.reeisawake/bin' "$rc" 2>/dev/null; then
    printf '\n# Reeisawake\nexport PATH="$HOME/.reeisawake/bin:$PATH"\n' >> "$rc"
  fi
done
ok "Added the 'reeisawake' command (open a new terminal window to use it)"

# --- 6. Phone alerts ------------------------------------------------------------
say "📱 Phone alerts"
if "$PY" "$BIN" config | grep -q '"enabled": true'; then
  ok "Phone alerts already set up (change them with: reeisawake setup ntfy | telegram)"
elif [[ -n "$UPDATE" ]]; then
  echo "  Phone alerts not set up yet. Later:  reeisawake setup telegram"
elif [[ -n "$GUIDE" ]]; then
  echo "  Scan the QR code in the welcome window to pair your phone. Telegram is optional:  reeisawake setup telegram"
else
read -r -p "Set up now? (n) ntfy  (t) Telegram  (b) both  (s) skip [b]: " ch || ch=""
case "${ch:-b}" in
  n|N) "$PY" "$BIN" setup ntfy ;;
  t|T) "$PY" "$BIN" setup telegram ;;
  s|S) echo "Later run:  reeisawake setup ntfy   or   reeisawake setup telegram" ;;
  *)   "$PY" "$BIN" setup ntfy; "$PY" "$BIN" setup telegram ;;
esac
fi

if "$PY" "$BIN" config | grep -q '"enabled": true'; then
  say "⌚ Apple Watch / iPhone approvals"
  echo "Run this any time to set up the Shortcut:  reeisawake shortcut"
fi

# --- 7. Fingerprint of what was just installed (for the self-integrity check) ------
"$PY" "$BIN" integrity record || true
rm -f "$BASE/.installing"

say "🩺 Final check"
"$PY" "$BIN" doctor || true
if [[ -n "$UPDATE" ]]; then
  /usr/bin/osascript -e "display notification \"Now on version $("$PY" "$BIN" --version).\" with title \"Reeisawake updated\"" >/dev/null 2>&1 || true
fi
say "Done! Open the Claude app (or type: reeisawake stay), close the lid, and keep using Claude from your phone. 👀"
