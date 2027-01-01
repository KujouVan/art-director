"""Post-build checks on an isolated extraction in QA. Run desktop --test first."""
from pathlib import Path
from contextlib import contextmanager
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from urllib.request import build_opener, ProxyHandler

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
QA = ROOT / "QA"
SONAR = "w-0000000000000401"
CITY = "w-0000000000000402"


def clean_env(sandbox):
    home = sandbox / "profile"
    home.mkdir(exist_ok=True)
    paths = [str(Path(os.environ["SystemRoot"]) / place) for place in
             ("System32", "", "System32/WindowsPowerShell/v1.0")]
    env = dict(os.environ, HOME=str(home), USERPROFILE=str(home), PATH=os.pathsep.join(paths),
               PAD_PORT="7", PAD_DATA=str(sandbox / "wrong-directory"), PYTHONHOME="X:/unusable",
               PYTHONPATH="X:/unusable", CODEX_HOME=str(home / ".codex"))
    assert not any(shutil.which(s, path=env["PATH"]) for s in ("python","node","npm"))
    return env


def cli_files(root):
    return [str(root / "Runtime/Python/python.exe"), "-E", "-s", "-B", "-X", "utf8",
            str(root / "App/PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py")]


def cli(root, env, *args, success=True):
    if "--workspace" not in args:
        args = (*args, "--workspace", str(root / "Data"))
    result = subprocess.run([*cli_files(root), *args], capture_output=True, env=env, timeout=500)
    if not result.stdout:
        raise RuntimeError(result.stderr.decode("utf8", "replace")[-600:])
    data = json.loads(result.stdout)
    assert data["ok"] == success, data.get("error")
    return data["result"] if success else data["error"]


def startup(root):
    return [*cli_files(root)[:-1], str(root / "App/desktop/launch.py"), "--serve"]


@contextmanager
def service(root, env):
    with subprocess.Popen(startup(root), env=env, cwd=root, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            url = proc.stdout.readline().decode("utf8").strip()
            if not url.startswith("http://127.0.0.1:"):
                raise RuntimeError(proc.stderr.read().decode("utf8","replace")[-850:])
            yield url
        finally:
            _, err = proc.communicate(b"\n", timeout=30)
        assert not proc.returncode, err.decode("utf8","replace")[-500:]
    assert not (root / "Data/.server.json").exists()


def get(url, endpoint):
    with build_opener(ProxyHandler({})).open(url + endpoint, timeout=60) as r:
        return json.load(r)


def verify_files(root):
    rows = json.loads((root / "App/portable.json").read_text("utf8"))["files"]
    actual = {p.relative_to(root).as_posix() for d in ["App", "Runtime"]
              for p in (root / d).rglob("*") if p.is_file()}
    assert actual - {"App/portable.json"} == set(rows) - {"ArtDirector.exe"}
    for name, h in rows.items():
        assert hashlib.sha256((root / name).read_bytes()).hexdigest() == h, name
    print("PASS program and runtime manifest", len(rows), flush=True)


def claim(root, env, url, host, project):
    cmd = [root / "Runtime/Node/node.exe", ROOT / "PPT-Art-Director/frontend/tests/portable.mjs",
           url, root, host, project]
    r = json.loads(subprocess.check_output(cmd, env=env, timeout=95))
    assert Path(r["path"]).is_relative_to(root / "Data")
    assert Path(r["submitArgs"][-1]) == root / "Data"
    assert r["host"] == host
    print("PASS actual copied PowerShell", host, flush=True)
    return r


def round_trip(root, env, host, key):
    with service(root, env) as url:
        cap = cli(root, env, "capabilities")
        assert cap["portable"]["pythonPath"] == cli_files(root)[0]
        assert cap["portable"]["nodePath"] == str(root / "Runtime/Node/node.exe")
        conflict = subprocess.run(startup(root), env=env, input=b"\n", capture_output=True, timeout=40)
        assert conflict.returncode and "已被占用" in conflict.stderr.decode("utf8")
        original = root / "Data/studio-projects" / key / "published/index.html"
        before = original.read_bytes()
        r = claim(root, env, url, host, key)
        args = ["task-claim", key, r["id"], "--base", r["base"], "--host", "antigravity" if host == "codex" else "codex"]
        assert cli(root, env, *args, success=False)["code"] == "TASK_BUSY"
        file = Path(r["path"]).parent / "deck/index.html"
        assert file.read_bytes() == before
        after = before.replace(b"<title>", b"<title>Portable ", 1)
        assert after != before
        file.write_bytes(after)
    assert cli(root, env, "project-open", key, success=False)["code"] == "WORKBENCH_UNAVAILABLE"
    with service(root, env):
        ret = cli(root, env, *r["submitArgs"], "--summary", "便携版隔离交接测试")
        assert ret["state"] == "submitted" and original.read_bytes() == before
        args = [key, r["id"], "--candidate", ret["candidate"], "--confirm"]
        check = cli(root, env, "review-check", *args)
        assert check["state"] == "checked", check.get("checkError")
        assert original.read_bytes() == before
        accepted = cli(root, env, "review-accept", *args)
        assert accepted["state"] == "accepted" and original.read_bytes() == after
        print("PASS double-open blocked, task conflict, closed target, restart, check+accept", host, flush=True)


def snapshot(data):
    return {p.relative_to(data): hashlib.sha256(p.read_bytes()).digest()
            for p in data.rglob("*") if p.is_file()}


def junction(link, target):
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                    "New-Item -ItemType Junction -Path $env:QA_LINK -Target $env:QA_TARGET "
                    "-ErrorAction Stop | Out-Null"],
                   env=dict(os.environ, QA_LINK=str(link), QA_TARGET=str(target)),
                   timeout=20, check=True)
    assert link.resolve() == target.resolve()


