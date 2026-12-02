#!/usr/bin/env python3
"""GetFiles for macOS: public downloads with a persistent per-file queue."""
import argparse
import base64
from collections import deque
import ctypes
import errno
import fcntl
import hashlib
from http.client import HTTPException
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import shlex
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4
import zlib

DEFAULT = str(Path.home() / "Downloads")
STATE = Path(os.environ.get("GETFILES_STATE_DIR", Path.home() / "Library/Application Support/GetFiles"))
API = "https://cloud-api.yandex.net/v1/disk/public/resources"
YANDEX_REGIONAL_HOSTS = {"disk.yandex.kz", "disk.yandex.uz"}
WETRANSFER_ORIGIN = "https://wetransfer.com"
WETRANSFER_HOSTS = {"wetransfer.com", "www.wetransfer.com"}
RETRY_HTTP = {408, 425, 429, 500, 502, 503, 504}
DISK_ERRORS = {errno.ENOSPC, errno.EIO, errno.EROFS, errno.ENODEV, errno.EDQUOT}
MAIL_LINKS = {}
WETRANSFER_DOWNLOADS = {}
WORKER_FDS = ()


class Failure(Exception):
    pass


class Pause(Failure):
    pass


def atomic_json(path, value):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(value, stream, ensure_ascii=False, indent=2)
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def read_json(path, default):
    return json.loads(path.read_text()) if path.exists() else default


def safe_url(value):
    parts = urlsplit(value)
    if parts.scheme not in {"http", "https"} or not parts.hostname or parts.username or parts.password:
        raise Failure("Нужна HTTP(S)-ссылка без логина или пароля в URL.")
    if any(character.isspace() or ord(character) < 32 for character in value):
        raise Failure("В URL есть пробел или управляющий символ.")
    return value


def clean_error(error):
    if isinstance(error, HTTPError):
        return f"HTTP {error.code}"
    return re.sub(r"https?://[^\s\x1b]+", "[ссылка]", str(error)).strip()[:600]


def safe_path(value):
    if not isinstance(value, str) or not value or "\\" in value:
        raise Failure("Недопустимое имя файла.")
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in {"", ".", ".."} for part in value.split("/")):
        raise Failure("Недопустимый путь файла.")
    if any(ord(character) < 32 or ord(character) == 127 for character in value):
        raise Failure("В имени файла есть управляющий символ.")
    return path


def tool(name):
    for candidate in (shutil.which(name), str(Path.home() / ".local/share/gleb-downloads/tools" / name),
                      f"/opt/homebrew/bin/{name}", f"/usr/local/bin/{name}", str(Path.home() / ".local/bin" / name)):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    if name == "cmrd":
        raise Failure("Для Облака Mail нужен cmrd из github.com/jhonroun/cmrd.")
    raise Failure(f"Не найден {name}. Повтори установку команд с gleb.day/ytmp4/.")


def destination(path):
    if path.parts[:2] == ("/", "Volumes") and len(path.parts) > 2:
        mount = Path("/Volumes") / path.parts[2]
        if not os.path.ismount(mount):
            raise Pause(f"Том {mount} отключён.")
    if not path.is_dir() or not os.access(path, os.W_OK):
        raise Pause(f"Папка отсутствует или недоступна для записи: {path}")


def inside(root, relative):
    path = root.joinpath(*safe_path(relative).parts)
    if not path.resolve().is_relative_to(root.resolve()):
        raise Failure("Путь выходит за пределы папки загрузки.")
    return path


def no_replace(source, target):
    if sys.platform == "darwin":
        rename = ctypes.CDLL(None, use_errno=True).renamex_np
        rename.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint)
        if rename(os.fsencode(source), os.fsencode(target), 0x00000004) != 0:
            code = ctypes.get_errno()
            raise OSError(code, os.strerror(code), str(target))
    else:
        os.link(source, target)
        source.unlink()


def request(url, headers=None, data=None):
    extras = {"User-Agent": "GetFiles/1.0", "Accept-Encoding": "identity"}
    extras.update(headers or {})
    remote = Request(safe_url(url), data=data, headers=extras)
    for name in ("Authorization", "Shared-Link-Token"):
        if name in extras:
            remote.remove_header(name.capitalize())
            remote.add_unredirected_header(name, extras[name])
    result = urlopen(remote, timeout=30)
    safe_url(result.geturl())
    return result


def get_json(url, params):
    with request(url + "?" + urlencode(params)) as response:
        return json.load(response)


def number(value):
    return int(value) if value is not None and str(value).isdigit() else None


def file_response(response):
    if response.headers.get_content_type() in {"text/html", "application/xhtml+xml"}:
        if response.headers.get_content_disposition() != "attachment":
            raise Failure("Ссылка ведёт на HTML-страницу. Нужна прямая ссылка на файл.")


def probe(url, extra=None, body=None):
    try:
        headers = {**(extra or {}), "Range": "bytes=0-0"}
        response = request(url, headers, body) if extra or body else request(url, headers)
    except HTTPError as error:
        if error.code != 416 or error.headers.get("Content-Range") != "bytes */0":
            raise
        error.close()
        response = request(url, extra, body) if extra or body else request(url)
    with response:
        file_response(response)
        content_range = response.headers.get("Content-Range", "")
        match = re.fullmatch(r"bytes 0-0/(\d+)", content_range)
        if response.status == 206 and not match:
            raise Failure("Сервер вернул некорректный Content-Range.")
        name = response.headers.get_filename() or unquote(urlsplit(response.geturl()).path.rsplit("/", 1)[-1])
        etag = response.headers.get("ETag")
        return {
            "name": name or "download",
            "size": int(match[1]) if match else number(response.headers.get("Content-Length")),
            "range": bool(match),
            "etag": etag if etag and not etag.startswith("W/") else None,
            "modified": response.headers.get("Last-Modified"),
        }


def item(path, **fields):
    relative = safe_path(path)
    if relative.parts[0].casefold() == ".getfiles-partials":
        raise Failure("Имя файла занято служебной папкой GetFiles.")
    return {"path": str(relative), "state": "pending", **fields}


def yandex_items(link):
    def children(metadata, prefix):
        kind = metadata.get("type")
        if kind == "file":
            yield item(str(prefix), remote=metadata["path"], size=metadata.get("size"),
                       sha256=metadata.get("sha256"), md5=metadata.get("md5"))
            return
        if kind != "dir":
            raise Failure("Яндекс Диск вернул неизвестный тип ресурса.")
        offset = 0
        while True:
            page = get_json(API, {"public_key": link, "path": metadata["path"], "limit": 100, "offset": offset})
            embedded = page["_embedded"]
            entries = embedded["items"]
            if not entries:
                if offset < embedded["total"]:
                    raise Failure("Яндекс вернул неполный список файлов.")
                break
            for child in entries:
                name = safe_path(child["name"])
                if len(name.parts) != 1:
                    raise Failure("Яндекс вернул некорректное имя файла.")
                yield from children(child, prefix / name)
            offset += len(entries)
            if offset >= embedded["total"]:
                break

    metadata = get_json(API, {"public_key": link})
    return list(children(metadata, safe_path(metadata["name"])))


