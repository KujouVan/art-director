"""One owner per data directory, including the installed Skill launchers."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import app

sys.path.insert(0, str(app.ROOT / "skills/ppt-art-director/scripts"))
import pad_cli
import open_workbench


class InstanceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name).resolve()
        self.meta = dict(root=app.ROOT, url="http://127.0.0.1:8765/")
        env = patch.dict(os.environ, PAD_DATA=str(self.directory), PAD_PORT="8765")
        env.start()
        self.addCleanup(env.stop)

    def test_cli_requires_explicit_choice_on_mismatch_even_with_legacy_flag(self):
        info = dict(root=str(self.directory / "other"), version="0.4.0")
        with patch.object(pad_cli, "_load_workbench_meta", return_value=self.meta), \
                patch.object(pad_cli, "_http", return_value=info), \
                patch("subprocess.run", side_effect=AssertionError("must not terminate or spawn")):
            for args in (["ensure"], ["--reclaim", "ensure"]):
                with self.assertRaisesRegex(RuntimeError, "冲突"):
                    pad_cli.main(args)

    def test_open_refuses_to_import_into_other_installation(self):
        folder = self.directory / "scripts"
        folder.mkdir()
        (self.directory / "workbench.json").write_text(
            json.dumps({**self.meta, "root": str(app.ROOT)}), encoding="utf-8")
        info = dict(version="0.4.0", root=str(self.directory), code_root=str(self.directory / "other"))
        with patch.object(open_workbench, "__file__", str(folder / "open_workbench.py")), \
                patch.object(open_workbench, "_http_json", return_value=info), \
                patch.object(sys, "argv", ["open_workbench", "--input", "file.pptx"]), \
                patch("subprocess.run", side_effect=AssertionError("cannot end a live server")), \
                patch.object(open_workbench, "import_attachment") as attach:
            with self.assertRaisesRegex(RuntimeError, "冲突"):
                open_workbench.main()
            attach.assert_not_called()

    def test_reuse_checks_both_paths_and_nondefault_port(self):
        info = dict(root=str(self.directory), code_root=str(app.ROOT), version="0.4.0")
        out = io.StringIO()
        with patch.dict(os.environ, PAD_PORT="8877"), \
                patch.object(pad_cli, "_load_workbench_meta", return_value=self.meta), \
                patch.object(pad_cli, "_http", return_value=info) as call, \
                contextlib.redirect_stdout(out), patch("subprocess.run", side_effect=AssertionError()):
            pad_cli.main(["ensure"])
        self.assertEqual(call.call_args.args[0], "http://127.0.0.1:8877/")
        self.assertEqual(Path(json.loads(out.getvalue())["root"]), self.directory)

    def test_explicit_workspace_requires_live_matching_registration_without_starting(self):
        hint = self.directory / ".server.json"
        target = str(self.directory)
        expected = dict(root=target, code_root=str(app.ROOT), instance="current", version="0.4.0")
        with patch.dict(os.environ, PAD_DATA=str(self.directory / "another"), PAD_PORT="not-a-port"), \
                patch.object(pad_cli, "_load_workbench_meta", return_value=self.meta), \
                patch.object(pad_cli, "_http") as call, \
                patch("subprocess.run", side_effect=AssertionError("unexpected bootstrap")), \
                patch("subprocess.Popen", side_effect=AssertionError("unexpected server")):
            with self.assertRaises(ValueError):
                pad_cli.ensure_server(workspace=".")
            for raw in ("", "{", '{"port":false,"instance":"current"}'):
                hint.write_text(raw, "utf8")
                with self.assertRaises(RuntimeError):
                    pad_cli.ensure_server(workspace=target)
            call.assert_not_called()
            hint.write_text(json.dumps(dict(port=8765,instance="current")), "utf8")
            for wrong in (dict(root=str(self.directory.parent)), dict(instance="old"),
                          dict(code_root=str(self.directory)), dict(code_root=None)):
                call.return_value = {**expected, **wrong}
                with self.assertRaises(RuntimeError):
                    pad_cli.ensure_server(workspace=target)
            call.return_value = expected
            result = pad_cli.ensure_server(workspace=target)
            self.assertEqual(result["instance"], "current")
            self.assertEqual(result["root"], target)
            self.assertEqual(result["url"], "http://127.0.0.1:8765/")

    def test_root_lock_precedes_recovery_and_survives_stale_file(self):
        from scripts.workbench_instance import exclusive
        with exclusive(self.directory), patch.object(app, "DATA", self.directory), \
                patch.object(app, "initialize") as initialize:
            with self.assertRaisesRegex(RuntimeError, "占用"):
                app.serve()
            initialize.assert_not_called()
            with exclusive(self.directory / "different"):
                pass
        with exclusive(self.directory):
            pass

    def test_port_conflict_cannot_trigger_recovery(self):
        with patch.object(app, "DATA", self.directory), patch.object(app, "initialize") as initialize, \
                patch.object(app, "ThreadingHTTPServer", side_effect=OSError("occupied")):
            with self.assertRaisesRegex(OSError, "occupied"):
                app.serve()
            initialize.assert_not_called()