def failed_start(root):
    result = subprocess.run([root / "ArtDirector.exe", "--check"], cwd=root,
                            env=clean_env(root.parent), timeout=30)
    assert result.returncode == 1, result.returncode


def launcher_checks(exe):
    # Use only the launcher to force an incomplete upgrade, without a dialog.
    with tempfile.TemporaryDirectory(dir=QA, prefix="启动 失败 ") as tmp:
        base = Path(tmp)
        app = base / "app"
        app.mkdir()
        shutil.copyfile(exe, app / "ArtDirector.exe")
        outside = base / "outside"
        outside.mkdir()
        sentinel = outside / "startup-error.txt"
        sentinel.write_bytes(b"keep")
        cache = app / "Cache"
        junction(cache, outside)
        failed_start(app)
        assert sentinel.read_bytes() == b"keep", "Cache junction"
        cache.rmdir()  # Windows removes the junction only.
        assert sentinel.is_file()

        alias = base / "alias"
        parent = base / "parent"
        child = parent / "nested"
        child.mkdir(parents=True)
        shutil.copyfile(exe, child / "ArtDirector.exe")
        junction(alias, parent)
        failed_start(alias / "nested")
        assert not (child / "Cache").exists(), "ancestor junction"

        failed_start(app)
        log = cache / sentinel.name
        expected = log.read_bytes()
        assert expected
        log.unlink()
        os.link(sentinel, log)
        failed_start(app)
        assert log.read_bytes() == expected and sentinel.read_bytes() == b"keep"
        log.unlink()
        log.mkdir()  # Final rename fails. No pending log should survive.
        failed_start(app)
        assert list(cache.iterdir()) == [log] and log.is_dir()
        print("PASS redirected paths, ordinary log, hard link and failed rename cleanup")


def rollback_check(root):
    data = root / "Data"
    before = snapshot(data)
    with tempfile.TemporaryDirectory(dir=QA, prefix="升级 中断 ") as tmp:
        trial = Path(tmp)
        shutil.copyfile(root / "ArtDirector.exe", trial / "ArtDirector.exe")
        shutil.copytree(data, trial / "Data")
        failed_start(trial)
        assert snapshot(trial / "Data") == before == snapshot(data)
    return before


def main(root):
    if not root.is_relative_to(QA) or root.name != "Art Director" or (root / "Data").exists():
        raise RuntimeError("需要 QA 下仅运行过 --test 的全新解压目录")
    launcher_checks(root / "ArtDirector.exe")
    run, = (root / "Cache/qa").glob("run-*")
    assert "PASS saved M setting restored" in (run / "test.log").read_text("utf-8-sig")
    env = clean_env(root.parent)
    shutil.copytree(run / "data", root / "Data")
    with service(root, env) as url:
        subprocess.run([root / "Runtime/Node/node.exe", HERE / "browser.mjs", url, SONAR, run / "show.html"],
                       check=True, env=env, timeout=95)
    round_trip(root, env, "codex", SONAR)
    moved = root.with_name("移动 '二' 便携版")
    assert root.resolve().is_relative_to(QA) and moved.resolve().is_relative_to(QA) and not moved.exists()
    before = rollback_check(root)
    root.rename(moved)
    assert snapshot(moved / "Data") == before
    with service(moved, env):
        assert cli(moved, env, "project-open", SONAR)["revision"] == 4
    print("PASS moved folder, previously saved revision 4", flush=True)
    round_trip(moved, env, "antigravity", SONAR)
    with service(moved, env):
        assert cli(moved, env, "project-open", SONAR)["revision"] == 5
    verify_files(moved)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--launcher"]:
        QA.mkdir(exist_ok=True)
        launcher_checks(Path(sys.argv[2]).resolve(strict=True))
    else:
        main(Path(sys.argv[1]).resolve())
