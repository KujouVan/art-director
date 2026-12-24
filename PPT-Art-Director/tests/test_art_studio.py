"""Regression coverage for target selection and isolated shared workbench intake."""

from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from PIL import Image

import app
import art_studio as studio
from scripts.studio_draft import sections


class StudioTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.root = root
        for attr, path in (
            ("DATA", root),
            ("PROJECTS", root / "projects"),
            ("LIBRARY", root / "library"),
            ("STYLES", root / "styles"),
        ):
            ctx = patch.object(app, attr, path)
            ctx.start()
            self.addCleanup(ctx.stop)

    def make(self, **kwargs):
        defaults = dict(
            title="测试", text="第一节\n内容一\n---\n第二节\n内容二", method="quick", output_format="pptx"
        )
        with patch.object(studio, "start") as start:
            result = studio.create({**defaults, **kwargs})
            folder = studio.job(result["id"])
            start.assert_called_once_with(folder, "prepare")
        return folder, studio.load(folder / "record.json")

    def make_html(self, **kwargs):
        with patch.object(studio, "DECK", self.root):
            (self.root / "scripts").mkdir(exist_ok=True)
            (self.root / "scripts/verify_deck.py").touch()
            return self.make(output_format="html", **kwargs)

    def test_html_defaults_and_explicit_static(self):
        folder, rec = self.make_html(method="chat")
        self.assertEqual((rec["intensity"], rec["expression"], rec["transition"], rec["playback"]),
                         ("standard", "auto", "auto", "manual"))
        self.assertTrue(rec["click"])
        self.assertFalse(rec["static_requested"])
        self.assertEqual(studio.load(folder / "work/brief.json")["playback"], "manual")
        with self.assertRaisesRegex(ValueError, "静态"):
            self.make_html(intensity="static")
        _, still = self.make_html(intensity="static", static_requested=True, playback="auto")
        self.assertEqual((still["click"], still["transition"], still["playback"]), (False, "none", "manual"))
        self.assertEqual(studio.html_checks(still, {}), ["--motion-policy", "static", "--playback", "manual"])
        _, ppt = self.make()
        self.assertFalse(set(ppt) & {"expression", "playback", "static_requested"})

    def test_motion_modes_reach_author_and_review(self):
        for kind in ("auto", "illustration", "layers", "graphics", "realtime"):
            with self.subTest(expression=kind):
                folder, rec = self.make_html(method="chat", playback="auto", expression=kind)
                self.assertFalse(rec["click"])
                studio.task(folder, rec)
                task = folder / "work/task.md"
                self.assertIn("先写逐页动态分镜", task.read_text("utf8"))
                studio.task(folder, dict(rec, stage="author", selected=1))
                for value in (kind, "--motion-policy layout", "--playback auto", "motion 数组"):
                    self.assertIn(value, task.read_text("utf8"))
                with self.assertRaises(ValueError):
                    studio.html_checks(rec, {})
                detail = dict(page=2, step=1, canvas=True, focus="火星", observation="没有遮住文字")
                self.assertEqual(studio.html_checks(rec, dict(motion=[detail])),
                                 ["--motion-policy", "dynamic", "--playback", "auto", "--canvas", "2:1"])
                for invalid in ([detail, detail], [dict(detail, step=-1)], [dict(detail, observation="")]):
                    with self.assertRaises(ValueError):
                        studio.html_checks(rec, dict(motion=invalid))
        for args in (dict(playback="unknown"), dict(expression="wrong")):
            with self.assertRaises(ValueError):
                self.make_html(**args)

    def test_hold_review_only_for_dynamic_html(self):
        for still in (False, True):
            folder, rec = self.make_html(method="chat", intensity="static" if still else "standard", static_requested=still)
            studio.task(folder, rec)
            task = folder / "work/task.md"
            self.assertEqual("哪些对象继续运动" in task.read_text("utf8"), not still)
            studio.task(folder, dict(rec, stage="author", selected=1))
            self.assertEqual("check_hold.mjs" in task.read_text("utf8"), not still)

    def test_quick_auto_is_offline_and_does_not_require_click(self):
        folder, rec = self.make_html(method="quick", playback="auto")
        self.assertFalse(rec["click"])
        self.assertEqual(rec["transition"], "crossfade")
        self.assertEqual(studio.html_checks(rec, {})[-2:], ["--segment", "1:0"])
        deck = folder / "work/deck"
        deck.mkdir()
        html = deck / "index.html"
        html.write_text("<style></style><deck-stage></deck-stage><script></script>", "utf8")
        studio.html_draft(deck, [("标题", ["正文"], [])], rec, studio.THEMES["atlas"])
        value = html.read_text("utf8")
        self.assertIn('data-playback="auto"', value)
        self.assertNotIn("data-step=", value)
        self.assertIn("data-fx=", value)
        self.assertNotIn('data-transition="auto"', value)

    def test_explicit_format_and_original_api(self):
        with self.assertRaises(ValueError):
            studio.create({"title": "缺少目标"})
        with self.assertRaises(ValueError):
            studio.create(
                dict(output_format="pptx", method="quick", title="应用", source={"name": "test.pptx"})
            )
        with patch.object(app, "upload_project", return_value={"id": "classic"}) as upload:
            raw = {"data": "YWJj", "name": "a.pptx", "style": "s"}
            self.assertEqual(app.Handler.action(None, "/api/project", raw)["id"], "classic")
            with self.assertRaises(ValueError):
                app.Handler.action(None, "/api/project", {**raw, "output_format": "html"})
            upload.assert_called_once_with("a.pptx", b"abc", "s", "native", False)

    def test_draft_round_trip_and_idempotent_import(self):
        folder, rec = self.make(source=None)
        studio.prepare(folder, rec)
        studio.accept(folder, rec)
        self.assertEqual(studio.listing()[0]["pages"], 2)
        self.assertFalse(app.PROJECTS.exists())
        pages = sections(folder / "input.pptx", "标题", "", folder / "pictures")
        self.assertEqual([p[0] for p in pages], ["第一节", "第二节"])
        self.assertEqual(pages[0][1], ["内容一"])

        def upload(name, data, style):
            self.assertEqual(style, "s")
            target = app.PROJECTS / "classic"
            target.mkdir(parents=True)
            (target / "project.json").write_text("{}")
            return {"id": "classic"}

        with patch.object(app, "upload_project", side_effect=upload) as importer:
            for _ in range(2):
                result = studio.post("/api/studio/import-pptx", dict(id=rec["id"], style="s"))
                self.assertEqual(result["project"], "classic")
            importer.assert_called_once()

    def test_studio_ignores_legacy_online_choices_and_never_calls_hub(self):
        args = dict(output_format="html", method="chat")
        link = "https://motionharness.top/templates/t/one?version=two"
        with patch.object(studio, "motion_hub", side_effect=AssertionError):
            for old in ({}, dict(mode="auto", online=True, scope=["ending"]),
                        dict(mode="link", templates=[link]), dict(mode="pick", templates=[link])):
                folder, rec = self.make(**args, motion_refs=old)
                self.assertEqual(rec["motion_refs"], dict(mode="auto", local=[]))
                self.assertEqual(studio.load(folder/"work/brief.json")["motion_refs"], rec["motion_refs"])
                self.assertNotIn("motion_scope", studio.record_for_browser(folder))
                for stage in ("concept", "author"):
                    studio.task(folder, dict(rec, motion_refs=old, stage=stage, selected=1))
                    task = (folder/"work/task.md").read_text("utf8")
                    self.assertNotRegex(task, "MotionHarness|motionharness|refs-motion|mh_library")
                    if stage == "author":
                        self.assertIn("text-motion.md", task)
                        self.assertIn("--frames 12", task)
                        self.assertIn("--brief", task)
                        self.assertIn("quality-review.md", task)
                    else:
                        self.assertIn("art-direction.md", task)
                        for name in ("components.mjs", "text-motion.md", "12 帧", "quality-review.md", "verify_deck.py"):
                            self.assertNotIn(name, task)
            for other in (dict(output_format="pptx"), dict(output_format="html", method="quick"),
                          dict(output_format="html", method="chat", intensity="static", static_requested=True)):
                _, rec = self.make(motion_refs=dict(mode="link", templates=[link]), **other)
                self.assertNotIn("motion_refs", rec)

    def test_local_reference_modes(self):
        args = dict(output_format="html", method="chat")
        items = [dict(id="lake", title="湖色", tags=["湖"]), dict(id="sea", title="浪花", tags=["海"])]
        with patch.object(studio, "motion_hub", side_effect=AssertionError), patch.object(studio, "library", return_value=items):
            self.assertEqual(studio.local_selection(dict(title="无匹配"))["local"], [])
            self.assertEqual([r["id"] for r in studio.local_selection(dict(title="海浪"))["local"]], ["sea"])
            with self.assertRaises(ValueError):
                self.make(**args, motion_refs=dict(mode="pick", local=["missing"]))
            folder, rec = self.make(**args, motion_refs=dict(mode="pick", local=["lake"], templates=["old"]))
            self.assertEqual(rec["motion_refs"], dict(mode="pick", local=["lake"]))
            self.assertEqual(studio.local_selection(rec)["local"][0]["id"], "lake")
            folder, rec = self.make(**args, motion_refs=dict(mode="free"))
            studio.task(folder, rec)
            self.assertEqual(studio.local_selection(rec)["local"], [])
            self.assertIn("自由创作", (folder/"work/task.md").read_text("utf8"))

    def test_atlas_studies_are_separate_and_require_explicit_sampling(self):
        import motion_atlas as atlas
        from types import SimpleNamespace
        import json

        def write(path, data):
            path.write_bytes(data)

        def frames(args, cwd, timeout):
            self.assertIn("--count", args)
            self.assertIn("12", args)
            temp = args[-1]
            temp.mkdir()
            (temp/"reference.png").touch()
            manifest = dict(references=[dict(clock="mock", frames=[{}]*12)])
            (temp/"manifest.json").write_text(json.dumps(manifest))

        hub = SimpleNamespace(normalize=lambda x: x, cached_row=lambda link: dict(title="测例"), atomic=write)
        with patch.object(studio, "motion_hub", return_value=hub), patch.object(studio, "command", side_effect=frames) as run:
            row = atlas.post("save", dict(link="demo"))
            self.assertEqual(row["state"], "queued")
            self.assertEqual(atlas.record("demo")["id"], row["id"])
            run.assert_not_called()
            self.assertEqual(atlas.studies().parent, self.root)
            with self.assertRaises(ValueError):
                atlas.folder("../outside")
            with self.assertRaises(ValueError):
                atlas.get(None, "gallery/../../app.py")
            atlas.sample(row["id"])
            done = atlas.post("sample", dict(id=row["id"]))
            self.assertEqual(done["count"], 12)
            self.assertEqual(done["state"], "ready")
            self.assertTrue(Path(done["task"]).is_file())
            self.assertFalse(done["analyzed"])
            run.assert_called_once()

    def test_docx_paragraphs_and_heading_split(self):
        path = self.root / "source.docx"
        with zipfile.ZipFile(path, "w") as z:
            z.writestr(
                "word/document.xml",
                '<w:doc xmlns:w="test"><w:p><w:r><w:t>标题</w:t></w:r></w:p><w:p><w:t>正文</w:t></w:p></w:doc>',
            )
        self.assertEqual(sections(path, "word", "", self.root), [("标题", ["正文"], [])])
        self.assertEqual(len(sections(None, "m", "# 一\n甲\n## 二\n乙", self.root)), 2)

    def test_only_publishable_files_visible(self):
        base = self.root / "decks" / "演示"
        names = (
            "index.html",
            "assets/图.png",
            "runtime/script.js",
            "assets/.temp/test.png",
            "verify/test.png",
            "original.pptx",
            "work/task.md",
            "deck.json",
            "assets/secret.py",
        )
        for name in names:
            path = base / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(b"test")
        rec = studio.listing()[0]
        self.assertEqual(rec["output_format"], "html")
        self.assertEqual(studio.deck_dir(rec["id"]), base)
        self.assertCountEqual([k for k, _ in studio.files(base)], names[:3])
        for bad in ("../index.html", "runtime/../record.json", "/source.docx", "assets/.env"):
            self.assertFalse(studio.deliverable(bad))
        with self.assertRaises(ValueError):
            studio.job("../projects")

    def test_only_accept_selected_concept_and_frozen_proof(self):
        with patch.object(studio, "DECK", self.root):
            (self.root / "scripts").mkdir()
            (self.root / "scripts/verify_deck.py").touch()
            folder, rec = self.make(output_format="html", method="chat", covers=3)
            work = folder / "work"
            with self.assertRaises(ValueError):
                studio.accept(folder, rec)
            (work / "plan.md").write_text("方案", "utf8")
            for i in range(1, 4):
                Image.new("RGB", (800, 450), (10 * i, 20, 30)).save(work / f"cover-{i}.png")
            studio.accept(folder, rec)
            (work / "plan.md").write_text("改动", "utf8")
            (work / "cover-2.png").write_bytes(b"other")
            with patch.object(studio, "start") as start:
                with self.assertRaises(ValueError):
                    studio.post("/api/studio/choose", dict(id=rec["id"], cover=4))
                studio.post("/api/studio/choose", dict(id=rec["id"], cover=2))
                start.assert_called_once_with(folder, "run")
                with self.assertRaises(ValueError):
                    studio.post("/api/studio/choose", dict(id=rec["id"], cover=1))
            self.assertEqual((work / "plan.md").read_text("utf8"), "方案")
            self.assertEqual((work / "cover-2.png").read_bytes(), (folder / "proof/cover-2.png").read_bytes())
            self.assertIn("cover-2.png", (work / "task.md").read_text("utf8"))
            with self.assertRaises(ValueError):
                studio.deck_dir(rec["id"])
            with self.assertRaises(ValueError):
                studio.post("/api/studio/import-pptx", dict(id=rec["id"]))

    def test_external_projects_never_change_original_records(self):
        record = app.PROJECTS / "old/project.json"
        record.parent.mkdir(parents=True)
        old = b'{"status":"ready","id":"old"}'
        record.write_bytes(old)
        folder, _ = self.make()
        studio.update(folder, status="running")
        self.assertEqual(studio.listing()[0]["status"], "interrupted")
        self.assertEqual(record.read_bytes(), old)
        self.assertNotIn("text", studio.listing()[0])

    def test_task_instructions_cover_both_antigravity_and_codex_hosts(self):
        with patch.object(studio, "DECK", self.root):
            (self.root / "scripts").mkdir()
            (self.root / "scripts/verify_deck.py").touch()
            html_folder, html_rec = self.make(output_format="html", method="chat", covers=1)
            studio.task(html_folder, html_rec)
            html_task = (html_folder / "work/task.md").read_text("utf8")
            self.assertIn("image-generator", html_task)
            self.assertIn("editions", html_task)
            self.assertIn("antigravity", html_task)
            self.assertIn("skills", html_task)

            pptx_folder, pptx_rec = self.make(output_format="pptx", method="chat")
            studio.task(pptx_folder, pptx_rec)
            pptx_task = (pptx_folder / "work/task.md").read_text("utf8")
            self.assertIn("draft.pptx", pptx_task)
            self.assertIn("ppt-art-director/skills/ppt-master", pptx_task)
            self.assertIn("image-generator", pptx_task)
