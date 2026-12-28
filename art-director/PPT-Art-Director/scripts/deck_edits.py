"""Revisioned edits to ready studio HTML projects. The first job's work/ stays frozen.

Only the workbench owns record.json, revisions and save.pending. Editors submit
an index.html, never a path. A handoff operates on an independent work copy.
"""
from __future__ import annotations

import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import time
from urllib.parse import unquote, urlsplit
import uuid

import app
from version import MAX_UPLOAD_BYTES, MAX_UNPACKED_BYTES


class Conflict(ValueError):
    """The editor or agent no longer owns the revision it opened."""


def lock(folder):
    return app.project_lock(folder.name)


def _plain(path):
    """Reject symlinks including Windows junctions before any tree traversal."""
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError("工程中不能包含链接或目录联接")
    if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
        raise ValueError("工程中存在非常规文件")
    return info


def _check(folder):
    if not re.fullmatch("w-[a-f0-9]{16}", folder.name) or folder.parent != app.DATA / "studio-projects":
        raise ValueError("只能编辑已登记的工作台工程")
    for path in (folder.parent, folder, folder / "record.json"):
        _plain(path)
    for name in ("revisions", "tasks", "save.pending"):
        path = folder / name
        if os.path.lexists(path):
            _plain(path)


def _record(folder):
    rec = app.read_json(folder / "record.json")
    if (rec.get("id") != folder.name or rec.get("output_format") != "html"
            or rec.get("status") != "ready"):
        raise ValueError("只能编辑已完成的 HTML 工程")
    return rec


def _write(path, data):
    with path.open("xb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def _json(path, data):
    _write(path, json.dumps(data, ensure_ascii=False, indent=2).encode("utf8"))


def _entries(root):
    from art_studio import deliverable
    _plain(root)
    size = 0

    def walk(folder):
        nonlocal size
        for file in sorted(folder.iterdir()):
            info = _plain(file)
            rel = file.relative_to(root).as_posix()
            if stat.S_ISDIR(info.st_mode):
                if rel.split("/")[0] not in {"runtime", "assets"}:
                    raise ValueError(f"当前工程包含额外目录，请先移出后保存。{rel}")
                yield from walk(file)
            else:
                if not deliverable(rel):
                    raise ValueError(f"当前工程包含非交付文件，请先移出后保存。{rel}")
                size += info.st_size
                if size > MAX_UNPACKED_BYTES:
                    raise ValueError("工程过大，无法创建安全恢复点")
                yield rel, file

    yield from walk(root)


def _digest(root, replacement=None):
    """Hash all editable dependencies. Do not assume index mtime covers assets."""
    result = hashlib.sha256()
    found = False
    size = 0
    for rel, file in _entries(root):
        if rel == "index.html":
            found = True
            if replacement is not None:
                file = replacement
        size += file.stat().st_size
        if size > MAX_UNPACKED_BYTES:
            raise ValueError("保存后的工程过大，请减少内嵌素材或另存副本")
        digest = hashlib.sha256()
        with file.open("rb") as source:
            for block in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(block)
        result.update(rel.encode("utf8") + b"\0" + digest.digest())
    if not found:
        raise ValueError("缺少工程入口 index.html")
    return result.hexdigest()


def copy_files(entries, dest):
    """Preflight the actual target volume. A concurrent writer can still fill it."""
    entries = list(entries)
    size = sum(file.stat().st_size for _, file in entries)
    if size > MAX_UNPACKED_BYTES:
        raise ValueError("工程过大，无法创建安全副本")
    dest.mkdir(parents=True)
    if shutil.disk_usage(dest).free < size:
        mib = (size + 2**20 - 1) // 2**20
        raise ValueError(f"工作台磁盘空间不足，复制工程需要约 {mib} MiB。请保留当前页面，腾出空间后重试。")
    for rel, file in entries:
        target = dest / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, target, follow_symlinks=False)


def copy_deck(source, dest):
    copy_files(_entries(source), dest)


