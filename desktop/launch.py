"""Host the single-window workbench from source or a relocatable M5 build."""
import argparse
import ctypes
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
PORTABLE = (ROOT / "portable.json").is_file()
if PORTABLE:
    import portable_runtime as portable
    CACHE = portable.CACHE
else:
    from build import CACHE, build

PPT = ROOT / "PPT-Art-Director"
DECK = ROOT / "Deck-Art-Director"
PROJECT = "w-0000000000000401"
SAMPLES = (
    ("w-0000000000000403", "quiet-hours", "闭馆前的九十分钟"),
    ("w-0000000000000402", "city-shade", "树荫下的一公里"),
    (PROJECT, "deep-sonar", "深海声呐"),
)


def prepare(data, cache):
    home = cache / "home"
    temp = cache / "temp"
    for p in (home, temp, data):
        if p.resolve() != p.absolute():
            raise ValueError("试用版目录不能指向外部链接")
        p.mkdir(exist_ok=True, parents=True)
    os.environ.update(PAD_DATA=str(data), DAD_ROOT=str(DECK), PAD_PORT="0",
                      PAD_PPT_MASTER_DIR=str(PPT / "vendor" / "ppt-master"),
                      HOME=str(home), USERPROFILE=str(home), CODEX_HOME=str(home / ".codex"),
                      TMP=str(temp), TEMP=str(temp))
    tempfile.tempdir = str(temp)
    sys.path.insert(0, str(PPT))
    os.chdir(PPT)


def sample(key, slug, title):
    import art_studio as studio
    from scripts import deck_edits, project_previews
    store = studio.storage()
    store.mkdir(exist_ok=True, parents=True)
    project = store / key
    if project.resolve() != project.absolute():
        raise ValueError("项目路径无效")
    if project.exists():
        return
    with tempfile.TemporaryDirectory(dir=store) as tmp:
        seed = Path(tmp) / "project"
        dest = seed / "published"
        deck_edits.copy_files(studio.files(DECK / "decks" / slug), dest)
        pages = deck_edits.validate(dest, (dest / "index.html").read_bytes())
        record = dict(id=key, title=title, pages=pages, output_format="html",
                      method="copy", stage="draft", status="ready", review_pending=True,
                      revision=1, revision_reason="内置示例副本", updated_at=time.time())
        (seed / "record.json").write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
        seed.rename(project)
    previews = project_previews.directory(key)
    previews.mkdir(parents=True, exist_ok=True)
    for name in ("cover.webp", "motion.webp"):
        source = ROOT / "docs" / "demo-previews" / slug / name
        if source.exists() and not (previews / name).exists():
            shutil.copyfile(source, previews / name)
    (previews / "inputs.txt").write_text(project_previews.inputs(project / "published")[0], "ascii")


def seed_examples(data):
    # Seed once. Deleting a sample in the UI must survive a restart.
    marker = data / ".m4-samples-v2"
    if marker.exists():
        return
    # Match the public source edition's font setup, only on initial creation.
    # Do not install a system font or merge anything into a user's catalog.
    fonts = data / "library/fonts"
    if PORTABLE and not fonts.exists():
        import pad_fonts
        pad_fonts.import_fonts(DECK / "decks/city-shade/assets/fonts", fonts)
    for key, slug, title in SAMPLES:
        sample(key, slug, title)
    marker.touch(exist_ok=False)


