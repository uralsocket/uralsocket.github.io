"""Commands for alloader."""
import argparse
from pathlib import Path
import re
import runpy
import subprocess
import sys
from urllib.parse import urlsplit

from clipboard_links import clipboard_links


def show_help(args):
    if args and args[0] in {"getfiles", "ytmp4"}:
        return main(args[0], ["--help"])
    print("""alloader — команды загрузки для macOS

  ytmp4                    Скачать видео из буфера обмена в MP4
  getfiles                 Скачать файлы по ссылкам из буфера обмена
  help                     Показать эту справку

Видео
  ytmp4 'ССЫЛКА'           Передать видео напрямую
  ytmp4 --safari           Использовать сессию Safari
  ytmp4 --help             Показать параметры ytmp4

Файлы
  getfiles 'ССЫЛКА'        Скачать файл или публичную папку
  getfiles --list           Показать содержимое без скачивания
  getfiles --to 'ПАПКА'     Выбрать папку для этой загрузки
  getfiles config 'ПАПКА'   Запомнить папку для видео и файлов
  getfiles status           Показать очередь
  getfiles retry [ID]       Продолжить незавершённую загрузку
  getfiles --help           Показать параметры getfiles

Скопируй ссылки, текст документа или файл в Finder и запусти нужную команду.
Папку для обеих команд можно задать при установке или через getfiles config.""")
    return 0


def video_url(link):
    address = urlsplit(link)
    host, path = address.hostname, address.path
    if host in {"www.youtube.com", "m.youtube.com", "youtube.com", "youtu.be"}:
        return host == "youtu.be" or path == "/watch" or path.startswith(("/shorts/", "/live/"))
    if host in {"www.instagram.com", "m.instagram.com", "instagram.com"}:
        return path.startswith(("/reel/", "/reels/", "/p/", "/tv/"))
    if host in {"vm.tiktok.com", "vt.tiktok.com"}:
        return bool(path.strip("/"))
    if host in {"www.tiktok.com", "m.tiktok.com", "tiktok.com"}:
        return path.startswith("/t/") or bool(re.match(r"/@[^/]+/video/[0-9]+", path))
    if host and re.fullmatch(r"(?:(?:www|m)\.)?(?:vkvideo\.ru|vk\.(?:com|ru))", host):
        return bool(re.match(r"/(?:video|clip)-?[0-9]+_[0-9]+", path))
    if host == "rutube.ru":
        return bool(re.fullmatch(r"/(?:video(?:/private)?|(?:play/)?embed)/[0-9a-z]{32}/?", path))
    return False


def ytmp4(args):
    parser = argparse.ArgumentParser(prog="ytmp4", description="Скачать видео в MP4 в выбранную папку.",
                                     epilog="Без аргументов принимает ссылки YouTube, Instagram, TikTok, VK Видео и Rutube из буфера.")
    parser.add_argument("--safari", action="store_true", help="использовать сессию Safari")
    parser.add_argument("links", metavar="ССЫЛКА", nargs="*")
    options = parser.parse_args(args)
    links = options.links
    if not links:
        links = [link for link in clipboard_links() if video_url(link)]
    links = list(dict.fromkeys(links))
    if not links:
        parser.error("Скопируй ссылки на видео, текст или файл с такими ссылками.")
    from getfiles import DEFAULT, STATE, Failure, destination, read_json
    output = Path(read_json(STATE / "config.json", {"root": DEFAULT})["root"]).expanduser()
    try:
        destination(output)
    except (Failure, OSError) as error:
        parser.error(str(error))
    cookies = ["--cookies-from-browser", "safari"] if options.safari else []
    return subprocess.call(["yt-dlp", "--no-playlist", *cookies,
                            "-P", str(output), "--merge-output-format", "mp4",
                            "--remux-video", "mp4", "--", *links])


def main(command, args):
    if command == "help":
        return show_help(args)
    if command == "ytmp4":
        return ytmp4(args)
    if command == "getfiles":
        sys.argv = ["getfiles", *args]
        runpy.run_path(str(Path(__file__).with_name("getfiles.py")), run_name="__main__")
        return 0
    raise SystemExit(f"Неизвестная команда: {command}")
