#!/bin/bash
# <xbar.title>Reeisawake</xbar.title>
# <xbar.desc>Shows 👀 when Reeisawake keeps your Mac awake for an AI agent.</xbar.desc>
# <xbar.author>Reema A A Awad</xbar.author>
# <xbar.author.github>wavesree</xbar.author.github>
# <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
# <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>
BIN="$HOME/.reeisawake/bin/reeisawake"
if [[ -x "$BIN" ]]; then exec /usr/bin/python3 "$BIN" menubar; fi
echo "💤"; echo "---"; echo "Reeisawake is not installed"
