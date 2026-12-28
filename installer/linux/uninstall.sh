#!/bin/sh
# Removes the KodeBots app that install.sh put on this computer. Your bots, notes and history
# stay in ~/.kodebots: to erase them too, delete that folder yourself.
set -eu

case "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" in
  pt*) L=pt ;;
  es*) L=es ;;
  *) L=en ;;
esac
say() {
  case "$L" in pt) printf '%s\n' "$3" ;; es) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac
}

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
data="${XDG_DATA_HOME:-$HOME/.local/share}"
# Only a folder install.sh marked is removed: never the folder that was unpacked, never anything else.
if [ ! -f "$here/.kodebots-app" ] || [ ! -f "$here/bin/kodebots.mjs" ]; then
  say "This folder was not installed by install.sh. Nothing was removed." "Esta carpeta no fue instalada por install.sh. No se eliminó nada." "Esta pasta não foi instalada pelo install.sh. Nada foi removido."
  exit 1
fi
# The menu entry and the command are only removed when they are the ones that point at this copy.
for file in "$data/applications/kodebots.desktop" "$HOME/.local/bin/kodebots"; do
  if [ -f "$file" ] && grep -q -F -- "\"$here/kodebots\"" "$file"; then rm -f -- "$file"; fi
done
cd /
rm -rf -- "$here"
say "KodeBots was removed. Your bots, notes and history are still in $HOME/.kodebots." \
    "KodeBots fue eliminado. Tus bots, notas e historial siguen en $HOME/.kodebots." \
    "O KodeBots foi removido. Seus bots, notas e histórico continuam em $HOME/.kodebots."
