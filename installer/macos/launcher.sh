#!/bin/sh
# What macOS runs when the owner opens KodeBots.app: the launcher, with the Node.js that came inside the app.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 1
app="$here/../Resources/app"
# This package is for Macs with an Apple chip. On an Intel Mac the program inside cannot start, and the owner is told why.
if [ "$(uname -m)" != arm64 ]; then
  osascript -e 'display alert "KodeBots" message "This version of KodeBots is for Macs with an Apple chip (M1 or newer). On this Mac, run KodeBots from the source code: see the README on GitHub." as critical' >/dev/null 2>&1
  exit 1
fi
exec "$app/runtime/node" "$app/bin/kodebots.mjs" --from-icon "$@"