class _Page(HTMLParser):
    def __init__(self, root):
        super().__init__()
        self.root = root
        self.stage = self.pages = 0
        self.stage_closed = False
        self.editor = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "deck-stage":
            self.stage += 1
        if tag == "section" and self.stage == 1 and not self.stage_closed and "slide" in (attrs.get("class") or "").split():
            self.pages += 1
        if tag in ("img", "script", "source", "video", "audio"):
            url = attrs.get("src")
        elif tag == "link" and attrs.get("rel") == "stylesheet":
            url = attrs.get("href")
        else:
            return
        if not url:
            return
        ref = urlsplit(url)
        if ref.scheme in ("data", "blob", "http", "https") or ref.netloc:
            return
        rel = unquote(ref.path).removeprefix("./")
        if not rel or ref.scheme or "\\" in rel or ":" in rel or ".." in rel.split("/") or rel.startswith("/"):
            raise ValueError("资源路径超出工程范围")
        if not (self.root / rel).is_file():
            raise ValueError(f"缺少工程资源 {rel[:120]}")
        if tag == "script" and rel == "runtime/html-deck-editor.js":
            self.editor = True

    def handle_endtag(self, tag):
        if tag == "deck-stage" and self.stage:
            self.stage_closed = True


def validate(root, data):
    if not data or len(data) > MAX_UPLOAD_BYTES or b"\x00" in data:
        raise ValueError("编辑稿为空、过大或包含无效内容")
    parsed = _Page(root)
    parsed.feed(data.decode("utf-8-sig"))
    parsed.close()
    if parsed.stage != 1 or not parsed.stage_closed or not parsed.pages or not parsed.editor:
        raise ValueError("需要含可编辑页面和原编辑器的 Anchor 工程，放映版无法覆盖编辑稿")
    return parsed.pages


def _state(folder, rec):
    root = folder / "published"
    digest = _digest(root)
    revision = rec.get("revision", 1)
    info = _plain(root / "index.html")
    identity = f"{revision}:{digest}:{info.st_dev}:{info.st_ino}:{info.st_mtime_ns}"
    return {"base": hashlib.sha256(identity.encode()).hexdigest(), "revision": revision, "digest": digest}


def _require_base(state, expected):
    if state["base"] != expected:
        raise Conflict("工程已有新修改，本次未覆盖。请另存副本或从最新稿继续。")


def current(folder):
    with lock(folder):
        recover(folder)
        return _state(folder, _record(folder))


def copy_source(folder, base):
    """Save-as must use the assets from the tab's own revision, even after a conflict."""
    if current(folder)["base"] == base:
        return folder / "published"
    for version in _record(folder).get("history", []):
        if base and version.get("base") == base:
            archive = folder / "revisions" / f"{version['revision']}-{version['digest']}"
            if (archive.parent == folder / "revisions" and _digest(archive) == version["digest"]):
                return archive
    raise Conflict("无法确认原版本的素材，请先下载 HTML 副本，保留原工程")


def history(folder):
    with lock(folder):
        state = current(folder)
        versions = _record(folder).get("history", [])
        return dict(state, versions=[{k: v[k] for k in ("revision", "updated_at", "pages", "reason")}
                                     for v in reversed(versions)])


def _finish(folder):
    """Roll forward a complete content swap, or put back an interrupted rename."""
    pending = folder / "save.pending"
    root = folder / "published"
    _plain(pending / "journal.json")
    journal = app.read_json(pending / "journal.json")
    old = pending / "old"
    if not os.path.lexists(root) and old.is_dir() and _digest(old) == journal["before"]:
        old.rename(root)
    if not root.is_dir():
        raise ValueError("写入中断，缺少完整入口。请保留现场并从历史恢复。")
    actual = _digest(root)
    if actual == journal["after"]:
        meta = pending / "next.json"
        if meta.exists():
            _plain(meta)
            meta.replace(folder / "record.json")
        if _record(folder).get("content_digest") != actual:
            raise ValueError("项目记录与文件不符，请检查恢复点")
    elif actual != journal["before"] or _record(folder).get("revision", 1) != journal["revision"]:
        raise ValueError("无法安全恢复，已保留原稿、候选与历史，请核对文件后再试")
    # Remove the marker atomically. A crash during cleanup is now harmless.
    done = folder / (".finished-" + uuid.uuid4().hex)
    pending.rename(done)
    shutil.rmtree(done, ignore_errors=True)


def recover(folder):
    with lock(folder):
        _check(folder)
        if (folder / "save.pending").exists():
            _finish(folder)


def _snapshot(folder, rec, state):
    version = state["revision"]
    digest = state["digest"]
    key = f"{version}-{digest}"
    dest = folder / "revisions" / key
    if not dest.exists():
        dest.parent.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            deck = Path(tmp) / "deck"
            copy_deck(folder / "published", deck)
            if _digest(deck) != digest:
                raise Conflict("备份期间源文件已改变，请重新打开工程")
            deck.rename(dest)
    elif _digest(dest) != digest:
        raise ValueError("旧版本备份不完整，未覆盖原稿")
    return dict(revision=version, digest=digest, base=state["base"], updated_at=rec["updated_at"],
                pages=rec["pages"], reason=rec.get("revision_reason", "原始工程"))


