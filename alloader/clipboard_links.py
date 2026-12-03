"""Extract links from macOS clipboard items and local documents."""
import base64
import csv
import io
from html.parser import HTMLParser
import json
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


PASTEBOARD_SCRIPT = r"""
ObjC.import('AppKit');
var board = $.NSPasteboard.generalPasteboard;
var items = board.pasteboardItems;
if (typeof items === 'undefined') throw Error('Pasteboard unavailable');
var result = [];
for (var i = 0; i < Number(items.count); i++) {
    var item = items.objectAtIndex(i);
    var row = {};
    ['public.file-url', 'public.url', 'public.html', 'public.utf8-plain-text'].forEach(function(type) {
        var value = ObjC.unwrap(item.stringForType(type));
        if (typeof value === 'string') row[type] = value;
    });
    if (!row['public.html'] && !row['public.file-url']) {
        var data = item.dataForType('public.rtf');
        if (typeof data.base64EncodedStringWithOptions === 'function') {
            row['public.rtf'] = ObjC.unwrap(data.base64EncodedStringWithOptions(0));
        }
    }
    result.push(row);
}
JSON.stringify(result);
"""

PAGES_EXPORT_SCRIPT = """
on run arguments
    set inputFile to POSIX file (item 1 of arguments)
    set outputFile to POSIX file (item 2 of arguments)
    tell application id "com.apple.iWork.Pages"
        set openedDocument to open inputFile
        try
            export openedDocument to outputFile as Microsoft Word
        on error messageText number errorNumber
            close openedDocument saving no
            error messageText number errorNumber
        end try
        close openedDocument saving no
    end tell
end run
"""

URL_PATTERN = re.compile(r'''https?://[^\s<>"“”«»`]+''', re.IGNORECASE)


def text_links(text):
    for match in URL_PATTERN.finditer(text):
        url = match.group().rstrip(".,;!]}»")
        prefix = text[max(0, match.start() - 3):match.start()]
        for marker in ("***", "**", "*", "___", "__", "_", "~~"):
            if prefix.endswith(marker) and url.endswith(marker):
                url = url[:-len(marker)]
                break
        while url.endswith(")") and url.count(")") > url.count("("):
            url = url[:-1].rstrip(".,;!")
        yield url


def is_web_url(value):
    try:
        url = urlsplit(value)
        return url.scheme in {"http", "https"} and bool(url.hostname)
    except ValueError:
        return False


class HTMLLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.text = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.hidden += 1
        if tag == "a" and not self.hidden:
            for key, value in attrs:
                if key == "href" and value and is_web_url(value.strip()):
                    self.links.append(value.strip())
        if tag in {"br", "p", "div", "li", "td"}:
            self.text.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style"} and self.hidden:
            self.hidden -= 1
        if tag in {"p", "div", "li", "td"}:
            self.text.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.text.append(data)


def html_links(html):
    parser = HTMLLinks()
    parser.feed(html)
    parser.close()
    return [*parser.links, *text_links("".join(parser.text))]


def read_text(data):
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    return data.decode("utf-8-sig")


class HTMLCharset(HTMLParser):
    charset = None

    def handle_starttag(self, tag, attrs):
        if tag != "meta" or self.charset:
            return
        attrs = dict(attrs)
        self.charset = (attrs.get("charset") or "").strip() or None
        if not self.charset and (attrs.get("http-equiv") or "").strip().lower() == "content-type":
            match = re.search(r"""(?:^|;)\s*charset\s*=\s*['"]?([\w.-]+)""", attrs.get("content") or "", re.IGNORECASE | re.ASCII)
            if match:
                self.charset = match.group(1)


def read_html(data):
    if data.startswith((b"\xef\xbb\xbf", b"\xff\xfe", b"\xfe\xff")):
        return read_text(data)
    parser = HTMLCharset()
    parser.feed(data[:1024].decode("latin-1"))
    if parser.charset:
        try:
            return data.decode(parser.charset, errors="replace")
        except (LookupError, UnicodeError):
            pass
    return read_text(data)


