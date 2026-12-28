#!/bin/sh
# Installs KodeBots for this user only, with no administrator: the app goes to
# ~/.local/share/kodebots-app, an entry goes to the applications menu and the command
# `kodebots` to ~/.local/bin. Your bots, notes and history live in ~/.kodebots and are not
# touched. To install somewhere else: KODEBOTS_INSTALL_DIR=/some/folder ./install.sh
set -eu

case "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" in
  pt*) L=pt ;;
  es*) L=es ;;
  *) L=en ;;
esac
say() { # say <english> <spanish> <portuguese>
  case "$L" in pt) printf '%s\n' "$3" ;; es) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac
}

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
data="${XDG_DATA_HOME:-$HOME/.local/share}"
dest="${KODEBOTS_INSTALL_DIR:-$data/kodebots-app}"
# "/some/folder/" and "/some/folder" are the same folder: the slashes at the end go away.
while [ "${dest%/}" != "$dest" ]; do dest="${dest%/}"; done
apps="$data/applications"
bin="$HOME/.local/bin"

if [ ! -x "$here/runtime/node" ] || [ ! -f "$here/bin/kodebots.mjs" ]; then
  say "Run install.sh from inside the folder you unpacked." "Ejecuta install.sh desde la carpeta que descomprimiste." "Rode o install.sh de dentro da pasta que você descompactou."
  exit 1
fi
# Installed by the administrator, KodeBots would land in the administrator's own folder, where the owner never finds it.
if [ "$(id -u)" = 0 ] && [ -z "${KODEBOTS_INSTALL_DIR:-}" ]; then
  say "Run install.sh as yourself, without sudo: KodeBots is installed for one user, in that user's own folder." "Ejecuta install.sh con tu usuario, sin sudo: KodeBots se instala para un usuario, en su propia carpeta." "Rode o install.sh com o seu usuário, sem sudo: o KodeBots é instalado para um usuário, na pasta dele."
  exit 1
fi
# The program that runs KodeBots is tried before anything is installed: on a system it was not made for, the icon would open nothing.
if ! "$here/runtime/node" --version >/dev/null 2>&1; then
  say "This package does not run on this computer. It needs a 64-bit Intel or AMD processor and a Linux from 2019 or newer (glibc 2.28)." "Este paquete no funciona en esta computadora. Necesita un procesador Intel o AMD de 64 bits y un Linux de 2019 o más nuevo (glibc 2.28)." "Este pacote não funciona neste computador. Ele precisa de um processador Intel ou AMD de 64 bits e de um Linux de 2019 ou mais novo (glibc 2.28)."
  exit 1
fi
case "$dest" in
  /?*) ;;
  *) say "The folder to install in must be a full path." "La carpeta de instalación debe ser una ruta completa." "A pasta de instalação precisa ser um caminho completo."; exit 1 ;;
esac
# The folder is written inside a menu entry and a small script, where these characters mean something else.
case "$dest$bin$apps" in
  *[\"\`\$\\%]* | *'
'*) say "The folder to install in has a character that cannot be used here (one of \" \` \$ \\ %). Choose another with KODEBOTS_INSTALL_DIR." "La carpeta de instalación tiene un carácter que no se puede usar aquí (uno de \" \` \$ \\ %). Elige otra con KODEBOTS_INSTALL_DIR." "A pasta de instalação tem um caractere que não pode ser usado aqui (um de \" \` \$ \\ %). Escolha outra com KODEBOTS_INSTALL_DIR."; exit 1 ;;
esac
# A folder that is already there is only replaced when it is a KodeBots this script installed.
update=no
if [ -e "$dest" ] || [ -L "$dest" ]; then
  if [ -L "$dest" ] || [ ! -d "$dest" ] || [ ! -f "$dest/.kodebots-app" ]; then
    say "There is already something else in $dest. Nothing was changed." "Ya hay otra cosa en $dest. No se cambió nada." "Já existe outra coisa em $dest. Nada foi alterado."
    exit 1
  fi
  update=yes
fi
if [ "$here" != "$dest" ]; then
  # The new copy is complete before the old one goes away, so a copy that fails leaves the old one working.
  mkdir -p -- "$(dirname -- "$dest")"
  # Made by the system with a name nobody can guess and open to this user only.
  new=$(mktemp -d "$dest.new.XXXXXX")
  trap 'rm -rf -- "$new"' EXIT
  cp -R -- "$here/." "$new/"
  chmod 755 "$new"
  : > "$new/.kodebots-app"
  chmod 755 "$new/kodebots" "$new/runtime/node" "$new/install.sh" "$new/uninstall.sh"
  rm -rf -- "$dest"
  mv -- "$new" "$dest"
  trap - EXIT
fi
# The folder as the disk names it (a home folder can be a link): what uninstall.sh will look for.
dest=$(CDPATH= cd -- "$dest" && pwd -P)
case "$dest" in
  *[\"\`\$\\%]* | *'
'*) rm -rf -- "$dest"; say "The folder to install in has a character that cannot be used here. Nothing was installed." "La carpeta de instalación tiene un carácter que no se puede usar aquí. No se instaló nada." "A pasta de instalação tem um caractere que não pode ser usado aqui. Nada foi instalado."; exit 1 ;;
esac

mkdir -p -- "$apps" "$bin"
cat > "$apps/kodebots.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=KodeBots
Exec="$dest/kodebots" --from-icon
Icon=$dest/kodebots.png
Terminal=false
Categories=Office;
DESKTOP
chmod 755 "$apps/kodebots.desktop"
cat > "$bin/kodebots" <<COMMAND
#!/bin/sh
exec "$dest/kodebots" "\$@"
COMMAND
chmod 755 "$bin/kodebots"

say "KodeBots is installed. Open it from the applications menu, or run: $bin/kodebots" \
    "KodeBots está instalado. Ábrelo desde el menú de aplicaciones o ejecuta: $bin/kodebots" \
    "O KodeBots está instalado. Abra pelo menu de aplicativos ou rode: $bin/kodebots"
if [ "$update" = yes ]; then
  say "If KodeBots was open, close it and open it again to use the new version." \
      "Si KodeBots estaba abierto, ciérralo y ábrelo de nuevo para usar la versión nueva." \
      "Se o KodeBots estava aberto, feche e abra de novo para usar a versão nova."
fi