def _commit(folder, base, reason, *, html=None, deck=None, task=None, checked=None):
    """Prepare on the same volume. Check the actual files again just before publishing."""
    with lock(folder):
        state = current(folder)
        rec = _record(folder)
        # The first response can be lost after the file and record were committed.
        # Only acknowledge an exact replay of the most recent manual write.
        if (html is not None and base and rec.get("last_save_base") == base
                and state["digest"] == rec.get("content_digest")
                and (folder / "published/index.html").read_bytes() == html):
            return state
        _require_base(state, base)
        if task is not None:
            active = _task(folder, task)
            if active.get("lease") and (not checked or active.get("checked") != checked):
                raise Conflict("任务已被领取，请在修改任务中检查并接收交回的候选稿")
        root = folder / "published"
        pending = folder / "save.pending"
        with tempfile.TemporaryDirectory(dir=folder, prefix=".prepare-") as tmp:
            stage = Path(tmp) / "ready"
            stage.mkdir()
            if html is not None:
                pages = validate(root, html)
                _write(stage / "index.html", html)
                after = _digest(root, stage / "index.html")
            else:
                copy_deck(deck, stage / "new")
                after = _digest(stage / "new")
                if checked and after != checked:
                    raise Conflict("候选稿内容与检查时不同，原稿未替换")
                pages = validate(stage / "new", (stage / "new/index.html").read_bytes())
            if after == state["digest"]:
                if task:
                    raise ValueError("任务结果与当前稿相同，未接收。可结束该任务。")
                return state

            previous = _snapshot(folder, rec, state)
            if rec.get("proof") and not rec.get("review_pending"):
                rec["last_accepted_revision"] = state["revision"]
            if task:
                _close_task(rec, "accepted", state["revision"] + 1)
            rec.update(revision=state["revision"] + 1, revision_reason=reason,
                       last_save_base=base if html is not None else None,
                       history=[*rec.get("history", []), previous], content_digest=after,
                       review_pending=True, updated_at=time.time(), pages=pages, proof=False,
                       rating=None, samples=0, sample_labels=[], font_preview=False,
                       detail="已保存，待复核")
            _json(stage / "next.json", rec)
            _json(stage / "journal.json", dict(before=state["digest"], after=after, revision=state["revision"]))
            _require_base(_state(folder, _record(folder)), base)
            stage.rename(pending)
        try:
            if html is not None:
                (pending / "index.html").replace(root / "index.html")
            else:
                root.rename(pending / "old")
                (pending / "new").rename(root)
        except OSError:
            _finish(folder)
            raise
        _finish(folder)
        return _state(folder, rec)


def save(folder, base, text):
    if not isinstance(text, str):
        raise ValueError("保存需要 HTML 文本")
    return _commit(folder, base, "手动保存", html=text.encode("utf8"))


def restore(folder, base, revision):
    with lock(folder):
        _require_base(current(folder), base)
        versions = _record(folder).get("history", [])
        entry = next((v for v in versions if v["revision"] == revision), None)
        if type(revision) is not int or not entry or not re.fullmatch("[a-f0-9]{64}", entry["digest"]):
            raise ValueError("没有对应的历史版本")
        archive = folder / "revisions" / f"{revision}-{entry['digest']}"
        if _digest(archive) != entry["digest"]:
            raise ValueError("恢复点已发生变化，原稿未替换")
        return _commit(folder, base, f"恢复自第 {revision} 版", deck=archive)


def _save_record(folder, rec):
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        path = Path(tmp) / "record.json"
        _json(path, rec)
        path.replace(folder / "record.json")


def task_path(folder, task_id):
    if not isinstance(task_id, str) or not re.fullmatch("[a-f0-9]{32}", task_id):
        raise ValueError("无效的修改任务")
    task = folder / "tasks" / task_id
    return task / "work" / "task.md"


