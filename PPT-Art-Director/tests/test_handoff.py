"""Cross-host HTML tasks on disposable source projects. No model is contacted."""
import concurrent.futures
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import uuid

import app
import art_studio as studio
from scripts import deck_edits as edits, handoff
from tests.test_deck_edits import page


class HandoffTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="交接 用户 ")
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name).resolve()
        root = patch.object(app, "DATA", self.data)
        root.start()
        self.addCleanup(root.stop)
        self.folder = self.make_project()
        self.index = self.folder / "published/index.html"
        self.base = edits.current(self.folder)["base"]
        self.task = edits.checkout(self.folder, self.base, "调整标题")
        self.credentials = dict(secret="1" * 64, base=self.base)

    def make_project(self):
        key = "w-" + uuid.uuid4().hex[:16]
        folder = studio.storage() / key
        deck = folder / "published"
        (deck / "runtime").mkdir(parents=True)
        (deck / "assets").mkdir()
        (deck / "assets/a.png").write_bytes(b"example")
        (deck / "runtime/html-deck-editor.js").write_bytes(b"editor")
        (deck / "index.html").write_text(page(), "utf8")
        app.write_json(folder / "record.json", dict(id=key, title="临时项目", method="quick", pages=2,
                       status="ready", output_format="html", updated_at=1, stage="draft"))
        return folder

    def call(self, op, error=None, **fields):
        data = dict(protocol=1, operationId=uuid.uuid4().hex, op=op, project=self.folder.name, task=self.task["id"])
        data.update(fields)
        result = handoff.handle(data)
        self.assertEqual(result["protocol"], 1)
        self.assertEqual(result["operationId"], data["operationId"])
        if error:
            self.assertFalse(result["ok"], result)
            self.assertEqual(result["error"]["code"], error, result)
            return result["error"]
        self.assertTrue(result["ok"], result)
        return result["result"]

    def claim(self):
        result = self.call("task.claim", host="codex", **self.credentials)
        work = Path(result["path"]).parent
        self.assertNotEqual(work, Path(self.task["path"]).parent)
        self.assertEqual((work / "deck/index.html").read_bytes(), self.index.read_bytes())
        (work / "deck/index.html").write_text(page("新标题"), "utf8")
        return work

    def submit(self):
        self.claim()
        return self.call("task.submit", **self.credentials)["candidate"]

    def test_one_claimant_per_project_and_no_leaking_grants(self):
        def race(i):
            return handoff.handle(dict(protocol=1, operationId=uuid.uuid4().hex, op="task.claim",
                project=self.folder.name, task=self.task["id"], host=["workbuddy", "antigravity"][i],
                secret=str(i + 1) * 64, base=self.base))
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            replies = list(pool.map(race, [0, 1]))
        self.assertEqual(sum(r["ok"] for r in replies), 1)
        self.assertEqual(next(r["error"]["code"] for r in replies if not r["ok"]), "TASK_BUSY")
        status = self.call("task.status")
        self.assertEqual(status["state"], "claimed")
        for obj in (status, self.call("project.open"), studio.listing(), replies):
            serialized = json.dumps(obj)
            for word in ("1" * 64, "2" * 64, "secret", "token_hash", "claimRequest"):
                self.assertNotIn(word, serialized)
        self.assertNotIn("token_hash", Path(self.task["path"]).read_text("utf8"))
        with self.assertRaises(ValueError):
            edits.adopt(self.folder, self.task["id"], lambda *_: None)
        second = self.make_project()
        task = edits.checkout(second, edits.current(second)["base"], "改下一份")
        self.call("task.claim", project=second.name, task=task["id"], host="dsh", base=task["base"], secret="3"*64)

    def test_claim_and_submit_retries_freeze_candidate_until_explicit_acceptance(self):
        args = dict(host="antigravity", operationId="req-1", **self.credentials)
        first = self.call("task.claim", **args)
        self.assertEqual(self.call("task.claim", **args)["path"], first["path"])
        self.call("task.claim", "TASK_BUSY", **{**args, "secret": "2"*64})
        path = Path(first["path"]).parent / "deck/index.html"
        self.call("task.submit", "NO_CHANGES", **self.credentials)
        path.write_text(page("第二页"), "utf8")
        self.call("task.submit", "INVALID_GRANT", secret="2"*64, base=self.base)
        sent = self.call("task.submit", operationId="req-2", summary="仅改标题", **self.credentials)
        self.assertEqual(sent["state"], "submitted")
        same = self.call("task.submit", operationId="req-2", summary="仅改标题", **self.credentials)
        self.assertEqual(sent["candidate"], same["candidate"])
        self.call("task.submit", "REQUEST_MISMATCH", operationId="req-2", summary="其他", **self.credentials)
        path.write_text(page("提交后偷改"), "utf8")
        self.assertEqual(self.index.read_text("utf8"), page())
        candidate = sent["candidate"]
        review = dict(candidate=candidate, confirm=True)
        self.call("review.accept", "CHECK_REQUIRED", **review)
        self.call("review.check", "CONFIRM_REQUIRED", candidate=candidate)
        with patch.object(studio, "check_modified_deck") as check:
            checked = self.call("review.check", **review)
            self.assertEqual(checked["technical"], "passed")
            self.assertEqual(checked["visual"], "pending")
            self.call("review.check", **review)
            check.assert_called_once()
        self.assertEqual(self.index.read_text("utf8"), page())
        self.call("review.accept", "CANDIDATE_CHANGED", candidate="e"*64, confirm=True)
        for _ in range(2):
            result = self.call("review.accept", **review)
            self.assertEqual(result["acceptedRevision"], 2)
        self.assertEqual(self.call("task.status")["state"], "accepted")
        self.assertEqual(self.index.read_text("utf8"), page("第二页"))
        self.assertEqual(len(edits.history(self.folder)["versions"]), 1)
        self.assertTrue(app.read_json(self.folder / "record.json")["review_pending"])
        self.assertEqual(self.call("task.submit", operationId="req-2", summary="仅改标题",
                                   **self.credentials)["state"], "accepted")

    def test_expiry_then_cancellation_never_steals_or_reuses_an_attempt(self):
        work = self.claim()
        with patch("time.time", return_value=time.time() + 86400):
            self.assertEqual(self.call("task.status")["state"], "expired")
            self.call("task.submit", "LEASE_EXPIRED", **self.credentials)
            self.call("task.claim", "TASK_BUSY", host="workbuddy", **self.credentials)
        self.call("task.cancel", "CONFIRM_REQUIRED")
        self.call("task.cancel", confirm=True)
        replacement = edits.checkout(self.folder, self.base, "重做")
        self.call("task.cancel", confirm=True)
        self.call("task.submit", "TASK_CLOSED", **self.credentials)
        self.assertEqual(self.call("task.status")["state"], "cancelled")
        self.assertEqual(self.call("task.status", task=replacement["id"])["state"], "pending")
        self.assertEqual((work / "deck/index.html").read_text("utf8"), page("新标题"))
        self.assertEqual(self.index.read_text("utf8"), page())

    def test_stale_result_is_preserved_but_not_published(self):
        work = self.claim()
        edits.save(self.folder, self.base, page("手动"))
        self.call("task.submit", "REVISION_CONFLICT", **self.credentials)
        self.assertEqual(self.call("task.status")["state"], "stale")
        self.assertEqual(self.index.read_text("utf8"), page("手动"))
        self.assertEqual((work / "deck/index.html").read_text("utf8"), page("新标题"))

    def test_render_and_user_edit_can_overlap(self):
        candidate = self.submit()
        started, finish = threading.Event(), threading.Event()
        def verify(deck, rec):
            started.set()
            self.assertTrue(finish.wait(5))
        with patch.object(studio, "check_modified_deck", side_effect=verify), \
                concurrent.futures.ThreadPoolExecutor(2) as pool:
            check = pool.submit(self.call, "review.check", "REVISION_CONFLICT", candidate=candidate, confirm=True)
            try:
                self.assertTrue(started.wait(3))
                self.call("review.check", "CHECK_BUSY", candidate=candidate, confirm=True)
                edits.save(self.folder, self.base, page("手动"))
            finally:
                finish.set()
            check.result()
        self.assertEqual(self.index.read_text("utf8"), page("手动"))

    def test_bad_technical_check_and_changed_candidate_are_not_accepted(self):
        candidate = self.submit()
        review = dict(candidate=candidate, confirm=True)
        with patch.object(studio, "check_modified_deck", side_effect=ValueError("预览失败")):
            self.call("review.check", "CHECK_FAILED", **review)
        self.assertEqual(self.call("task.status")["technical"], "failed")
        self.call("review.accept", "CHECK_REQUIRED", **review)
        with patch.object(studio, "check_modified_deck"):
            self.call("review.check", **review)
        frozen = Path(self.task["path"]).parents[1] / "candidate/deck/index.html"
        frozen.write_text(page("其他结果"), "utf8")
        self.call("review.accept", "CANDIDATE_CHANGED", **review)
        self.assertEqual(self.index.read_text("utf8"), page())

    def test_copy_does_not_claim_and_old_manual_work_is_preserved(self):
        target = Path(self.task["path"]).parent / "deck/index.html"
        target.write_text(page("文件交接"), "utf8")
        self.call("task.claim", "MANUAL_CHANGES", host="codex", **self.credentials)
        self.assertEqual(self.call("task.status")["state"], "pending")
        edits.adopt(self.folder, self.task["id"], lambda *_: None)
        self.assertEqual(self.call("task.status")["state"], "accepted")
        self.assertEqual(self.index.read_text("utf8"), page("文件交接"))

    def test_invalid_request_and_unsupported_protocol(self):
        self.call("project.open", "PROTOCOL_MISMATCH", protocol=2)
        self.call("project.open", "PROTOCOL_MISMATCH", protocol=True)
        self.call("project.open", "INVALID_REQUEST", project="../")
        self.call("task.claim", "INVALID_REQUEST", host="any", **self.credentials)
        self.call("task.claim", "REVISION_CONFLICT", host="codex", secret="1"*64, base="0"*64)
        self.call("task.submit", "CLAIM_REQUIRED", **self.credentials)
        self.call("task.status", "INVALID_REQUEST", task=None)
        self.call("task.run", "UNKNOWN_OPERATION")
        self.assertEqual(self.call("task.status")["state"], "pending")

    def test_create_operations_do_not_repeat_stages_or_ignore_request_mismatch(self):
        fields = dict(operationId="create-9", title="准备提案", text="标题", method="chat")
        with patch.object(studio, "start") as start:
            first = self.call("project.create", **fields)
            self.assertEqual(self.call("project.create", **fields), first)
            self.call("project.create", "REQUEST_MISMATCH", **{**fields, "text": "替换正文"})
            start.assert_called_once()
            self.assertEqual(self.call("project.open", project=first["id"])["stage"], "concept")
            self.call("task.create", "INVALID_REQUEST", project=first["id"], scope="跳过封面", base=self.base)
            self.call("project.create", "INVALID_REQUEST", title="不准后台", method="codex")
        args = dict(operationId="task-5", base=self.base, scope="只改标题")
        self.call("task.create", "TASK_BUSY", **args)
        self.call("task.cancel", confirm=True)
        new = self.call("task.create", **args)
        self.assertEqual(self.call("task.create", **args)["id"], new["id"])
        self.call("task.create", "REQUEST_MISMATCH", **{**args, "scope": "偷偷换范围"})
        self.call("task.cancel", task=new["id"], confirm=True)
        self.assertEqual(self.call("task.create", **args)["state"], "cancelled")

    def test_capabilities_do_not_assume_login_or_run_models(self):
        with patch.object(Path, "home", return_value=self.data), \
                patch.object(studio.executor, "find_codex_executable", return_value=None), \
                patch.object(studio, "run_agent") as run:
            hosts = self.call("capabilities")["hosts"]
            self.assertFalse(hosts["codex"]["cliFound"])
            self.assertEqual(hosts["antigravity"]["registration"], "missing")
            self.assertFalse(any(item["dispatch"] for item in hosts.values()))
            self.assertTrue(all(item["copy"] and item["vision"] is None and item["modelReady"] is None
                                for item in hosts.values()))
            self.call("task.dispatch", "CONFIRM_REQUIRED", host="codex", base=self.base)
            for host in ("workbuddy", "codex"):
                self.call("task.dispatch", "HOST_UNAVAILABLE", host=host, confirm=True, base=self.base)
            self.assertEqual(self.call("task.status")["state"], "pending")
            run.assert_not_called()

    def test_registration_reads_only_desktop_profile_and_no_private_config_fields(self):
        from types import SimpleNamespace
        profile = self.data / "主 用户"
        skills = profile / ".codex/skills"
        ppt, deck = skills / "ppt-art-director", skills / "deck-art-director"
        server = SimpleNamespace(registration_home=profile)
        payload = dict(op="capabilities", protocol=1, operationId="inspect")

        def check(expected):
            with patch.object(Path, "home", return_value=self.data / "isolated"):
                info = studio.post("/api/studio/handoff", payload, server=server)["result"]
            self.assertEqual(info["workspace"], str(self.data))
            self.assertNotIn("not-for-ui", json.dumps(info))
            host = info["hosts"]["codex"]
            self.assertEqual(host["registration"], expected)
            self.assertEqual(info["hosts"]["antigravity"]["registration"], "missing")
            return host

        self.assertFalse(check("missing")["pptSkill"])
        deck.mkdir(parents=True)
        (deck / "SKILL.md").write_text("local", "utf8")
        self.assertTrue(check("partial")["deckSkill"])
        ppt.mkdir()
        (ppt / "SKILL.md").write_text("local", "utf8")
        meta = ppt / "workbench.json"
        meta.write_text("{", "utf8")
        self.assertIsNone(check("unverified")["binding"])
        old = self.data / "旧工作台"
        app.write_json(meta, dict(root=str(old), edition="codex", version=handoff.VERSION, secret="not-for-ui"))
        before = meta.read_bytes()
        self.assertEqual(check("mismatch")["binding"], str(old))
        self.assertEqual(meta.read_bytes(), before)
        app.write_json(meta, dict(root=str(studio.ROOT), edition="codex", version=handoff.VERSION))
        check("modified")
        self.assertFalse(old.exists())

    def test_changed_instance_cannot_claim_even_the_same_task(self):
        from types import SimpleNamespace
        data = dict(protocol=1, operationId="same", op="task.claim", project=self.folder.name,
                    task=self.task["id"], host="codex", workspaceInstance="old", **self.credentials)
        server = SimpleNamespace(instance_id="new")
        result = studio.post("/api/studio/handoff", data, server=server)
        self.assertEqual(result["error"]["code"], "WORKSPACE_CHANGED")
        self.assertEqual(self.call("task.status")["state"], "pending")
        data["workspaceInstance"] = "new"
        self.assertTrue(studio.post("/api/studio/handoff", data, server=server)["ok"])

    def test_dispatch_is_single_shot_and_only_returns_a_candidate(self):
        import sys
        started, release = threading.Event(), threading.Event()

        def worker(attempt):
            started.set()
            self.assertTrue(release.wait(5))
            (attempt / "work/deck/index.html").write_text(page("独立任务"), "utf8")

        args = dict(host="codex", base=self.base, confirm=True, operationId="dispatch-1")
        with patch.object(studio.executor, "find_codex_executable", return_value=sys.executable), \
                patch.object(studio, "run_agent", side_effect=worker) as run:
            try:
                result = self.call("task.dispatch", **args)
                self.assertTrue(result["background"])
                self.assertTrue(started.wait(4))
                self.call("task.dispatch", **args)
                run.assert_called_once()
                self.call("task.dispatch", "TASK_BUSY", **{**args, "operationId":"another"})
            finally:
                release.set()
            for _ in range(150):
                status = self.call("task.status")
                if status["state"] != "claimed":
                    break
                time.sleep(.02)
            self.assertEqual(status["state"], "submitted", status)
            self.assertEqual(self.call("task.dispatch", **args)["state"], "submitted")
            self.assertEqual(self.index.read_text("utf8"), page())
            run.assert_called_once()

    def test_background_interruption_does_not_relaunch_or_invalidate_external_hosts(self):
        from scripts import agent_tasks
        agent_tasks.claim(self.folder, self.task["id"], self.base, "codex", "launch", "1"*64, background=True)
        with patch.object(agent_tasks, "_PROCESS", "new-process"), patch.object(studio, "run_agent") as run:
            self.assertEqual(self.call("task.status")["state"], "interrupted")
            status = self.call("task.dispatch", host="codex", base=self.base, operationId="launch", confirm=True)
            self.assertEqual(status["state"], "interrupted")
            self.call("task.submit", "LEASE_EXPIRED", **self.credentials)
            run.assert_not_called()
        self.call("task.cancel", confirm=True)
        self.task = edits.checkout(self.folder, self.base, "换宿主")
        self.claim()
        with patch.object(agent_tasks, "_PROCESS", "new-process"):
            self.assertEqual(self.call("task.submit", **self.credentials)["state"], "submitted")

    def test_claim_during_manual_verification_cannot_be_overwritten(self):
        work = Path(self.task["path"]).parent / "deck/index.html"
        work.write_text(page("待提交"), "utf8")
        def verify(*_):
            work.write_text(page(), "utf8")
            self.claim()
        with self.assertRaises(edits.Conflict):
            edits.adopt(self.folder, self.task["id"], verify)
        self.assertEqual(self.index.read_text("utf8"), page())
        self.assertEqual(self.call("task.status")["state"], "claimed")

    def test_checked_proof_expires_on_asset_only_change(self):
        from scripts.agent_tasks import Problem, download
        candidate = self.submit()

        def write_proof(deck, rec):
            audit = deck.parent / "audit"
            audit.mkdir()
            (audit / "contact-sheet.png").write_bytes(b"preview")

        with patch.object(studio, "check_modified_deck", side_effect=write_proof):
            self.assertTrue(self.call("review.check", confirm=True, candidate=candidate)["sheet"])
        args = (self.folder, self.task["id"], candidate, "task-proof")
        self.assertEqual(download(*args)[0], b"preview")
        (self.folder / "published/assets/a.png").write_bytes(b"changed")
        stale = self.call("task.status")
        self.assertEqual(stale["state"], "stale")
        self.assertFalse(stale.get("sheet"))
        self.assertFalse(studio.record_for_browser(self.folder)["edit_task"].get("sheet"))
        with self.assertRaises(Problem):
            download(*args)
        self.call("review.accept", "REVISION_CONFLICT", confirm=True, candidate=candidate)

    def test_changed_assets_block_check_and_leave_candidate_downloadable(self):
        candidate = self.submit()
        (self.folder / "published/assets/a.png").write_bytes(b"changed")
        self.call("review.check", "REVISION_CONFLICT", confirm=True, candidate=candidate)
        self.assertEqual(self.call("task.status")["state"], "stale")
        from scripts.agent_tasks import download
        import io
        import zipfile
        raw, mime, _ = download(self.folder, self.task["id"], candidate, "candidate")
        self.assertEqual(mime, "application/zip")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            self.assertEqual(archive.read("assets/a.png"), b"example")
            self.assertNotIn("brief.json", archive.namelist())

    def test_client_refuses_old_workbench_before_claim_or_receipt(self):
        import sys
        import contextlib
        import io
        sys.path.insert(0, str(app.ROOT / "skills/ppt-art-director/scripts"))
        try:
            import pad_cli
        finally:
            sys.path.pop(0)
        output = io.StringIO()
        with patch.object(pad_cli, "ensure_server", return_value={"version": "0.4.0"}), \
                patch.object(pad_cli, "_http") as http, patch.object(Path, "home", return_value=self.data), \
                contextlib.redirect_stdout(output), self.assertRaises(SystemExit):
            pad_cli.main(["task-claim", self.folder.name, self.task["id"], "--base", self.base, "--host", "codex"])
        self.assertEqual(json.loads(output.getvalue())["error"]["code"], "PROTOCOL_MISMATCH")
        http.assert_not_called()
        self.assertFalse((self.data / ".art-director").exists())

    def test_original_m1_file_task_stays_usable_without_auto_upgrade(self):
        rec = app.read_json(self.folder / "record.json")
        rec["edit_task"].pop("scope")
        app.write_json(self.folder / "record.json", rec)
        task = self.call("task.status")
        self.assertEqual(task["state"], "pending")
        self.call("task.claim", "MANUAL_ONLY", host="other", **self.credentials)
        (Path(task["path"]).parent / "deck/index.html").write_text(page("旧任务"), "utf8")
        edits.adopt(self.folder, task["id"], lambda *_: None)
        self.assertEqual(self.index.read_text("utf8"), page("旧任务"))

    def test_failure_after_freeze_reuses_only_identical_content(self):
        work = self.claim()
        with patch.object(edits, "_save_record", side_effect=OSError("full")):
            self.call("task.submit", "WORKSPACE_ERROR", **self.credentials)
        self.assertEqual(self.call("task.status")["state"], "claimed")
        (work / "deck/index.html").write_text(page("改过"), "utf8")
        self.call("task.submit", "CANDIDATE_CHANGED", **self.credentials)
        (work / "deck/index.html").write_text(page("新标题"), "utf8")
        self.assertEqual(self.call("task.submit", **self.credentials)["state"], "submitted")

    def test_interrupted_acceptance_recovery_preserves_task_receipt(self):
        digest = self.submit()
        args = dict(confirm=True, candidate=digest)
        with patch.object(studio, "check_modified_deck"):
            self.call("review.check", **args)
        with patch.object(edits, "_finish", side_effect=SystemExit()), self.assertRaises(SystemExit):
            self.call("review.accept", **args)
        self.assertEqual(self.call("task.status")["acceptedRevision"], 2)
        self.assertEqual(self.call("review.accept", **args)["acceptedRevision"], 2)
        self.assertEqual(self.index.read_text("utf8"), page("新标题"))
        self.assertEqual(len(edits.history(self.folder)["versions"]), 1)