def google_items(link):
    result = subprocess.run([tool("gdown"), "--no-cookies", "--quiet", "--timeout", "30", "--json", link],
                            capture_output=True, text=True, timeout=600)
    if result.returncode:
        raise Failure(clean_error(result.stderr or "Google Drive не выдал список файлов."))
    rows = json.loads(result.stdout)
    if not isinstance(rows, list):
        raise Failure("Неизвестный формат вывода gdown. Нужен gdown 6.5 или новее.")
    return [item(row["path"], remote=safe_url(row["url"])) for row in rows]


def mail_items(link):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8") as links:
        links.write(link + "\n")
        links.flush()
        result = subprocess.run([tool("cmrd"), "resolve", "--links", links.name, "--json"],
                                capture_output=True, text=True, timeout=600)
    if result.returncode:
        raise Failure(clean_error(result.stderr or "Облако Mail не выдало список файлов."))
    rows = json.loads(result.stdout)
    if not isinstance(rows, list):
        raise Failure("Неизвестный формат вывода cmrd.")
    resolved = []
    for row in rows:
        fields = {name.lower(): value for name, value in row.items()}
        resolved.append((item(fields["output"], size=number(fields.get("size"))), safe_url(fields["url"])))
    MAIL_LINKS[link] = (time.monotonic(), {entry["path"]: url for entry, url in resolved})
    return [entry for entry, _ in resolved]


def mail_url(link, path):
    cached_at, urls = MAIL_LINKS.get(link, (-float("inf"), {}))
    if time.monotonic() - cached_at > 300 or path not in urls:
        mail_items(link)
        _, urls = MAIL_LINKS[link]
    if path not in urls:
        raise Failure("Файл больше не виден в публичной папке Mail.")
    return urls[path]


SBER_API = "https://apigw.sberdisk.ru/share/link"
JOTTA_ORIGIN = "https://grpc.jotta.cloud"
JOTTA_SHARE = "/no.jotta.openapi.sharing.v2.PublicSharingService/LookupShare"
JOTTA_PATH = "/no.jotta.openapi.file.v2.FileService/GetPath"
JOTTA_DOWNLOAD = "/no.jotta.openapi.content.v2.ContentLocatorService/PrepareDownload"
JOTTA_GRANTS = {}


def share_token(link):
    parts = urlsplit(link).path.strip("/").split("/")
    if len(parts) < 2 or parts[0] != "s" or not re.fullmatch(r"[A-Za-z0-9_-]{5,128}", parts[1]):
        raise Failure("Нужна публичная ссылка на файл или папку.")
    return parts[1]


def named_child(value):
    name = safe_path(value)
    if len(name.parts) != 1:
        raise Failure("Облако вернуло некорректное имя файла.")
    return name


def sber_items(link):
    token = share_token(link)
    headers = {"Origin": "https://files.sberdisk.ru", "Referer": "https://files.sberdisk.ru/",
               "Language": "ru", "Platform": "web", "Timezone": "UTC"}
    with request(f"{SBER_API}/{token}", headers) as response:
        share = json.load(response)
    if share.get("expired"):
        raise Failure("Срок действия ссылки СберДиска истёк.")
    if share.get("isPasswordSet"):
        raise Failure("Публичная ссылка СберДиска защищена паролем.")
    if "Download" not in (share.get("mode") or ""):
        raise Failure("Владелец ссылки СберДиска не разрешил скачивание.")
    headers["Shared-Link-Token"] = token

    def get_page(page, parent=None):
        params = {"count": 50, "page": page, "token": token, "sort": "date", "direction": "desc"}
        if parent is not None:
            params["folderId"] = parent
        with request(f"{SBER_API}/view?{urlencode(params)}", headers) as response:
            return json.load(response)

    def download(entry, path):
        url = safe_url(entry["downloadUrl"])
        host = urlsplit(url).hostname
        if host != "download.sberdisk.ru" or urlsplit(url).scheme != "https":
            raise Failure("СберДиск вернул незнакомый адрес файла.")
        separator = "&" if urlsplit(url).query else "?"
        url += separator + urlencode({"token": token, "filename": entry["name"]})
        return item(str(path), size=number(entry.get("bytes")), remote=url)

    def walk(first, parent, path):
        page = 1
        payload = first
        while True:
            for child in payload["data"]:
                nested = path / named_child(child["name"])
                if child["isFolder"]:
                    ref = child["id"]
                    if ref in visited:
                        raise Failure("СберДиск повторно вернул ту же папку.")
                    visited.add(ref)
                    listing = get_page(1, ref)
                    if str(listing["file"]["id"]) != str(ref):
                        raise Failure(f"СберДиск не открыл вложенную папку {nested}.")
                    yield from walk(listing, ref, nested)
                else:
                    yield download(child, nested)
            if page >= int(payload["meta"]["last_page"]):
                break
            page += 1
            payload = get_page(page, parent)

    first = get_page(1)
    root = first["file"]
    name = named_child(root["name"])
    if not root["isFolder"]:
        return [download(root, name)]
    visited = {root["id"]}
    return list(walk(first, None, name))


def varint(value):
    buffer = bytearray()
    while value > 127:
        buffer.append((value & 127) | 128)
        value >>= 7
    buffer.append(value)
    return bytes(buffer)


def protobuf(number, value):
    if isinstance(value, int):
        return varint(number << 3) + varint(value)
    if isinstance(value, str):
        value = value.encode()
    return varint((number << 3) | 2) + varint(len(value)) + value


def protobuf_fields(data):
    def take():
        nonlocal offset
        value = 0
        for shift in range(0, 70, 7):
            if offset >= len(data):
                raise Failure("Jottacloud вернул неполное сообщение.")
            byte = data[offset]
            offset += 1
            value |= (byte & 127) << shift
            if byte < 128:
                return value
        raise Failure("Некорректное целое в ответе Jottacloud.")

    result = {}
    offset = 0
    while offset < len(data):
        number, wire = divmod(take(), 8)
        if wire == 0:
            value = take()
        elif wire in (1, 2, 5):
            size = take() if wire == 2 else {1: 8, 5: 4}[wire]
            if offset + size > len(data):
                raise Failure("Jottacloud вернул неполное сообщение.")
            value = data[offset:offset + size]
            offset += size
        else:
            raise Failure("Jottacloud вернул неизвестный формат сообщения.")
        result.setdefault(number, []).append(value)
    return result


