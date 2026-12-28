"""Exercise installed host scripts through a real workbench restart. No vendor calls."""
from contextlib import contextmanager
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
DECK = ROOT.parent / "Deck-Art-Director"
sys.path.insert(0, str(ROOT))
from scripts import install_skill


def install_to(home):
    spec = importlib.util.spec_from_file_location("deck_install", DECK / "scripts/install_skill.py")
    installer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(installer)
    install_skill.install_codex(home=home)
    install_skill.install_antigravity(home=home, skip_ppt_master=True, cleanup_legacy=False)
    installer.install_codex(home)
    installer.install_antigravity(home, cleanup_legacy=False)
    return (install_skill.default_codex_dest(home) / "scripts/pad_cli.py",
            install_skill.default_antigravity_dest(home) / "skills/ppt-art-director/scripts/pad_cli.py")


@contextmanager
def server():
    process = subprocess.Popen(
        [sys.executable, "-B", "-X", "utf8", "app.py"], cwd=ROOT, env=dict(env, PAD_PORT="0"),
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf8", errors="replace")
    try:
        for _ in range(200):
            if process.poll() is not None:
                raise RuntimeError(process.stdout.read())
            hint = data / ".server.json"
            if hint.is_file():
                info = json.loads(hint.read_text("utf8"))
                if info["pid"] == process.pid:
                    yield str(info["port"])
                    return
            time.sleep(.1)
        raise TimeoutError("Waiting for isolated workbench")
    finally:
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=12)
        process.stdout.close()


def cli(script, *args, error=None):
    proc = subprocess.run([sys.executable, "-B", "-X", "utf8", script, *args], cwd=data,
                          env=env, capture_output=True, encoding="utf8", timeout=90)
    assert proc.returncode == (2 if error else 0), (proc.stdout, proc.stderr)
    reply = json.loads(proc.stdout)
    assert "secret" not in proc.stdout and reply["protocol"] == 1
    if error:
        assert reply["error"]["code"] == error, reply
    else:
        assert reply["ok"], reply
        return reply["result"]


root = ROOT / "test-artifacts"
root.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root, prefix="handoff-test-") as tmp:
    data = Path(tmp).resolve()
    home = data / "隔离 用户"
    env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PAD_DATA=str(data), DAD_ROOT=str(DECK))
    env.pop("PAD_PORT", None)
    codex, antigravity = install_to(home)
    with server():
        hosts = cli(codex, "capabilities")["hosts"]
        assert all(hosts[name]["registration"] == "matched" for name in ("codex", "antigravity"))
        assert not hosts["workbuddy"]["dispatch"] and hosts["codex"]["vision"] is None
        create = ("project-create", "--title", "接力演示", "--text", "第一节\n保留首页\n---\n第二节\n旧稿内容",
                  "--pages", "2", "--request-id", "make-1")
        key = cli(codex, *create)["id"]
        assert key == cli(antigravity, *create)["id"]
        for _ in range(350):
            row = cli(antigravity, "project-open", key)
            if row["status"] == "ready":
                break
            assert row["status"] in ("waiting", "running"), row
            time.sleep(1)
        assert row.get("revision") == 1, row
        task = cli(codex, "task-create", key, "--scope", "只改第二页，保留首页", "--base", row["base"])
        take = ("task-claim", key, task["id"], "--base", row["base"])
        claimed = cli(antigravity, *take, "--host", "antigravity", "--request-id", "take-1")
        cli(codex, *take, "--host", "codex", error="TASK_BUSY")
        print("PASS isolated registrations, one project for two retries, one successful claim", flush=True)
    with server() as port:
        again = cli(antigravity, *take, "--host", "antigravity", "--request-id", "take-1")
        assert again["path"] == claimed["path"]
        file = Path(again["path"]).parent / "deck/index.html"
        assert file.is_relative_to(data)
        file.write_text(file.read_text("utf8").replace("旧稿内容", "交接后内容"), "utf8")
        sent = cli(antigravity, *again["submitArgs"], "--summary", "第二页已调整，请检查标题")
        assert sent["state"] == "submitted"
        assert cli(antigravity, *again["submitArgs"], "--summary", sent["summary"])["candidate"] == sent["candidate"]
        file.write_text("changed after submit", "utf8")
        assert cli(codex, "project-open", key)["revision"] == 1
        subprocess.run(["node", "tests/handoff.mjs", port, key, sys.executable, str(codex)], cwd=ROOT / "frontend",
                       env=env, check=True, timeout=540)
    with server():
        assert cli(antigravity, "task-status", key, task["id"])["state"] == "accepted"
        assert cli(codex, "review-accept", key, task["id"], "--candidate", sent["candidate"],
                   "--confirm")["acceptedRevision"] == 2
        assert cli(antigravity, "project-open", key)["revision"] == 3
        html = (data / "studio-projects" / key / "published/index.html").read_text("utf8")
        assert "交接后内容" in html and "首页已确认" in html
        print("PASS service restart, replaying first acceptance left revision 3 and both edits intact")
