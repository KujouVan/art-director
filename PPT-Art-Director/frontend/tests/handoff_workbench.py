"""Exercise installed host scripts through a real workbench restart. No vendor calls."""
from contextlib import contextmanager, ExitStack
import importlib.util
import json
import os
import shutil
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
def server(workspace=None):
    workspace = workspace or data
    process = subprocess.Popen(
        [sys.executable, "-B", "-X", "utf8", "app.py"], cwd=ROOT, env=dict(env, PAD_PORT="0", PAD_DATA=str(workspace)),
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf8", errors="replace")
    try:
        for _ in range(200):
            if process.poll() is not None:
                raise RuntimeError(process.stdout.read())
            hint = workspace / ".server.json"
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


def cli(script, *args, error=None, caller=None):
    proc = subprocess.run([sys.executable, "-B", "-X", "utf8", script, *args], cwd=data,
                          env=caller or env, capture_output=True, encoding="utf8", timeout=90)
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
with tempfile.TemporaryDirectory(dir=root, prefix="handoff-test-") as tmp, ExitStack() as stack:
    base = Path(tmp).resolve()
    data = base / "当前 工作区 'A'"
    data.mkdir()
    home = base / "隔离 用户"
    env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PAD_DATA=str(data), DAD_ROOT=str(DECK))
    env.pop("PAD_PORT", None)
    codex, antigravity = install_to(home)

    # Installed skills must also work before a server exists. No prompt or task credentials.
    def assets(script, *args):
        return json.loads(subprocess.check_output([sys.executable,"-B","-X","utf8",script,"assets",*args],
                                                  env=env,cwd=data,timeout=30))

    sample = data / '公开测试 B'
    sample.mkdir()
    (sample/'封面.webp').write_bytes((ROOT.parent/'docs/demo-previews/city-shade/cover.webp').read_bytes())
    sid = assets(codex,'add',str(sample),'--type','reference')['id']
    rows = assets(antigravity,'search','--source',sid)
    assert rows == assets(codex,'search','--source',sid)
    assert rows['total'] == 1 and rows['items'][0]['permission'] == 'reference'
    assets(antigravity,'remove',sid)
    assert not (data/'.server.json').exists()
    print('PASS installed host CLIs share the same isolated resources without a running server',flush=True)
    # Keep a second live service with the same source but a different data root.
    # The external shell actively points at B while the window is showing A.
    other = base / "原工作区 B"
    old_port = stack.enter_context(server(other))
    wrong = dict(env, PAD_DATA=str(other), PAD_PORT=old_port)
    pinned = ("--workspace", str(data))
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
        mirror = other / "studio-projects" / key
        shutil.copytree(data / "studio-projects" / key, mirror)
        before = (mirror / "record.json").read_bytes()
        claim = (*take, "--host", "antigravity", "--request-id", "take-1", *pinned)
        claimed = cli(antigravity, *claim, caller=wrong)
        assert claimed["submitArgs"][-2:] == list(pinned)
        assert Path(claimed["path"]).is_relative_to(data)
        cli(codex, *take, "--host", "codex", *pinned, error="TASK_BUSY", caller=wrong)
        # The mirror has the same ids but a different file identity after copy.
        # Its original task must stay stale and unclaimed.
        duplicate = cli(codex, "task-status", key, task["id"], caller=wrong)
        assert duplicate["state"] == "stale" and not duplicate["host"], duplicate
        print("PASS isolated registrations, one project for two retries, one successful claim", flush=True)
    # Termination can leave the previous instance hint behind. A failed
    # connection must not replace the hint, start a service or touch B.
    hint = data / ".server.json"
    stale = hint.read_bytes() if hint.exists() else None
    cli(antigravity, *claim, caller=wrong, error="WORKBENCH_UNAVAILABLE")
    cli(antigravity, *claimed["submitArgs"], caller=wrong, error="WORKBENCH_UNAVAILABLE")
    assert (hint.read_bytes() if hint.exists() else None) == stale
    assert (mirror / "record.json").read_bytes() == before
    print("PASS closed workspace refused claim and submit without switching or cold start", flush=True)
    with server() as port:
        again = cli(antigravity, *claim, caller=wrong)
        assert again["path"] == claimed["path"]
        file = Path(again["path"]).parent / "deck/index.html"
        assert file.is_relative_to(data)
        file.write_text(file.read_text("utf8").replace("旧稿内容", "交接后内容"), "utf8")
        sent = cli(antigravity, *claimed["submitArgs"], "--summary", "第二页已调整，请检查标题", caller=wrong)
        assert sent["state"] == "submitted"
        assert cli(antigravity, *again["submitArgs"], "--summary", sent["summary"])["candidate"] == sent["candidate"]
        file.write_text("changed after submit", "utf8")
        assert cli(codex, "project-open", key)["revision"] == 1
        subprocess.run(["node", "tests/handoff.mjs", port, key, sys.executable, str(other), old_port],
                       cwd=ROOT / "frontend",
                       env=env, check=True, timeout=540)
    with server():
        assert cli(antigravity, "task-status", key, task["id"])["state"] == "accepted"
        assert cli(codex, "review-accept", key, task["id"], "--candidate", sent["candidate"],
                   "--confirm")["acceptedRevision"] == 2
        assert cli(antigravity, "project-open", key)["revision"] == 3
        html = (data / "studio-projects" / key / "published/index.html").read_text("utf8")
        assert "交接后内容" in html and "首页已确认" in html
        assert (mirror / "record.json").read_bytes() == before
        assert "旧稿内容" in (mirror / "published/index.html").read_text("utf8")
        print("PASS service restart, both edits intact in r3, overlapping project and task in B untouched")
