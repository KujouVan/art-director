"""The current project must survive a download, failed edit, stale task or crash."""
import errno
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
import zipfile

import app
import art_studio as studio
from scripts import deck_edits as edits


def page(title="原稿"):
    return f'''<!doctype html><html><head><title>项目</title></head><body>
<deck-stage><section class="slide"><h1>{title}</h1><img src="assets/a.png"></section>
<section class="slide" data-fx-delay=".27">第二页</section></deck-stage>
<script src="runtime/html-deck-editor.js"></script></body></html>'''


class EditTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="本地工程 ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        data = patch.object(app, "DATA", self.home)
        data.start()
        self.addCleanup(data.stop)
        self.key = "w-0123456789abcdef"
        self.folder = studio.storage() / self.key
        self.root = self.folder / "published"
        for name in ("assets", "runtime"):
            (self.root / name).mkdir(parents=True)
        self.asset = self.root / "assets/a.png"
        self.asset.write_bytes(b"old asset")
        (self.root / "runtime/html-deck-editor.js").write_bytes(b"editor")
        self.index = self.root / "index.html"
        self.index.write_text(page(), encoding="utf8")
        self.record = self.folder / "record.json"
        app.write_json(self.record, dict(id=self.key, title="示例", method="quick", stage="draft",
                       status="ready", output_format="html", intensity="standard", pages=2,
                       updated_at=1, rating=95, proof=True, samples=2))
        self.base = edits.current(self.folder)["base"]

    def test_save_reopen_zip_and_restore_are_same_project(self):
        original = self.index.read_bytes()
        saved = edits.save(self.folder, self.base, page("手改"))
        self.assertEqual(saved["revision"], 2)
        self.assertEqual(studio.deck_dir(self.key), self.root)
        self.assertEqual(self.index.read_text("utf8"), page("手改"))
        row = studio.listing()[0]
        self.assertTrue(row["review_pending"])
        self.assertFalse(row.get("proof"))
        self.assertIsNone(row.get("rating"))
        self.assertEqual(studio.load(self.record)["last_accepted_revision"], 1)
        handler = Mock(wfile=io.BytesIO())
        studio.get(handler, "/api/studio/zip/" + self.key)
        with zipfile.ZipFile(handler.wfile) as archive:
            self.assertEqual(archive.read("index.html"), self.index.read_bytes())
            self.assertEqual(set(archive.namelist()), {"index.html", "assets/a.png", "runtime/html-deck-editor.js"})
        restored = edits.restore(self.folder, saved["base"], 1)
        self.assertEqual(restored["revision"], 3)
        self.assertEqual(self.index.read_bytes(), original)
        self.assertNotEqual(restored["base"], self.base)
        self.assertEqual([v["revision"] for v in edits.history(self.folder)["versions"]], [2, 1])
        edits.restore(self.folder, restored["base"], 2)
        self.assertIn("手改", self.index.read_text("utf8"))

    def test_asset_only_change_hides_old_proof_and_rating_without_mutating_project(self):
        from scripts import project_previews
        (self.folder/"proof").mkdir()
        sheet = self.folder/"proof/sheet.png"
        sheet.write_bytes(b"old proof")
        studio.update(self.folder, proof_inputs=project_previews.inputs(self.root)[0])
        self.assertTrue(studio.record_for_browser(self.folder)["proof"])
        record = self.record.read_bytes()
        baseline = self.index.read_bytes()
        self.asset.write_bytes(b"new larger asset")
        row = studio.record_for_browser(self.folder)
        self.assertTrue(row["review_pending"])
        self.assertFalse(row["proof"])
        self.assertIsNone(row["rating"])
        with self.assertRaisesRegex(ValueError, "校样"):
            studio.get(Mock(), "/api/studio/image/" + self.key + "/sheet.png")
        self.assertEqual(record, self.record.read_bytes())
        self.assertEqual(baseline, self.index.read_bytes())
        self.assertEqual(sheet.read_bytes(), b"old proof")

    def test_stale_tab_and_changed_asset_are_not_overwritten(self):
        result = edits.save(self.folder, self.base, page("先保存"))
        with self.assertRaises(edits.Conflict):
            edits.save(self.folder, self.base, page("旧标签"))
        self.asset.write_bytes(b"external")
        with self.assertRaises(edits.Conflict):
            edits.save(self.folder, result["base"], page("过期"))
        self.assertEqual(self.index.read_text("utf8"), page("先保存"))

    def test_noop_and_invalid_inputs_do_not_create_a_version(self):
        initial = self.record.read_bytes()
        self.assertEqual(edits.save(self.folder, self.base, self.index.read_bytes().decode("utf8"))["revision"], 1)
        for bad in ("", "<html>损坏", page().replace("</deck-stage>", ""),
                    page().replace("assets/a.png", "assets/missing.png"),
                    page().replace("assets/a.png", "../secret.png"), page().replace("deck-stage", "removed")):
            with self.subTest(html=bad), self.assertRaises(ValueError):
                edits.save(self.folder, self.base, bad)
        self.assertEqual(self.record.read_bytes(), initial)
        self.assertEqual(edits.history(self.folder)["versions"], [])

    def test_failed_stage_leaves_original_and_can_retry(self):
        before = self.record.read_bytes()
        with patch.object(edits, "_write", side_effect=OSError("disk full")), self.assertRaises(OSError):
            edits.save(self.folder, self.base, page("新"))
        self.assertEqual(self.index.read_text("utf8"), page())
        self.assertEqual(self.record.read_bytes(), before)
        self.assertEqual(edits.save(self.folder, self.base, page("重试"))["revision"], 2)

    def test_low_space_stops_before_snapshot_or_task_copy(self):
        before = self.record.read_bytes()
        with patch.object(edits.shutil, "disk_usage", return_value=Mock(free=1)), \
                patch.object(edits.shutil, "copyfile", side_effect=AssertionError("partial copy")):
            self.assertEqual(edits.save(self.folder, self.base, self.index.read_bytes().decode("utf8"))["revision"], 1)
            with self.assertRaisesRegex(ValueError, "空间不足"):
                edits.save(self.folder, self.base, page("手改"))
            with self.assertRaisesRegex(ValueError, "空间不足"):
                edits.checkout(self.folder, self.base, "换图")
        self.assertEqual(self.record.read_bytes(), before)
        self.assertEqual(self.index.read_text("utf8"), page())
        self.assertFalse((self.folder / "save.pending").exists())
        self.assertFalse(list((self.folder / "tasks").glob("*")))
        self.assertEqual(edits.save(self.folder, self.base, page("手改"))["revision"], 2)

    def test_interrupted_checkout_does_not_leave_an_unregistered_copy(self):
        original = self.record.read_bytes()
        with patch.object(edits, "_json", side_effect=OSError("volume filled")), self.assertRaises(OSError):
            edits.checkout(self.folder, self.base, "调整字号")
        with patch.object(Path, "replace", side_effect=PermissionError("locked")), self.assertRaises(PermissionError):
            edits.checkout(self.folder, self.base, "调整字号")
        self.assertEqual(self.record.read_bytes(), original)
        self.assertFalse(list((self.folder / "tasks").glob("*")))
        task = edits.checkout(self.folder, self.base, "重试")
        self.assertTrue(Path(task["path"]).is_file())
        self.assertEqual(len(list((self.folder / "tasks").glob("*"))), 1)

    def test_low_space_on_legacy_import_preserves_source_and_skips_registration(self):
        source = studio.builtins() / "示例"
        edits.copy_deck(self.root, source)
        key, _, _ = next(studio.existing())
        with patch.object(edits.shutil, "disk_usage", return_value=Mock(free=1)), \
                self.assertRaisesRegex(ValueError, "空间不足"):
            studio.copy_existing(key)
        self.assertEqual((source / "index.html").read_text("utf8"), page())
        self.assertEqual(list(studio.storage().iterdir()), [self.folder])

    def test_recover_after_content_replace_before_record(self):
        with patch.object(edits, "_finish", side_effect=SystemExit()), self.assertRaises(SystemExit):
            edits.save(self.folder, self.base, page("已经落盘"))
        self.assertEqual(self.index.read_text("utf8"), page("已经落盘"))
        self.assertEqual(edits.current(self.folder)["revision"], 2)
        self.assertEqual(edits.current(self.folder)["revision"], 2)
        self.assertFalse((self.folder / "save.pending").exists())

    def test_unknown_partial_content_is_preserved(self):
        with patch.object(edits, "_finish", side_effect=SystemExit()), self.assertRaises(SystemExit):
            edits.save(self.folder, self.base, page("已经落盘"))
        self.index.write_text(page("外部修改"), "utf8")
        with self.assertRaisesRegex(ValueError, "恢复"):
            edits.current(self.folder)
        self.assertEqual(self.index.read_text("utf8"), page("外部修改"))
        self.assertTrue((self.folder / "save.pending").is_dir())

    def test_symlinks_never_read_or_replace_an_external_file(self):
        original = self.home / "outside.html"
        self.index.replace(original)
        try:
            self.index.symlink_to(original)
        except OSError as exc:
            self.skipTest(str(exc))
        with self.assertRaises(ValueError):
            edits.save(self.folder, self.base, page("别写出工程"))
        self.assertEqual(original.read_text("utf8"), page())

    def test_handoff_uses_current_not_first_work_and_rejects_late_results(self):
        edited = edits.save(self.folder, self.base, page("手改"))
        task = edits.checkout(self.folder, edited["base"], "只改第二页")
        work = Path(task["path"]).parent
        self.assertEqual((work / "deck/index.html").read_text("utf8"), page("手改"))
        self.assertEqual(json.loads((work / "brief.json").read_text("utf8"))["base"], edited["base"])
        with self.assertRaisesRegex(ValueError, "已有"):
            edits.checkout(self.folder, edited["base"], "另一个任务")
        edits.save(self.folder, edited["base"], page("继续修改"))
        with self.assertRaises(edits.Conflict):
            edits.adopt(self.folder, task["id"], Mock())
        self.assertTrue(work.is_dir())
        self.assertEqual(self.index.read_text("utf8"), page("继续修改"))
        edits.cancel(self.folder, task["id"])
        self.assertTrue(work.is_dir())

    def test_apply_checked_task_then_restore_entire_project(self):
        task = edits.checkout(self.folder, self.base, "修改第二页图片")
        deck = Path(task["path"]).parent / "deck"
        (deck / "index.html").write_text(page().replace("第二页", "更新第二页"), "utf8")
        (deck / "assets/a.png").write_bytes(b"new asset")
        with self.assertRaisesRegex(ValueError, "验收"):
            edits.adopt(self.folder, task["id"], Mock(side_effect=ValueError("验收未通过")))
        self.assertEqual(self.asset.read_bytes(), b"old asset")
        verify = Mock()
        done = edits.adopt(self.folder, task["id"], verify)
        verify.assert_called_once()
        self.assertEqual(self.asset.read_bytes(), b"new asset")
        self.assertIn("更新第二页", self.index.read_text("utf8"))
        edits.restore(self.folder, done["base"], 1)
        self.assertEqual(self.index.read_text("utf8"), page())
        self.assertEqual(self.asset.read_bytes(), b"old asset")


    def test_lost_response_retry_does_not_duplicate_history(self):
        first = edits.save(self.folder, self.base, page("已收到"))
        retry = edits.save(self.folder, self.base, page("已收到"))
        self.assertEqual(first, retry)
        self.assertEqual(len(edits.history(self.folder)["versions"]), 1)
        with self.assertRaises(edits.Conflict):
            edits.save(self.folder, self.base, page("不同内容"))

    def test_project_size_check_includes_replacement_before_writing(self):
        limit = sum(p.stat().st_size for p in self.root.rglob("*") if p.is_file()) + 10
        with patch.object(edits, "MAX_UNPACKED_BYTES", limit), self.assertRaisesRegex(ValueError, "过大"):
            edits.save(self.folder, self.base, page("X" * 2048))
        self.assertEqual(self.index.read_text("utf8"), page())
        self.assertFalse((self.folder / "save.pending").exists())

    def test_recover_interrupted_directory_swap_and_retry(self):
        saved = edits.save(self.folder, self.base, page("原稿手改"))
        rename = Path.rename

        def interrupt(path, target):
            if path.name == "new" and target == self.root:
                raise SystemExit("crash after moving the old directory")
            return rename(path, target)

        with patch.object(Path, "rename", interrupt), self.assertRaises(SystemExit):
            edits.restore(self.folder, saved["base"], 1)
        self.assertFalse(self.root.exists())
        self.assertEqual(studio.deck_dir(self.key), self.root)
        self.assertEqual(self.index.read_text("utf8"), page("原稿手改"))
        self.assertEqual(edits.current(self.folder), saved)
        edits.restore(self.folder, saved["base"], 1)
        self.assertEqual(self.index.read_text("utf8"), page())

    def test_tampered_snapshot_cannot_replace_current(self):
        edited = edits.save(self.folder, self.base, page("当前"))
        snapshot = next((self.folder / "revisions").glob("1-*/assets/a.png"))
        snapshot.write_bytes(b"broken")
        with self.assertRaisesRegex(ValueError, "恢复点"):
            edits.restore(self.folder, edited["base"], 1)
        self.assertEqual(self.index.read_text("utf8"), page("当前"))
        self.assertEqual(self.asset.read_bytes(), b"old asset")

    def test_editor_can_save_while_candidate_is_checked_but_candidate_becomes_stale(self):
        task = edits.checkout(self.folder, self.base, "改第二页")
        candidate = Path(task["path"]).parent / "deck/index.html"
        candidate.write_text(page("任务结果"), encoding="utf8")

        def verify(deck, rec):
            edits.save(self.folder, self.base, page("检查期间手改"))

        with self.assertRaises(edits.Conflict):
            edits.adopt(self.folder, task["id"], verify)
        self.assertEqual(self.index.read_text("utf8"), page("检查期间手改"))
        self.assertEqual(candidate.read_text("utf8"), page("任务结果"))

    def test_editor_reports_actual_write_error_after_space_check(self):
        from types import SimpleNamespace
        from email.message import Message
        from scripts.studio_editor import Editor
        host = "127.0.0.1:8711"
        handler = Mock(path="/save", headers=Message())
        handler.server = SimpleNamespace(host=host, token="session-one", folder=self.folder, deadline=float("inf"))
        body = page("已编辑").encode()
        for k, v in {"Host": host, "Origin": "http://" + host, "Content-Length": str(len(body)),
                     "Content-Type": "text/html", "X-Studio-Session": "session-one", "X-Studio-Base": self.base}.items():
            handler.headers[k] = v
        for failure, message in [(OSError(errno.ENOSPC, "full"), "空间不足"), (PermissionError(), "写入权限")]:
            handler.rfile = io.BytesIO(body)
            with patch.object(Path, "replace", side_effect=failure):
                Editor.do_POST(handler)
            data, status = handler.reply.call_args.args
            self.assertEqual(status, 500)
            self.assertIn(message, data["error"])
            self.assertEqual(self.index.read_text("utf8"), page())
            self.assertEqual(edits.current(self.folder)["base"], self.base)
        self.assertEqual(edits.save(self.folder, self.base, body.decode())["revision"], 2)

    def test_editor_rejects_mismatched_origin_authorization_and_extra_routes(self):
        from email.message import Message
        from scripts.studio_editor import Editor
        from types import SimpleNamespace
        handler = Mock()
        host = "127.0.0.1:8711"
        handler.server = SimpleNamespace(host=host, token="session-one", folder=self.folder, deadline=float("inf"))
        body = page("已编辑").encode()
        for change, path, status in [
            ({"Host": "other.invalid"}, "/save", 403),
            ({"Origin": "http://127.0.0.1:8765"}, "/save", 403),
            ({"X-Studio-Session": "session-two"}, "/save", 403),
            ({"X-Studio-Base": ""}, "/save", 400),
            ({"Content-Length": "200000000"}, "/save", 400),
            ({"Content-Type": "application/json"}, "/save", 400),
            ({}, "/save/another", 404),
            ({}, "/api/studio/restore", 404),
        ]:
            with self.subTest(change=change, path=path):
                headers = {"Host": host, "Origin": "http://" + host, "Content-Length": str(len(body)),
                           "Content-Type": "text/html", "X-Studio-Session": "session-one",
                           "X-Studio-Base": self.base, **change}
                handler.headers = Message()
                for field, value in headers.items():
                    handler.headers[field] = value
                handler.path = path
                handler.rfile = io.BytesIO(body)
                Editor.do_POST(handler)
                self.assertEqual(handler.reply.call_args.args[1], status)
                self.assertEqual(self.index.read_text("utf8"), page())
        handler.server.deadline = 0
        handler.path = "/save"
        Editor.do_POST(handler)
        self.assertEqual(handler.reply.call_args.args[1], 403)