def grpc_message(data, textual=False):
    if textual:
        encoded = b"".join(data.split())
        data = b"".join(base64.b64decode(encoded[i:i+4]) for i in range(0, len(encoded), 4))
    offset = 0
    message = None
    trailers = b""
    while offset + 5 <= len(data):
        flag, size = struct.unpack_from(">BI", data, offset)
        offset += 5
        frame = data[offset:offset+size]
        offset += size
        if len(frame) != size:
            raise Failure("Jottacloud вернул неполный ответ.")
        if flag == 0:
            message = frame
        elif flag == 128:
            trailers = frame
        else:
            raise Failure("Неизвестный тип ответа Jottacloud.")
    status = re.search(rb"(?:^|\n)grpc-status:\s*([0-9]+)", trailers)
    if status and status[1] != b"0":
        raise Failure(f"Jottacloud отклонил запрос (gRPC {status[1].decode()}).")
    if message is None:
        raise Failure("Jottacloud не вернул данные.")
    return protobuf_fields(message)


def jotta_rpc(endpoint, payload, grant=None, textual=False):
    content = "application/grpc-web-text" if textual else "application/grpc-web+proto"
    headers = {"Content-Type": content, "Accept": content, "X-Grpc-Web": "1",
               "Origin": "https://jottacloud.com", "Grpc-Timeout": "20000m",
               "X-User-Agent": "grpc-web-javascript/0.1", "X-Id": uuid4().hex[:20]}
    if grant:
        headers["Authorization"] = f"Bearer {grant}"
    frame = struct.pack(">BI", 0, len(payload)) + payload
    with request(JOTTA_ORIGIN + endpoint, headers, base64.b64encode(frame) if textual else frame) as response:
        data = response.read(8 * 1024**2 + 1)
        if len(data) > 8 * 1024**2:
            raise Failure("Ответ Jottacloud слишком большой.")
        return grpc_message(data, "grpc-web-text" in response.headers.get("Content-Type", ""))


def field(fields, index, default=None):
    return fields.get(index, [default])[0]


def jotta_grant(link, renew=False):
    token = share_token(link)
    expiration, cached = JOTTA_GRANTS.get(token, (0, None))
    if not renew and time.monotonic() < expiration:
        return cached
    lookup = jotta_rpc(JOTTA_SHARE, protobuf(1, token))
    share = protobuf_fields(field(lookup, 2, b""))
    access = protobuf_fields(field(share, 1, b""))
    grant = field(access, 1, b"").decode()
    if not grant:
        raise Failure("Jottacloud не выдал доступ по публичной ссылке.")
    JOTTA_GRANTS[token] = (time.monotonic() + 900, grant)
    return grant


def jotta_items(link):
    grant = jotta_grant(link)
    visited = set()

    def walk(path, prefix):
        if path in visited:
            raise Failure("Jottacloud повторно вернул тот же каталог.")
        visited.add(path)
        page_token = b""
        first = True
        while True:
            payload = protobuf(1, path) + protobuf(2, 1) + protobuf(3, 200) + protobuf(4, 1)
            if page_token:
                payload += protobuf(5, page_token)
            listing = jotta_rpc(JOTTA_PATH, payload, grant, textual=True)
            current = protobuf_fields(field(listing, 1, b""))
            if not current:
                raise Failure("Jottacloud не вернул метаданные файла.")
            name = field(current, 2, b"").decode()
            if first:
                if field(current, 3) == 1 and field(current, 21):
                    yield entry(current, prefix / named_child(name))
                    break
                if name and name != "/":
                    prefix /= named_child(name)
                first = False
            for raw in listing.get(2, []):
                child = protobuf_fields(raw)
                child_name = named_child(field(child, 2, b"").decode())
                if field(child, 3) == 1 and field(child, 21):
                    yield entry(child, prefix / child_name)
                else:
                    subpath = field(child, 1, b"").decode()
                    if not subpath or subpath == path:
                        raise Failure("Jottacloud вернул некорректный путь подкаталога.")
                    yield from walk(subpath, prefix)
            next_token = field(listing, 3, b"")
            if not next_token:
                break
            if not isinstance(next_token, bytes) or next_token == page_token:
                raise Failure("Не удалось получить все страницы каталога Jottacloud.")
            page_token = next_token

    def entry(metadata, path):
        checksum = field(metadata, 8, b"").decode()
        return item(str(path), remote=field(metadata, 21).decode(), size=number(field(metadata, 7)),
                    md5=checksum if re.fullmatch("[a-fA-F0-9]{32}", checksum) else None)

    return list(walk("/", PurePosixPath()))


def jotta_download(link, entry):
    grant = jotta_grant(link)
    source = protobuf(2, entry["remote"])
    payload = protobuf(1, source) + protobuf(2, PurePosixPath(entry["path"]).name)
    response = jotta_rpc(JOTTA_DOWNLOAD, payload, grant)
    metadata = protobuf_fields(field(response, 1, b""))
    url = safe_url(field(metadata, 1, b"").decode())
    if urlsplit(url).scheme != "https" or not urlsplit(url).hostname.endswith(".jotta.cloud"):
        raise Failure("Jottacloud вернул незнакомый адрес загрузки.")
    if entry.get("size") is not None and field(metadata, 2) != entry["size"]:
        raise Failure("Размер файла Jottacloud изменился.")
    form = urlencode({"access_token": grant}).encode()
    return url, {"Content-Type": "application/x-www-form-urlencoded"}, form


def wetransfer_download(link):
    share = urlsplit(link)
    if share.hostname == "we.tl":
        with request(share._replace(scheme="https", netloc="we.tl", fragment="").geturl()) as response:
            share = urlsplit(response.geturl())
    match = re.fullmatch(
        r"/downloads/([a-zA-Z0-9_-]+)/(?:([a-zA-Z0-9_-]+)/)?([a-zA-Z0-9_-]+)/?",
        share.path,
    )
    if share.hostname not in WETRANSFER_HOSTS or not match:
        raise Failure("WeTransfer: нужна ссылка на передачу формата we.tl или wetransfer.com/downloads/…")
    transfer_id, recipient_id, security_hash = match.groups()
    payload = {"intent": "entire_transfer", "security_hash": security_hash}
    if recipient_id:
        payload["recipient_id"] = recipient_id
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Origin": WETRANSFER_ORIGIN,
        "X-Requested-With": "XMLHttpRequest",
    }
    try:
        with request(f"{WETRANSFER_ORIGIN}/api/v4/transfers/{transfer_id}/download",
                     headers, json.dumps(payload).encode()) as response:
            if response.headers.get_content_type() != "application/json":
                raise Failure("WeTransfer вернул страницу вместо ссылки на скачивание. Проверь передачу в браузере.")
            result = json.load(response)
    except HTTPError as error:
        if error.code in {404, 410}:
            error.close()
            raise Failure("WeTransfer: передача не найдена или срок ссылки истёк.") from None
        if error.code in {401, 403, 422}:
            error.close()
            raise Failure("WeTransfer: скачивание недоступно. Проверь в браузере, нужен ли пароль или вход в аккаунт.") from None
        raise
    direct = result.get("direct_link") if isinstance(result, dict) else None
    if not isinstance(direct, str) or not direct.startswith("https://"):
        raise Failure("WeTransfer не выдал ссылку на скачивание. Проверь доступ к передаче в браузере.")
    return safe_url(direct)