def checkout(folder, base, scope, *, request_id=None):
    """Make a self-contained handoff. Never reuse work/deck from generation."""
    if not isinstance(scope, str) or not scope.strip() or len(scope) > 4000:
        raise ValueError("请填写本次修改范围，最多 4000 字")
    with lock(folder):
        state = current(folder)
        _require_base(state, base)
        rec = _record(folder)
        if rec.get("edit_task"):
            raise ValueError("已有修改任务，请先处理或结束旧任务")
        task = dict(id=uuid.uuid4().hex, base=base, revision=state["revision"], scope=scope.strip())
        if request_id:
            task["createRequest"] = request_id
        path = task_path(folder, task["id"])
        # Never expose a half-copied task when material or metadata writes fail.
        with tempfile.TemporaryDirectory(dir=folder, prefix=".checkout-") as tmp:
            staged = Path(tmp) / "task"
            work = staged / "work"
            copy_deck(folder / "published", work / "deck")
            if _digest(work / "deck") != state["digest"]:
                raise Conflict("复制期间工程发生变化，请重新发起修改")
            _json(work / "brief.json", dict(id=task["id"], base=base, revision=state["revision"],
                                            stage="edit", output_format="html", project=folder.name,
                                            scope=scope, title=rec["title"], playback=rec.get("playback"),
                                            intensity=rec.get("intensity"), pages=rec["pages"]))
            instructions = (
                f"# Art Director · HTML 局部修改 · 第 {state['revision']} 版\n\n"
                f"用户要求\n\n{scope.strip()}\n\n"
                "先读同目录的 brief.json。使用 Deck Art Director Skill，仅修改本任务副本 deck/。"
                "保留未指定页、作者手调参数、脚本、可编辑结构、字体和相对路径。"
                "不得使用脚手架覆盖，不改工作台原稿、记录或其他目录。"
                "把实际用到的素材放入 deck/assets，校样与检查报告放在 deck 之外。"
                "按所用 Skill 做真实渲染和视觉复核，说明改动和未核实项。"
                "完成后请用户回工作台检查并应用修改。\n"
            )
            _write(work / "task.md", instructions.encode("utf8"))
            _require_base(_state(folder, rec), base)
            rec["edit_task"] = task
            record = Path(tmp) / "next.json"
            _json(record, rec)
            target = path.parent.parent
            target.parent.mkdir(exist_ok=True)
            staged.rename(target)
            try:
                record.replace(folder / "record.json")
            except OSError:
                target.rename(staged)
                raise
        return public_task(folder, task)


def public_task(folder, task):
    """Never expose lease credentials, worker details or retry keys in the project list."""
    public = {key: task[key] for key in ("id", "base", "revision", "scope") if key in task}
    return dict(public, path=str(task_path(folder, task["id"])))


def _close_task(rec, state, revision=None):
    # Persist the receipt in the same atomic write as acceptance or cancellation.
    task = rec.pop("edit_task")
    receipt = {k: task[k] for k in ("id", "base", "revision", "candidate", "checked",
                                   "createRequest", "submitRequest", "summary", "scope") if k in task}
    lease = task.get("lease", {})
    receipt.update(state=state, host=lease.get("host"), token_hash=lease.get("token_hash"),
                   acceptedRevision=revision)
    rec.setdefault("task_history", {})[task["id"]] = receipt


def _task(folder, task_id):
    task = _record(folder).get("edit_task")
    if not task or task["id"] != task_id:
        raise Conflict("修改任务已结束或被替换，未覆盖当前稿")
    return task


def cancel(folder, task_id):
    with lock(folder):
        recover(folder)
        _task(folder, task_id)
        rec = _record(folder)
        _close_task(rec, "cancelled")
        _save_record(folder, rec)
        return {"id": folder.name}


def adopt(folder, task_id, verify):
    """Run checks on a frozen candidate without locking out a concurrent editor."""
    with lock(folder):
        state = current(folder)
        task = _task(folder, task_id)
        if task.get("lease"):
            raise Conflict("任务已经领取，请先交回候选稿，在工作台检查后接收")
        _require_base(state, task["base"])
        path = task_path(folder, task_id)
        for directory in (path.parent.parent, path.parent):
            _plain(directory)
        rec = _record(folder)
    with tempfile.TemporaryDirectory(dir=folder, prefix=".candidate-") as tmp:
        frozen = Path(tmp) / "deck"
        copy_deck(path.parent / "deck", frozen)
        digest = _digest(frozen)
        validate(frozen, (frozen / "index.html").read_bytes())
        verify(frozen, rec)
        if _digest(frozen) != digest:
            raise Conflict("候选稿在检查期间发生变化，请重新检查")
        return _commit(folder, task["base"], "接收修改任务", deck=frozen, task=task_id)