def start(args):
    run = CACHE
    data = portable.DATA if PORTABLE else ROOT / "M4-Workspace"
    if PORTABLE:
        portable.configure()
        status = portable.diagnostics()
        if args.check:
            import PIL, yaml, pptx, fontTools, jsonschema, pathops, uharfbuzz, pypdf
            portable.write_report(status)
            return
    if args.test:
        (CACHE / "qa").mkdir(exist_ok=True, parents=True)
        run = Path(tempfile.mkdtemp(dir=CACHE / "qa", prefix="run-"))
        print("QA", run, flush=True)
        data = run / "data"
    if args.test or args.smoke:
        os.environ["AD_TEST"] = "1"
    exe = portable.WINDOW if PORTABLE else build()
    native_env = os.environ.copy()
    # Only the read-only registration check needs the real profile. The service,
    # subprocesses and tests keep their isolated HOME and CODEX_HOME.
    registration_home = None if args.test else Path.home()
    prepare(data, run)
    import app
    from scripts import workbench_instance, deck_edits
    if app.DATA != data:
        raise RuntimeError("未能隔离数据目录")
    with workbench_instance.exclusive(data), app.ThreadingHTTPServer(
            ("127.0.0.1", 0), app.Handler, bind_and_activate=False) as server:
        server.registration_home = registration_home
        server.portable_status = status if PORTABLE else None
        server.allow_reuse_address = False
        server.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        server.server_bind()
        server.server_activate()
        if PORTABLE:
            portable.directory(data / "Settings")
            if not args.test:
                portable.write_report(status)
        app.initialize()
        seed_examples(data)
        project = data / "studio-projects" / PROJECT
        with workbench_instance.advertise(data, server):
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                home = f"http://127.0.0.1:{server.server_port}/"
                if args.serve:
                    # Windows can block a child's stdin probing while the parent
                    # waits on the same pipe. The control channel is not job input.
                    control = os.dup(sys.stdin.fileno())
                    with open(os.devnull, "rb") as empty:
                        os.dup2(empty.fileno(), sys.stdin.fileno())
                    print(home, flush=True)
                    with os.fdopen(control, "rb") as reader:
                        reader.readline()
                    return
                if PORTABLE and not (args.test or args.smoke):
                    if args.web or not status["webview"] or not status["dotnet"]:
                        portable.browser_session(home, "" if args.web else
                            "未检测到可用的 WebView2 或 .NET Framework，桌面窗口暂不可用。")
                        return
                def window(mode):
                    config = dict(home=home, data=str(data), profile=str(run / "webview"), mode=mode,
                                  portable=PORTABLE,
                                  qa=str(run) if args.test or args.smoke else "")
                    result = subprocess.run([str(exe)], env=native_env, input=json.dumps(config).encode("ascii"),
                                            timeout=150 if mode else None)
                    if result.returncode:
                        raise RuntimeError("桌面窗口退出异常，请查看测试报告或窗口提示")
                if args.test:
                    window("exercise")
                    state = deck_edits.current(project)
                    html = (project / "published/index.html").read_text("utf-8")
                    assert state["revision"] == 2 and "声呐验证" in html
                    for text in (html, (run / "show.html").read_text("utf-8")):
                        assert "声呐验证" in text
                        assert not any(s in text for s in ("X-Studio-Session", "data-studio-base=", "#edit=", "m4Desktop"))
                    import zipfile
                    with zipfile.ZipFile(run / "copy.zip") as archive:
                        index = next(n for n in archive.namelist() if n.split("/")[-1] == "index.html")
                        assert "声呐验证" in archive.read(index).decode("utf-8")
                        assert any(n.endswith("runtime/html-deck-editor.js") for n in archive.namelist())
                    with zipfile.ZipFile(run / "draft.pptx") as archive:
                        assert "ppt/slides/slide2.xml" in archive.namelist() and archive.testzip() is None
                    window("reopen")
                    assert deck_edits.current(project)["revision"] == 2
                    print("PASS saved v2, clean HTML, reopened v2", flush=True)
                    if args.browser:
                        subprocess.run(["node.exe", str(ROOT / "desktop" / "browser.mjs"), home,
                                        PROJECT, str(run / "show.html")], check=True, timeout=65)
                        window("handoff")
                        assert deck_edits.current(project)["revision"] == 4
                        assert "关窗保存" in (project / "published/index.html").read_text("utf-8")
                        print("PASS WebView2 v2 → browser v3 → WebView2 v4", flush=True)
                else:
                    window("smoke" if args.smoke else "")
            finally:
                server.shutdown()
                worker.join(timeout=2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--test", action="store_true", help="exercise a disposable project")
    group.add_argument("--smoke", action="store_true", help="open the trial workspace and close without edits")
    group.add_argument("--serve", action="store_true", help="run a local integration check until stdin closes")
    if PORTABLE:
        group.add_argument("--web", action="store_true", help="open in the default browser")
        group.add_argument("--check", action="store_true", help="write Cache/diagnostics.json and exit")
    if not PORTABLE:
        parser.add_argument("--browser", action="store_true", help="also test round trip in Edge with --test")
    parser.set_defaults(browser=False)
    try:
        options = parser.parse_args()
        if options.browser and not options.test:
            parser.error("--browser requires --test")
        start(options)
    except Exception as exc:
        if sys.stderr is not None:
            raise
        ctypes.windll.user32.MessageBoxW(None, str(exc)[:1500], "Art Director", 0x10)
        sys.exit(1)