def wetransfer_items(link):
    url = wetransfer_download(link)
    meta = probe(url)
    entry = item(meta.pop("name"), **meta)
    WETRANSFER_DOWNLOADS[link] = (url, meta)
    return [entry]


def provider(link):
    share = urlsplit(link)
    host = share.hostname.lower()
    if host in {"drive.google.com", "docs.google.com", "drive.usercontent.google.com"}:
        return "google"
    if host in YANDEX_REGIONAL_HOSTS or host in {"disk.yandex.ru", "disk.yandex.com", "disk.360.yandex.ru", "yadi.sk"}:
        return "yandex"
    if host == "cloud.mail.ru" and urlsplit(link).path.startswith("/public/"):
        return "mail"
    if host in {"jottacloud.com", "www.jottacloud.com"} and urlsplit(link).path.startswith("/s/"):
        return "jotta"
    if (host == "sberdisk.ru" or host.endswith(".sberdisk.ru")) and urlsplit(link).path.startswith("/s/"):
        return "sber"
    if host == "we.tl" or (host in WETRANSFER_HOSTS and share.path.startswith("/downloads/")):
        return "wetransfer"
    return "http"


def list_items(job):
    link = job["url"]
    kind = job["provider"]
    if kind == "google":
        files = google_items(link)
    elif kind == "yandex":
        files = yandex_items(link)
    elif kind == "mail":
        files = mail_items(link)
    elif kind == "jotta":
        files = jotta_items(link)
    elif kind == "sber":
        files = sber_items(link)
    elif kind == "wetransfer":
        files = wetransfer_items(link)
    else:
        meta = probe(link)
        files = [item(meta.pop("name"), **meta)]
    if not files:
        raise Failure("По ссылке нет доступных файлов.")
    seen = set()
    for file in files:
        name = unicodedata.normalize("NFC", file["path"]).casefold()
        parts = PurePosixPath(name)
        if name in seen or any(str(parent) in seen for parent in parts.parents):
            raise Failure(f"Имена файлов конфликтуют: {file['path']}")
        seen.add(name)
    if any(str(parent) in seen for name in seen for parent in PurePosixPath(name).parents):
        raise Failure("Имя файла совпадает с именем папки.")
    return files


def same_resource(previous, current):
    for field in ("etag", "modified", "size"):
        if previous.get(field) is not None and previous[field] != current.get(field):
            raise Failure("Файл по ссылке изменился. Сохрани его отдельной загрузкой.")


UNITS = {"B": 1, "KB": 1000, "MB": 1000**2, "GB": 1000**3, "TB": 1000**4,
         "KiB": 1024, "MiB": 1024**2, "GiB": 1024**3, "TiB": 1024**4}
QUANTITY = r"([0-9]+(?:\.[0-9]+)?)\s*([kKMGT](?:i?B)?|B)?"
ARIA_PROGRESS = re.compile(r"\[#\w+\s+" + QUANTITY + r"/" + QUANTITY + r"\([\d.]+%\).*?\bDL:" + QUANTITY)
GDOWN_PROGRESS = re.compile(r"\|\s*" + QUANTITY + r"/" + QUANTITY + r"\s*\[")
GDOWN_UNKNOWN = re.compile(r"^\s*" + QUANTITY + r"\s*\[")
GDOWN_SPEED = re.compile(QUANTITY + r"/s\]")


def quantity(value, unit):
    if unit and unit != "B" and not unit.endswith("B"):
        unit += "B"
    if unit == "kB":
        unit = "KB"
    return float(value) * UNITS.get(unit, 1)


def readable_bytes(value):
    for unit, factor in reversed(tuple(UNITS.items())):
        if unit in {"KB", "MB", "GB", "TB"}:
            continue
        if value >= factor or unit == "B":
            return f"{value / factor:.1f} {unit}" if unit != "B" else f"{value:.0f} B"


class TransferProgress:
    def __init__(self, done, total, path, stream=None):
        self.done = done
        self.total = total
        self.path = path
        self.stream = stream or sys.stderr
        self.interactive = self.stream.isatty() and os.environ.get("TERM") != "dumb"
        self.stopped = threading.Event()
        self.lock = threading.Lock()
        self.stage_text = "подготовка"
        self.bytes_done = 0
        self.bytes_total = None
        self.rate = None
        self.last_update = 0
        self.samples = deque()
        self.thread = None

    def __enter__(self):
        if self.interactive:
            self.thread = threading.Thread(target=self.animate, daemon=True)
            self.thread.start()
        else:
            print(f"[{self.done}/{self.total}] → {self.path}", file=self.stream, flush=True)
        return self

    def __exit__(self, *_):
        self.stopped.set()
        if self.thread:
            self.thread.join()
            self.stream.write("\r\x1b[2K")
            self.stream.flush()

    def stage(self, name):
        with self.lock:
            self.stage_text = name
            self.bytes_done = 0
            self.bytes_total = None
            self.rate = None
            self.last_update = 0
            self.samples.clear()

    def update(self, current, total=None, rate=None):
        now = time.monotonic()
        with self.lock:
            if self.stage_text != "загрузка" or current < self.bytes_done:
                self.samples.clear()
                self.rate = None
            self.stage_text = "загрузка"
            self.bytes_done = current
            self.bytes_total = total
            self.last_update = now
            if not self.samples or now - self.samples[-1][0] >= 0.2:
                self.samples.append((now, current))
            while len(self.samples) > 1 and now - self.samples[0][0] > 3:
                self.samples.popleft()
            if rate is not None:
                self.rate = rate
            elif len(self.samples) > 1 and now - self.samples[0][0] >= 0.2:
                self.rate = max(0, (current - self.samples[0][1]) / (now - self.samples[0][0]))

    def line(self, tick, width):
        spinner = "|/-\\"[tick % 4]
        with self.lock:
            prefix = f"[{self.done}/{self.total}] {spinner} "
            if self.stage_text != "загрузка":
                return f"{prefix}{self.stage_text} · {self.path}"[:width]
            size = readable_bytes(self.bytes_done)
            rate = self.rate if time.monotonic() - self.last_update < 3 else 0
            speed = readable_bytes(rate) + "/s" if rate is not None else "—"
            if self.bytes_total:
                ratio = min(1, self.bytes_done / self.bytes_total)
                size += f"/{readable_bytes(self.bytes_total)}"
                if width >= 80:
                    filled = int(ratio * 16)
                    prefix += "[" + "#" * filled + "-" * (16 - filled) + "] "
                prefix += f"{ratio:6.1%} "
            return f"{prefix}{speed} · {size} · {self.path}"[:width]

    def animate(self):
        tick = 0
        while not self.stopped.is_set():
            try:
                width = max(1, os.get_terminal_size(self.stream.fileno()).columns - 1)
            except (OSError, ValueError):
                width = 79
            self.stream.write("\r\x1b[2K" + self.line(tick, width))
            self.stream.flush()
            tick += 1
            self.stopped.wait(0.12)


