"""Integration test with real local rendering. No models, user projects or PowerPoint."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
temp_root = ROOT / "test-artifacts"
temp_root.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="edit-test-", dir=temp_root) as tmp:
    data = Path(tmp).resolve()
    os.environ["PAD_DATA"] = str(data)
    os.environ["DAD_ROOT"] = str(ROOT.parent / "Deck-Art-Director")
    import app
    import art_studio as studio

    assert app.DATA == data != ROOT and studio.storage().parent == data and studio.builtins().parent == data
    app.initialize()
    source = studio.DECK / "decks/deep-sonar"
    external = data / "decks/旧工程"
    shutil.copytree(source, external)
    key = studio.create(dict(output_format="html", method="quick", title="接力演示", pages=2,
                             text="第一节\n清晰的标题\n---\n第二节\n展示两页"))["id"]
    folder = studio.job(key)
    deadline = time.monotonic() + 400
    while key in studio.ACTIVE and time.monotonic() < deadline:
        time.sleep(.2)
    rec = studio.load(folder / "record.json")
    assert rec["status"] == "ready", rec.get("error")
    original = (folder / "published/index.html").read_bytes()
    with app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler) as server:
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            subprocess.run(["node", "tests/edit.mjs", str(server.server_port), key],
                           cwd=ROOT / "frontend", check=True, timeout=360)

            def cli(*args):
                output = subprocess.check_output(
                    [sys.executable, "-B", "-X", "utf8", str(ROOT / "skills/ppt-art-director/scripts/pad_cli.py"), *args],
                    env={**os.environ, "PAD_PORT": str(server.server_port)}, cwd=ROOT, timeout=45)
                return json.loads(output)

            projects = cli("html-projects")
            assert next(row for row in projects if row["id"] == key)["revision"] == 5
            task = cli("html-checkout", key, "--scope", "核对恢复后的原稿")
            work = Path(task["path"]).parent
            assert work.is_relative_to(folder) and (work / "deck/index.html").read_bytes() == original
            assert json.loads((work / "brief.json").read_bytes())["stage"] == "edit"
            print("PASS CLI lists r5 and hands the restored current deck to an isolated task")
        finally:
            server.shutdown()
            t.join()
            if studio.PREVIEW:
                studio.PREVIEW.shutdown()
                studio.PREVIEW.server_close()

    assert (folder / "work/deck/index.html").read_bytes() == original
    assert (external / "index.html").read_bytes() == (source / "index.html").read_bytes()
    assert (folder / "published/index.html").read_bytes() == original
    for name, expected in [("current", "现场手改"), ("copy", "另存测试"), ("late", "过期窗口")]:
        with zipfile.ZipFile(data / f"{name}.zip") as archive:
            names = archive.namelist()
            assert "runtime/html-deck-editor.js" in names and "runtime/motion-studio.js" in names
            assert all(n == "index.html" or n.startswith(("runtime/", "assets/")) for n in names)
            html = archive.read("index.html").decode("utf8")
            assert expected in html and "X-Studio-Session" not in html and "data-studio-base" not in html
    print("PASS ZIP contents, save-as, stale tab copy, external deck and initial job unmodified")
