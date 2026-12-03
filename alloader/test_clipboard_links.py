import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from clipboard_links import clipboard_links


class ClipboardDocumentTests(unittest.TestCase):
    def copied(self, path):
        item = {"public.file-url": path.as_uri()}
        result = subprocess.CompletedProcess([], 0, stdout=json.dumps([item]))
        with patch("clipboard_links.subprocess.run", return_value=result):
            return clipboard_links()

    def test_word_separators_and_split_runs(self):
        xml = """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>
<w:r><w:t>https://example.com/</w:t></w:r><w:r><w:t>one</w:t><w:br/><w:t>https://example.com/two</w:t><w:tab/><w:t>https://example.com/three</w:t></w:r>
</w:p></w:body></w:document>"""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "links.docx"
            with ZipFile(path, "w") as archive:
                archive.writestr("word/document.xml", xml)
            self.assertEqual(self.copied(path), [f"https://example.com/{part}" for part in ("one", "two", "three")])

    def test_csv_columns_and_quoted_comma_in_url(self):
        csv_text = 'https://example.com/first,archive\r\n"https://example.com/second,part",archive\r\n'
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "links.csv"
            path.write_bytes(csv_text.encode("utf-8-sig"))
            self.assertEqual(self.copied(path), ["https://example.com/first", "https://example.com/second,part"])

    def test_declared_html_encoding(self):
        declarations = ('<meta charset="windows-1251">', '<meta content="text/html; charset=windows-1251" http-equiv="Content-Type">')
        for meta in declarations:
            with self.subTest(meta=meta), tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / "links.html"
                html = meta + '<a href="https://example.com/file">Скачать</a>'
                path.write_bytes(html.encode("cp1251"))
                self.assertEqual(self.copied(path), ["https://example.com/file"])
