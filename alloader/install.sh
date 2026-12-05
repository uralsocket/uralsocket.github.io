#!/bin/bash
set -euo pipefail

if [ "$(/usr/bin/uname -s)" != Darwin ]; then
  printf '%s\n' 'Установщик alloader предназначен для macOS.' >&2
  exit 1
fi

case "$(/usr/bin/uname -m)" in
  arm64) brew_prefix=/opt/homebrew ;;
  x86_64) brew_prefix=/usr/local ;;
  *) printf '%s\n' 'Неизвестная архитектура Mac.' >&2; exit 1 ;;
esac

if [ "$#" -gt 1 ]; then
  printf '%s\n' 'Укажи одну папку для загрузок.' >&2
  exit 1
fi
destination=${1:-"$HOME/Downloads"}
case "$destination" in
  '~/'*) destination="$HOME/${destination#\~/}" ;;
  '$HOME/'*) destination="$HOME/${destination#\$HOME/}" ;;
  /*) ;;
  *) printf '%s\n' 'Путь к папке должен начинаться с / или ~/.' >&2; exit 1 ;;
esac
if [ ! -d "$destination" ] || [ ! -w "$destination" ]; then
  printf 'Папка отсутствует или недоступна для записи: %s\n' "$destination" >&2
  exit 1
fi

base="$HOME/.local/share/gleb-downloads"
bin="$HOME/.local/bin"
tools="$base/tools"
site='https://gleb.day/alloader'
/bin/mkdir -p "$base/releases" "$bin" "$tools"
stage=$(/usr/bin/mktemp -d "$base/.stage.XXXXXXXX")
lock="$base/install.lock"
locked=0

cleanup() {
  /bin/rm -rf "$stage"
  if [ "$locked" = 1 ]; then /bin/rmdir "$lock"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if ! /bin/mkdir "$lock" 2>/dev/null; then
  printf '%s\n' 'Установщик уже запущен. Дождись завершения в другом окне.' >&2
  exit 1
fi
locked=1

if [ -e "$bin/help" ] && ! /usr/bin/grep -Fq "gleb-downloads" "$bin/help"; then
  printf 'В %s уже есть другая команда help. Установка остановлена.\n' "$bin" >&2
  exit 1
fi

fetch() {
  /usr/bin/curl -fLsS --retry 3 --connect-timeout 20 "$1" -o "$2"
}

checked_asset() {
  local filename=$1 checksum=$2
  fetch "$site/$filename?v=9d8d067070532641" "$stage/$filename"
  printf '%s  %s\n' "$checksum" "$stage/$filename" | /usr/bin/shasum -a 256 -c - >/dev/null
}

printf '%s\n' 'Проверяю файлы установки…'
checked_asset getfiles.py 6fa26b4f2f58f828db689662765afe5526a196b93e8c9abdcc41f3f1676717b4
checked_asset commands.py cdc0e3beb9e6a814260988cb0b1b9e992c41d486994d0091a7d7d099311f95c0
checked_asset clipboard_links.py cf9ff7242443e970dbf523d9754e157651181390be6c9f2826304fc1342c3850

brew="$brew_prefix/bin/brew"
if [ ! -x "$brew" ]; then
  printf '%s\n' 'Homebrew не найден. Запускаю официальный установщик…'
  fetch 'https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh' "$stage/homebrew-install.sh"
  /bin/bash "$stage/homebrew-install.sh" </dev/tty
fi
if [ ! -x "$brew" ]; then
  printf '%s\n' 'Homebrew не установлен. Заверши установку и запусти эту команду ещё раз.' >&2
  exit 1
fi

printf '%s\n' 'Устанавливаю зависимости через Homebrew…'
"$brew" install python yt-dlp ffmpeg deno aria2 gdown go
runtime_bin="$("$brew" --prefix)/bin"
export PATH="$tools:$runtime_bin:$PATH"
if [ ! -x "$tools/cmrd" ]; then
  printf '%s\n' 'Собираю загрузчик Облака Mail…'
  CGO_ENABLED=0 GOBIN="$tools" "$runtime_bin/go" install github.com/jhonroun/cmrd/cmd/cmrd@latest
fi
"$runtime_bin/python3" --version >/dev/null
"$runtime_bin/yt-dlp" --version >/dev/null
"$runtime_bin/gdown" --version >/dev/null
"$tools/cmrd" version >/dev/null
"$runtime_bin/ffmpeg" -version >/dev/null
"$runtime_bin/ffprobe" -version >/dev/null
"$runtime_bin/aria2c" --version >/dev/null
"$runtime_bin/deno" --version >/dev/null

release="$base/releases/9d8d067070532641"
if [ ! -d "$release" ]; then
  /bin/mkdir "$stage/release"
  /bin/mv "$stage/getfiles.py" "$stage/commands.py" "$stage/clipboard_links.py" "$stage/release/"
  /bin/mv "$stage/release" "$release"
fi

# The launcher is valid both as a shell script and as Python for old Native Messaging hosts.
for name in ytmp4 getfiles help; do
  {
    printf '%s\n' '#!/bin/sh' '""":"'
    printf 'exec "%s/python3" "$0" "$@"\n' "$runtime_bin"
    printf '%s\n' '":"""'
    cat <<'PYTHON'
import os
from pathlib import Path
import sys
base = Path.home() / ".local/share/gleb-downloads"
tools = base / "tools"
runtime = Path("RUNTIME_BIN")
os.environ["PATH"] = os.pathsep.join((str(tools), str(runtime), os.environ.get("PATH", "")))
sys.path.insert(0, str(base / "releases" / "RELEASE_ID"))
from commands import main
raise SystemExit(main(Path(__file__).name, sys.argv[1:]))
PYTHON
  } | /usr/bin/sed -e "s|RUNTIME_BIN|$runtime_bin|g" -e 's|RELEASE_ID|9d8d067070532641|g' > "$stage/$name"
  /bin/chmod 755 "$stage/$name"
done

"$stage/ytmp4" --help >/dev/null
"$stage/getfiles" --help >/dev/null
"$stage/getfiles" config "$destination" >/dev/null
for name in ytmp4 getfiles help; do
  /bin/mv -f "$stage/$name" "$bin/$name"
done

rc="${ZDOTDIR:-$HOME}/.zshrc"
line='export PATH="$HOME/.local/bin:$PATH"'
if ! /usr/bin/grep -Fxq "$line" "$rc" 2>/dev/null; then
  printf '\n%s\n' "$line" >> "$rc"
fi
old_marker='# ytmp4 clipboard downloader'
compatibility='unfunction ytmp4 2>/dev/null || true # gleb.day: use installed ytmp4'
case "${SHELL:-/bin/zsh}" in
  */zsh)
    if /usr/bin/grep -Fxq "$old_marker" "$rc" && ! /usr/bin/grep -Fxq "$compatibility" "$rc"; then
      printf '\n%s\n' "$compatibility" >> "$rc"
    fi ;;
esac

printf '\n%s\n\n' 'alloader установлен. Доступны три команды:'
"$bin/help" | /usr/bin/sed -n '3,5p'
printf '\nПапка загрузки: %s\n' "$destination"