def worker_progress(line, engine, progress):
    if engine == "aria2":
        match = ARIA_PROGRESS.search(line)
        if not match:
            return False
        current = quantity(*match.group(1, 2))
        total = quantity(*match.group(3, 4))
        rate = quantity(*match.group(5, 6))
    else:
        match = GDOWN_PROGRESS.search(line)
        if match:
            current = quantity(*match.group(1, 2))
            total = quantity(*match.group(3, 4))
        else:
            match = GDOWN_UNKNOWN.search(line)
            if not match:
                return False
            current = quantity(*match.group(1, 2))
            total = None
        speed = GDOWN_SPEED.search(line)
        rate = quantity(*speed.groups()) if speed else None
    progress.update(current, total, rate)
    return True


def run_transfer_worker(command, engine, progress):
    diagnostics = deque(maxlen=12)

    def consume(data):
        line = data.decode("utf-8", errors="replace").strip()
        if line and not worker_progress(line, engine, progress):
            diagnostics.append(line)

    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          pass_fds=WORKER_FDS) as worker:
        pending = b""
        try:
            while chunk := worker.stdout.read1(65536):
                lines = re.split(rb"[\r\n]", pending + chunk)
                pending = lines.pop()[-8192:]
                for line in lines:
                    consume(line)
            consume(pending)
            return worker.wait(), "\n".join(diagnostics)
        except BaseException:
            if worker.poll() is None:
                worker.terminate()
                try:
                    worker.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    worker.kill()
            raise


def copy_http(url, part, meta, progress, extra=None, body=None):
    have = part.stat().st_size if part.exists() else 0
    token = meta.get("etag") or meta.get("modified")
    if have and not (meta.get("range") and (token or meta.get("sha256") or meta.get("md5"))):
        have = 0
    if meta.get("size") is not None and have >= meta["size"]:
        have = 0
    headers = dict(extra or {})
    if have:
        headers["Range"] = f"bytes={have}-"
        if token:
            headers["If-Range"] = token
    elif meta.get("etag"):
        headers["If-Match"] = meta["etag"]

    remote = request(url, headers, body) if extra or body else request(url, headers)
    with remote as response:
        file_response(response)
        if have and response.status != 206:
            if token and (response.headers.get("ETag") if meta.get("etag") else response.headers.get("Last-Modified")) != token:
                raise Failure("Файл изменился при возобновлении.")
            have = 0
        if response.status == 206:
            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
            if not match or int(match[1]) != have or int(match[2])+1 != int(match[3]):
                raise Failure("Сервер не вернул запрошенный диапазон.")
            total = int(match[3])
        else:
            total = number(response.headers.get("Content-Length"))
        if meta.get("size") is not None and total is not None and meta["size"] != total:
            raise Failure("Размер файла изменился при загрузке.")
        total = total if total is not None else meta.get("size")
        progress.update(have, total)
        with part.open("ab" if have else "wb") as stream:
            while data := response.read1(1024 * 1024):
                stream.write(data)
                have += len(data)
                progress.update(have, total)
            stream.flush()
            os.fsync(stream.fileno())
    if total is not None and have != total:
        raise URLError("Передача оборвалась до получения всех байтов.")


def transfer_http(url, part, entry, save, progress, extra=None, body=None, meta=None):
    if meta is None:
        meta = probe(url, extra, body)
    if entry.get("size") is not None and meta.get("size") is not None and meta["size"] != entry["size"]:
        raise Failure("Сервер вернул файл другого размера.")
    meta.update({key: entry[key] for key in ("sha256", "md5") if entry.get(key)})
    if not (meta.get("sha256") or meta.get("md5")):
        same_resource(entry, meta)
        if any(entry.get(key) != meta[key] for key in ("etag", "modified", "size")):
            entry.update({key: meta[key] for key in ("etag", "modified", "size")})
            save()
    if part.exists() and part.stat().st_size == entry.get("size") and not part.with_name(part.name + ".aria2").exists():
        if entry.get("sha256") or entry.get("md5"):
            return
    checksum = meta.get("sha256") or meta.get("md5")
    use_aria = not (extra or body) and bool(meta["range"] and (meta["etag"] or checksum) and (meta["size"] or 0) >= 32 * 1024**2)
    try:
        aria = tool("aria2c") if use_aria else None
    except Failure:
        aria = None
    sidecar = part.with_name(part.name + ".aria2")
    if sidecar.exists() and not aria:
        raise Failure("Для продолжения этой части нужна aria2 или прежняя поддержка Range.")
    if not aria:
        copy_http(url, part, meta, progress, extra, body)
        return
    command = [aria, "--no-conf", "--continue=true", "--always-resume=true", "--max-tries=1",
               "--file-allocation=none", "--auto-file-renaming=false", "--allow-overwrite=false",
               "--auto-save-interval=1",
               "--max-connection-per-server=4", "--split=4", "--min-split-size=16M",
               "--connect-timeout=15", "--timeout=30",
               "--dir", str(part.parent), "--out", part.name, "--"]
    if meta["etag"]:
        command.insert(-1, "--header=If-Match: " + meta["etag"])
    if checksum:
        algorithm = "sha-256" if meta.get("sha256") else "md5"
        command.insert(-1, "--checksum=" + algorithm + "=" + checksum)
    if part.exists() and not sidecar.exists() and part.stat().st_size >= meta["size"]:
        copy_http(url, part, meta, progress, extra, body)
        return
    command[-1:-1] = ["--show-console-readout=true", "--summary-interval=0", "--enable-color=false",
                      "--human-readable=false", "--truncate-console-readout=false"]
    code, details = run_transfer_worker([*command, url], "aria2", progress)
    if code == 9:
        raise Pause("Недостаточно места на диске по отчёту aria2.")
    if code:
        raise URLError(f"aria2, код {code}: {clean_error(details)[-350:]}")


