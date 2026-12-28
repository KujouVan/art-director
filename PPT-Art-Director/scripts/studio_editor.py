"""A temporary loopback origin for ONE explicitly opened, trusted HTML project.

The general viewer has no write endpoint. No grant accepts paths, other project
IDs, host commands or new assets. The fragment is never sent to static files.
"""
import errno
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import secrets
import threading
import time
from urllib.parse import unquote, urlsplit

import art_studio as studio
from scripts import deck_edits as edits
from version import MAX_UPLOAD_BYTES

_SLOTS = threading.BoundedSemaphore(24)
_BRIDGE = Path(__file__).with_suffix(".js")


class Editor(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def reply(self, body, status=200):
        data = json.dumps(body, ensure_ascii=False).encode("utf8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        try:
            folder = self.server.folder
            prefix = f"/{folder.name}/"
            path = unquote(urlsplit(self.path).path)
            if self.headers.get("Host") != self.server.host or not path.startswith(prefix):
                raise ValueError()
            rel = path[len(prefix):]
            with edits.lock(folder):
                deck = studio.deck_dir(folder.name)
                content, mime = studio.read_deck_file(deck, rel)
                if rel == "index.html":
                    base = edits.current(folder)["base"]
                    # The temporary script removes itself synchronously, before
                    # the author runtime or either serializer sees the document.
                    script = (f'<script data-dad-transient data-studio-base="{base}">'.encode()
                              + _BRIDGE.read_bytes() + b"</script>")
                    head = re.search(rb"<head(?:\s[^>]*)?>", content, re.I)
                    if not head:
                        raise ValueError()
                    content = content[:head.end()] + script + content[head.end():]
            studio.send_bytes(self, content, mime, preview=True)
        except (OSError, ValueError, KeyError):
            self.send_error(404)

    def do_POST(self):
        session = self.server
        if (self.headers.get("Host") != session.host or self.headers.get("Origin") != "http://" + session.host
                or not secrets.compare_digest(self.headers.get("X-Studio-Session", "").encode(), session.token.encode())
                or time.monotonic() >= session.deadline):
            return self.reply({"error": "编辑授权已失效，请从工作台重新打开"}, 403)
        if self.path in ("/active", "/leave"):
            session.deadline = time.monotonic() + (1800 if self.path == "/active" else 45)
            return self.reply({"ok": True})
        if self.path not in ("/save", "/copy"):
            return self.reply({"error": "没有对应的操作"}, 404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            base = self.headers.get("X-Studio-Base", "")
            if not re.fullmatch("[a-f0-9]{64}", base):
                raise ValueError("缺少原稿版本")
            if not 0 < size <= MAX_UPLOAD_BYTES or self.headers.get_content_type() != "text/html":
                raise ValueError("仅接收不超过 100 MB 的 HTML 编辑稿")
            body = self.rfile.read(size)
            if (len(body) != size or session.token.encode() in body
                    or b"data-studio-base=" in body or b"X-Studio-Session" in body):
                raise ValueError("编辑稿不完整或含临时授权信息，请重新打开")
            folder = session.folder
            session.deadline = time.monotonic() + 1800
            if self.path == "/copy":
                with edits.lock(folder):
                    source = edits.copy_source(folder, base)
                    edits.validate(source, body)
                    archive = studio.deck_zip(source, body)
                return studio.send_bytes(self, archive, "application/zip", "HTML-project.zip")
            result = edits.save(folder, base, body.decode("utf8"))
            return self.reply(result)
        except edits.Conflict as exc:
            self.reply({"error": str(exc)}, 409)
        except (ValueError, KeyError) as exc:
            self.reply({"error": str(exc)[:240]}, 400)
        except OSError as exc:
            if exc.errno == errno.ENOSPC or getattr(exc, "winerror", None) in (39, 112):
                detail = "工作台磁盘空间不足，请腾出空间后重试。"
            elif isinstance(exc, PermissionError) or getattr(exc, "winerror", None) in (32, 33):
                detail = "文件被占用或没有写入权限，请关闭占用程序并检查权限。"
            else:
                detail = "请检查磁盘、文件占用及权限。"
            self.reply({"error": "未能确认保存，请保留当前页面。" + detail}, 500)


class Session(ThreadingHTTPServer):
    allow_reuse_address = False

    def __init__(self, folder):
        super().__init__(("127.0.0.1", 0), Editor)
        self.host = f"127.0.0.1:{self.server_port}"
        self.token = secrets.token_urlsafe(32)
        self.folder = folder
        self.deadline = time.monotonic() + 120
        self.timeout = 2

    def run(self):
        try:
            with self:
                while time.monotonic() < self.deadline:
                    self.handle_request()
        finally:
            _SLOTS.release()


def open_editor(folder):
    with edits.lock(folder):
        state = edits.current(folder)
        deck = folder / "published"
        content = (deck / "index.html").read_bytes()
        edits.validate(deck, content)
        code = (deck / "runtime/html-deck-editor.js").read_bytes()
        if (not re.search(rb"<head(?:\s[^>]*)?>", content, re.I)
                or not all(k in code for k in (b"markSourceSaved", b"buildExportHtml", b"stageFingerprint"))):
            raise ValueError("旧编辑器无法安全写回，请使用原文件选择器或先升级工程副本")
    if not _SLOTS.acquire(blocking=False):
        raise ValueError("编辑窗口过多，请关闭暂不用的窗口，稍后重试")
    try:
        session = Session(folder)
        threading.Thread(target=session.run, daemon=True).start()
    except Exception:
        _SLOTS.release()
        raise
    return dict(url=f"http://{session.host}/{folder.name}/index.html#edit={session.token}",
                revision=state["revision"])