def word_links(path):
    links = []
    with ZipFile(path) as archive:
        for entry in archive.infolist():
            name = entry.filename
            if re.fullmatch(r"word/(?:document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml", name):
                root = ElementTree.fromstring(archive.read(entry))
                for paragraph in root.findall(".//{*}p"):
                    namespace = paragraph.tag.rpartition("}")[0] + "}" if "}" in paragraph.tag else ""
                    text_tag = namespace + "t"
                    separators = {namespace + tag for tag in ("br", "cr", "tab", "ptab")}
                    value = "".join(
                        (node.text or "") if node.tag == text_tag else " "
                        for node in paragraph.iter()
                        if node.tag == text_tag or node.tag in separators
                    )
                    links.extend(text_links(value))
                for instruction in root.findall(".//{*}instrText"):
                    links.extend(text_links(instruction.text or ""))
                for field in root.findall(".//{*}fldSimple"):
                    for key, value in field.attrib.items():
                        if key.endswith("}instr"):
                            links.extend(text_links(value))
            elif re.fullmatch(r"word/_rels/(?:document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml\.rels", name):
                root = ElementTree.fromstring(archive.read(entry))
                for rel in root:
                    if rel.get("Type", "").endswith("/hyperlink") and rel.get("TargetMode") == "External":
                        links.append(rel.get("Target", ""))
    return links


def converted_html(path=None, data=None):
    converted = subprocess.run(
        ["/usr/bin/textutil", "-convert", "html", "-stdout", str(path) if path else "-stdin"],
        input=data, capture_output=True, check=True, timeout=30,
    )
    return html_links(converted.stdout.decode("utf-8", errors="replace"))


def pages_links(path):
    with tempfile.TemporaryDirectory(prefix="alloader-pages-") as temporary:
        source = Path(temporary) / "Input.pages"
        if path.is_dir():
            shutil.copytree(path, source)
        else:
            shutil.copyfile(path, source)
        exported = Path(temporary) / "Links.docx"
        result = subprocess.run(
            ["/usr/bin/osascript", "-e", PAGES_EXPORT_SCRIPT, str(source), str(exported)],
            capture_output=True, text=True, timeout=120,
        )
        if result.returncode:
            raise ValueError("Для файла .pages нужны приложение Pages и доступ Терминала к нему. "
                             "Можно также скопировать текст из открытого документа или экспортировать его в Word.")
        return word_links(exported)


def document_links(path):
    extension = path.suffix.lower()
    if extension in {".docx", ".docm"}:
        return word_links(path)
    if extension == ".pages":
        return pages_links(path)
    if extension in {".rtf", ".rtfd", ".doc", ".odt"}:
        return converted_html(path=path)
    if extension in {".html", ".htm"}:
        return html_links(read_html(path.read_bytes()))
    if extension == ".webloc":
        return [plistlib.loads(path.read_bytes()).get("URL", "")]
    if extension == ".csv":
        rows = csv.reader(io.StringIO(read_text(path.read_bytes()), newline=""))
        return [link for row in rows for field in row for link in text_links(field)]
    if extension in {".txt", ".md", ".markdown", ".url"}:
        return list(text_links(read_text(path.read_bytes())))
    raise ValueError("Этот формат не поддерживается. Скопируй текст из документа или сохрани его как Word, Markdown или TXT.")


def item_links(item):
    if file_url := item.get("public.file-url"):
        address = urlsplit(file_url)
        if address.scheme != "file" or address.netloc not in {"", "localhost"}:
            return []
        path = Path(unquote(address.path))
        try:
            return document_links(path)
        except (OSError, ValueError, ElementTree.ParseError, BadZipFile, plistlib.InvalidFileException, subprocess.SubprocessError) as error:
            detail = str(error) if type(error) is ValueError else "Не удалось прочитать документ."
            print(f"{path.name}: {detail}", file=sys.stderr)
            return []
    links = []
    if item.get("public.url"):
        links.append(item["public.url"])
    if markup := item.get("public.html"):
        links.extend(html_links(markup))
    elif rtf := item.get("public.rtf"):
        try:
            links.extend(converted_html(data=base64.b64decode(rtf)))
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
    links.extend(text_links(item.get("public.utf8-plain-text", "")))
    return links


def clipboard_links():
    try:
        result = subprocess.run(
            ["/usr/bin/osascript", "-l", "JavaScript", "-e", PASTEBOARD_SCRIPT],
            capture_output=True, text=True, check=True, timeout=10,
        )
        items = json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        items = []
    if not items:
        result = subprocess.run(["/usr/bin/pbpaste"], capture_output=True, text=True, check=True)
        items = [{"public.utf8-plain-text": result.stdout}]
    return list(dict.fromkeys(link for item in items for link in item_links(item) if is_web_url(link)))