def verify(part, entry):
    size = part.stat().st_size
    if entry.get("size") is not None and size != entry["size"]:
        raise Failure(f"Размер файла не совпал: {size} вместо {entry['size']} байт.")
    algo = "sha256" if entry.get("sha256") else "md5"
    if entry.get(algo):
        digest = hashlib.new(algo, usedforsecurity=False)
        with part.open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
        if digest.hexdigest() != entry[algo].lower():
            part.unlink()
            raise Failure("Контрольная сумма не совпала. Повтори загрузку через getfiles retry.")
    with part.open("rb") as stream:
        os.fsync(stream.fileno())
    return size


def transfer(job, entry, part, save, progress):
    kind = job["provider"]
    if kind == "google":
        code, details = run_transfer_worker(
            [tool("gdown"), "--no-cookies", "--continue", "--retries", "3",
             "--timeout", "30", "-O", str(part), entry["remote"]], "gdown", progress)
        if code and ("No space left on device" in details or "[Errno 28]" in details):
            raise Pause("На диске закончилось место.")
        if code:
            raise Failure(clean_error(details or "Ошибка gdown."))
        return
    if kind == "jotta":
        url, headers, body = jotta_download(job["url"], entry)
        if part.exists():
            # Try a standard authenticated GET when resuming a transfer initiated by the web POST.
            grant_header = {"Authorization": f"Bearer {jotta_grant(job['url'])}"}
            try:
                response = probe(url, grant_header)
            except HTTPError as error:
                if error.code not in {400, 401, 403, 404, 405}:
                    raise
                error.close()
            except Failure:
                pass
            else:
                if response["range"]:
                    return transfer_http(url, part, entry, save, progress, grant_header, meta=response)
        return transfer_http(url, part, entry, save, progress, headers, body)
    if kind == "sber":
        return transfer_http(entry["remote"], part, entry, save, progress)
    if kind == "wetransfer":
        cached = WETRANSFER_DOWNLOADS.pop(job["url"], None)
        url, meta = cached if cached else (wetransfer_download(job["url"]), None)
        return transfer_http(url, part, entry, save, progress, meta=meta)
    if kind == "yandex":
        url = get_json(API + "/download", {"public_key": job["url"], "path": entry["remote"]})["href"]
    elif kind == "mail":
        url = mail_url(job["url"], entry["path"])
    else:
        url = job["url"]
    transfer_http(url, part, entry, save, progress)


def run_file(job, entry, root, save, progress):
    target = inside(root, entry["path"])
    stage = inside(root, f".getfiles-partials/{job['id']}")
    stage.mkdir(mode=0o700, parents=True, exist_ok=True)
    part = stage / (hashlib.sha256(entry["path"].encode()).hexdigest() + ".part")
    if entry["state"] == "ready":
        if not part.exists() and not target.is_symlink() and target.is_file() and target.stat().st_size == entry["ready_size"]:
            entry["state"] = "done"
            save()
            return
        if not part.is_file():
            entry["state"] = "pending"
            save()
    if target.exists() or target.is_symlink():
        raise Failure("В папке уже есть файл с таким именем.")
    target.parent.mkdir(parents=True, exist_ok=True)
    if entry["state"] != "ready":
        for attempt in range(3):
            destination(root)
            try:
                transfer(job, entry, part, save, progress)
                break
            except HTTPError as error:
                if attempt == 2 or (error.code not in RETRY_HTTP and
                                     not (job["provider"] in {"yandex", "mail", "jotta", "wetransfer"}
                                          and error.code in {401, 403, 410})):
                    raise
                error.close()
                if job["provider"] == "mail":
                    MAIL_LINKS.pop(job["url"], None)
                if job["provider"] == "jotta":
                    JOTTA_GRANTS.pop(share_token(job["url"]), None)
                progress.stage("повтор через " + str(2 ** attempt) + " с")
                time.sleep(2 ** attempt)
            except (URLError, TimeoutError, ConnectionError, HTTPException):
                if attempt == 2:
                    raise
                if job["provider"] == "mail":
                    MAIL_LINKS.pop(job["url"], None)
                if job["provider"] == "jotta":
                    JOTTA_GRANTS.pop(share_token(job["url"]), None)
                progress.stage("повтор через " + str(2 ** attempt) + " с")
                time.sleep(2 ** attempt)
        progress.stage("проверка файла")
        entry["ready_size"] = verify(part, entry)
        entry["state"] = "ready"
        save()
    destination(root)
    no_replace(part, target)
    entry["state"] = "done"
    save()


def errors_text(job):
    files = job.get("files") or []
    done = sum(entry["state"] == "done" for entry in files)
    pending = len(files) - done
    print(f"[{job['id']}] {job['provider']} · скачано {done}/{len(files)} · осталось {pending} · {job['root']}")
    if job.get("error"):
        print(f"  {job['error']}")
    for entry in files:
        if entry.get("error"):
            print(f"  {entry['path']}: {entry['error']}")
    return pending == 0 and not job.get("error") and job.get("files") is not None


def run_job(job, save):
    root = Path(job["root"])
    job.pop("error", None)
    try:
        destination(root)
        if job["files"] is None:
            job["files"] = list_items(job)
            save()
    except (Failure, OSError, URLError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        job["error"] = clean_error(error)
        save()
        return errors_text(job)

    total = len(job["files"])
    done = sum(entry["state"] == "done" for entry in job["files"])
    for entry in job["files"]:
        if entry["state"] == "done":
            continue
        entry.pop("error", None)
        try:
            with TransferProgress(done, total, entry["path"]) as progress:
                destination(root)
                run_file(job, entry, root, save, progress)
            done += 1
            print(f"[{done}/{total}] ✓ {entry['path']}", flush=True)
        except (Failure, OSError, HTTPException, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
            entry["error"] = clean_error(error)
            save()
            if isinstance(error, Pause) or (isinstance(error, OSError) and error.errno in DISK_ERRORS):
                job["error"] = "Очередь на паузе. После восстановления диска запусти getfiles retry."
                save()
                break
    return errors_text(job)


def clipboard():
    from clipboard_links import clipboard_links

    return clipboard_links()


BROWSER_HOST = "day.gleb.getfiles"
BROWSER_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA5kyU3GMb5L96Lk+p3vPAWJAKyCz0H1X9toAVKjwsl7J2bZDb/vLIlGY/jd9K5+7gcbNR/2o5G+ffi9gGEzODDPbODjpkhTvsAUjAde+grx28ocp6uyuJpdxdYq1BCnWd53nINe0HshNHUjgMyahqIrbopNXNzW0Vzm478sVLXpSLmG5PUigGQ13JaQEe1V2Z1RzHH7/f9I3+6y20SOiZsJTGpr+P1+trKvJqCnEXA6rgDzyQ0zKBDdXOyP/sZqb2tYOUDrKIhw/hyAR5QeuWgw5+sGqSHEbfPSPAlQwmXsutBASyJ/o7GilaUpq07JLJg9hKADgWyJYq4BWnNtr6mQIDAQAB"
BROWSER_SCRIPT = r"""
const api = globalThis.browser ?? globalThis.chrome;
const host = "day.gleb.getfiles";
const action = api.action;

async function enabled() {
  return (await api.storage.local.get("capture")).capture === true;
}

async function badge(on) {
  await action.setBadgeText({text: on ? "ON" : ""});
  await action.setTitle({title: on ? "GetFiles: перехват включён" : "GetFiles: включить перехват"});
}

api.runtime.onInstalled.addListener(async () => {
  await api.contextMenus.removeAll();
  api.contextMenus.create({
    id: "getfiles-link", title: "Скачать через GetFiles", contexts: ["link", "page"]
  });
  await badge(await enabled());
});
api.runtime.onStartup.addListener(() => { enabled().then(badge).catch(console.error); });

action.onClicked.addListener(async () => {
  const on = !(await enabled());
  await api.storage.local.set({capture: on});
  await badge(on);
});

async function send(url, direct) {
  const response = await api.runtime.sendNativeMessage(host, {url, direct});
  if (!response?.ok) throw new Error(response?.error ?? "GetFiles не подтвердил приём.");
  return response;
}

api.contextMenus.onClicked.addListener(async info => {
  const url = info.linkUrl ?? info.pageUrl;
  if (info.menuItemId !== "getfiles-link" || !url || !/^https?:\/\//i.test(url)) return;
  try {
    await send(url, false);
    await api.notifications.create({type: "basic", iconUrl: "icon.png",
      title: "GetFiles", message: "Ссылка добавлена в очередь."});
  } catch (error) {
    await api.notifications.create({type: "basic", iconUrl: "icon.png",
      title: "GetFiles", message: String(error.message ?? error).slice(0, 220)});
  }
});

api.downloads.onCreated.addListener(async download => {
  const url = download.finalUrl || download.url;
  if (!url || !/^https?:\/\//i.test(url) || download.state !== "in_progress" ||
      download.danger !== "safe" || !(await enabled())) return;
  let accepted = false;
  try {
    await api.downloads.pause(download.id);
    const result = await send(url, true);
    accepted = result.ok;
    await api.downloads.cancel(download.id);
  } catch (error) {
    if (!accepted) await api.downloads.resume(download.id).catch(() => {});
    console.error(error);
  }
});
"""


def browser_install(target):
    locations = {
        "chrome": ("Google/Chrome", "chrome://extensions"),
        "firefox": ("Mozilla", "about:debugging#/runtime/this-firefox"),
    }
    if target not in locations:
        raise Failure("Используй getfiles browser install chrome или firefox.")
    support = Path.home() / "Library/Application Support"
    extension = STATE / f"extension-{target}"
    extension.mkdir(mode=0o700, parents=True, exist_ok=True)
    host = STATE / "browser-host"
    entrypoint = Path.home() / ".local/bin/getfiles"
    executable = entrypoint if entrypoint.is_file() else Path(__file__).resolve()
    python = sys.executable
    runtime_bin = shlex.quote(str(Path(python).parent))
    host.write_text(f"#!/bin/sh\nexport PATH={runtime_bin}:\"$PATH\"\n"
                    f"exec {shlex.quote(python)} {shlex.quote(str(executable))} _browser-host\n")
    host.chmod(0o700)
    manifests = support / locations[target][0] / "NativeMessagingHosts"
    manifests.mkdir(parents=True, exist_ok=True)
    manifest = {
        "manifest_version": 3, "name": "GetFiles", "version": "1.0.0",
        "description": "Передаёт ссылки и загрузки локальной команде GetFiles.",
        "permissions": ["downloads", "nativeMessaging", "storage", "contextMenus", "notifications"],
        "action": {"default_title": "GetFiles: включить перехват"},
        "icons": {"32": "icon.png"},
    }
    native = {"name": BROWSER_HOST, "description": "GetFiles local queue", "path": str(host), "type": "stdio"}
    if target == "chrome":
        manifest.update(key=BROWSER_KEY, background={"service_worker": "background.js"})
        digest = hashlib.sha256(base64.b64decode(BROWSER_KEY)).hexdigest()[:32]
        extension_id = digest.translate(str.maketrans("0123456789abcdef", "abcdefghijklmnop"))
        native["allowed_origins"] = [f"chrome-extension://{extension_id}/"]
    else:
        extension_id = "getfiles@gleb.day"
        manifest.update(browser_specific_settings={"gecko": {"id": extension_id}},
                        background={"scripts": ["background.js"]})
        native["allowed_extensions"] = [extension_id]
    atomic_json(manifests / (BROWSER_HOST + ".json"), native)
    atomic_json(extension / "manifest.json", manifest)
    (extension / "background.js").write_text(BROWSER_SCRIPT)
    (extension / "icon.png").write_bytes(browser_icon())
    print(extension)
    if target == "chrome":
        print(f"{locations[target][1]} → Режим разработчика → Загрузить распакованное расширение.")
    else:
        print(f"{locations[target][1]} → Загрузить временное дополнение → manifest.json.")
    print("Нажми значок GetFiles, чтобы включить автоперехват. Меню ссылки работает сразу.")


def browser_icon():
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = bytearray()
    for y in range(32):
        rows.append(0)
        for x in range(32):
            mark = (14 <= x <= 17 and 6 <= y <= 19) or (14 <= y <= 21 and abs(x - 15.5) <= 21 - y) or (8 <= x <= 23 and 24 <= y <= 26)
            rows.extend((230, 247, 203) if mark else (25, 39, 29))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">2I5B", 32, 32, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def native_message():
    try:
        prefix = sys.stdin.buffer.read(4)
        if len(prefix) != 4:
            return 1
        length, = struct.unpack("=I", prefix)
        if not 0 < length <= 16384:
            raise Failure("Сообщение браузера слишком большое.")
        payload = sys.stdin.buffer.read(length)
        if len(payload) != length:
            raise Failure("Сообщение браузера оборвалось.")
        data = json.loads(payload)
        link = safe_url(data["url"])
        if type(data.get("direct")) is not bool:
            raise Failure("Некорректное сообщение браузера.")
        kind = "http" if data["direct"] else provider(link)
        settings = read_json(STATE / "config.json", {"root": DEFAULT})
        root = Path(settings["root"]).expanduser().absolute()
        destination(root)
        if data["direct"]:
            probe(link)
        inbox = STATE / "inbox"
        inbox.mkdir(mode=0o700, parents=True, exist_ok=True)
        job = {"id": uuid4().hex[:10], "url": link, "provider": kind, "root": str(root), "files": None}
        pending = inbox / (job["id"] + ".json")
        atomic_json(pending, job)
        try:
            with (STATE / "browser.log").open("ab") as log:
                subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "_browser-worker"],
                                 stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        except OSError:
            pending.unlink(missing_ok=True)
            raise
        answer = {"ok": True, "id": job["id"]}
    except (Failure, OSError, HTTPException, AttributeError, TypeError, KeyError, ValueError) as error:
        answer = {"ok": False, "error": clean_error(error)}
    output = json.dumps(answer, ensure_ascii=False).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(output)) + output)
    sys.stdout.buffer.flush()
    return 0


def import_browser_jobs(jobs, save):
    known = {job["id"]: job for job in jobs}
    selected = []
    for path in sorted((STATE / "inbox").glob("*.json")):
        job = read_json(path, None)
        if job["id"] not in known:
            jobs.append(job)
            save()
        else:
            job = known[job["id"]]
        selected.append(job)
        path.unlink()
    return selected


def main():
    global WORKER_FDS
    parser = argparse.ArgumentParser(prog="getfiles", description="Скачать публичные файлы или продолжить очередь.",
                                     epilog="getfiles retry [ID] · getfiles status · getfiles config [ПАПКА] · getfiles browser install chrome|firefox")
    parser.add_argument("--to", metavar="ПАПКА", help="папка только для этого запуска")
    parser.add_argument("--direct", action="store_true", help="обработать ссылку как прямой URL файла")
    parser.add_argument("--list", action="store_true", help="показать файлы по ссылке, не скачивая")
    parser.add_argument("args", nargs="*")
    options = parser.parse_intermixed_args()
    args = options.args
    if (options.to or options.direct or options.list) and args and args[0] in {"status", "retry", "config", "browser"}:
        parser.error("--to, --direct и --list применяются только к ссылкам")
    if options.list:
        links = args or clipboard()
        if not links:
            raise Failure("Скопируй публичную ссылку, текст или файл с такими ссылками.")
        ok = True
        for link in dict.fromkeys(links):
            try:
                safe_url(link)
                kind = "http" if options.direct else provider(link)
                entries = list_items({"url": link, "provider": kind})
                print(f"{kind} · файлов: {len(entries)}")
                for entry in entries:
                    size = entry.get("size")
                    print(entry["path"] + (f" · {size:,} байт" if size is not None else ""))
            except (Failure, OSError, HTTPException, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
                print(clean_error(error), file=sys.stderr)
                ok = False
        return 0 if ok else 1
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args[:1] == ["_browser-host"]:
        return native_message()
    if args[:2] == ["browser", "install"]:
        if len(args) != 3:
            parser.error("getfiles browser install chrome|firefox")
        browser_install(args[2])
        return 0
    background = args == ["_browser-worker"]
    with (STATE / "queue.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX if background else fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Failure("GetFiles уже работает в другом окне.")
        # Keep the lock alive if the caller crashes while a download worker is running.
        WORKER_FDS = (lock.fileno(),)
        settings = read_json(STATE / "config.json", {"root": DEFAULT})
        if args[:1] == ["config"]:
            if len(args) > 2:
                parser.error("getfiles config [ПАПКА]")
            if len(args) == 2:
                root = Path(args[1]).expanduser().absolute()
                destination(root)
                settings["root"] = str(root)
                atomic_json(STATE / "config.json", settings)
            print(settings["root"])
            return 0

        queue_path = STATE / "queue.json"
        jobs = read_json(queue_path, [])

        def save():
            atomic_json(queue_path, jobs)

        for job in jobs:
            if job["provider"] != "http" or job["files"] is not None or job.get("explicit_direct"):
                continue
            share = urlsplit(job["url"])
            if share.hostname in YANDEX_REGIONAL_HOSTS and share.path.startswith(("/d/", "/i/")):
                job["provider"] = "yandex"
                save()
            elif provider(job["url"]) == "wetransfer":
                job["provider"] = "wetransfer"
                save()

        browser_jobs = import_browser_jobs(jobs, save)
        if background:
            return 0 if all([run_job(job, save) for job in browser_jobs]) else 1

        if args[:1] == ["status"]:
            if len(args) != 1:
                parser.error("getfiles status")
            for job in jobs:
                errors_text(job)
            if not jobs:
                print("Очередь пуста.")
            return 0

        if args[:1] == ["retry"]:
            if len(args) > 2:
                parser.error("getfiles retry [ID]")
            selected = [job for job in jobs if len(args) == 1 or job["id"] == args[1]]
            if len(args) == 2 and not selected:
                raise Failure("Загрузка с таким ID не найдена.")
            work = [job for job in selected if job.get("error") or job["files"] is None
                    or any(entry["state"] != "done" for entry in job["files"])]
            if not work:
                print("Незавершённых загрузок нет.")
                return 0
            return 0 if all([run_job(job, save) for job in work]) else 1

        links = args or clipboard()
        if not links:
            raise Failure("Скопируй публичную ссылку, текст или файл с такими ссылками.")
        root = Path(options.to or settings["root"]).expanduser().absolute()
        ok = True
        selected = []
        for link in dict.fromkeys(links):
            try:
                safe_url(link)
                kind = "http" if options.direct else provider(link)
            except (Failure, ValueError) as error:
                print(clean_error(error), file=sys.stderr)
                ok = False
                continue
            job = next((existing for existing in reversed(jobs)
                        if existing["url"] == link and existing["root"] == str(root)
                        and existing["provider"] == kind), None)
            if job is None:
                job = {"id": uuid4().hex[:10], "url": link, "provider": kind, "root": str(root), "files": None}
                if options.direct:
                    job["explicit_direct"] = True
                jobs.append(job)
            selected.append(job)
        save()
        for job in selected:
            ok = run_job(job, save) and ok
        return 0 if ok else 1


if __name__ == "__main__":
    os.umask(0o077)
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nЗагрузка прервана. Для продолжения: getfiles retry.", file=sys.stderr)
        raise SystemExit(130)
    except (Failure, OSError, ValueError) as error:
        print("GetFiles:", clean_error(error), file=sys.stderr)
        raise SystemExit(1)
