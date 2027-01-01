"""Build the Windows x64 portable ZIP. No source or personal data directories are copied whole."""
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

from build import HERE, ROOT, DLLS, build, run

CACHE = ROOT / ".tmp/m5"
OUT = ROOT / "dist/ArtDirector-Portable-win-x64.zip"
PREFIX = "Art Director/"
EMBED = "python-3.11.9-embed-amd64.zip"
PY_HASH = "009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b"
NODE_HASH = "ba4e6d110e8c1592a1ecd390f6b05f3da124b13871a5be62b341a07a853c6c32"
LICENSE_HASH = "ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9"
PPT = "PPT-Art-Director"
DECK = "Deck-Art-Director"
DEMO = ("deep-sonar", "city-shade", "quiet-hours")


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def checked(path, expected):
    if digest(path.read_bytes()) != expected:
        raise RuntimeError(f"构建输入与版本清单不一致，停止打包。{path.name}")
    return path


def dependencies():
    CACHE.mkdir(parents=True, exist_ok=True)
    python = CACHE / EMBED
    if not python.exists():
        with tempfile.TemporaryDirectory(dir=CACHE) as work:
            tmp = Path(work) / EMBED
            run(["curl.exe", "--silent", "--show-error", "--fail", "--location", "--max-time", "120",
                 "--output", str(tmp), "https://www.python.org/ftp/python/3.11.9/" + EMBED])
            checked(tmp, PY_HASH).replace(python)
    checked(python, PY_HASH)
    node = Path(shutil.which("node.exe") or CACHE / "node.exe")
    checked(node, NODE_HASH)
    checked(node.with_name("LICENSE"), LICENSE_HASH)
    wheels = CACHE / "wheels"
    lock = HERE / "portable-requirements.lock"
    wanted = {s.split(" --hash=sha256:")[1]: s.split()[0] for s in lock.read_text("ascii").splitlines() if s}

    def available():
        return {digest(f.read_bytes()): f for f in wheels.glob("*.whl")}

    found = available()
    if not wanted.keys() <= found.keys():
        run([sys.executable, "-m", "pip", "download", "--disable-pip-version-check", "--only-binary=:all:",
             "--require-hashes", "--no-deps", "-r", str(lock), "--dest", str(wheels)])
        found = available()
    return python, node, [found[h] for h in wanted]


def public_file(name):
    path = Path(name)
    if any(x.startswith(".") or x in ("__pycache__", "node_modules", "workbench.json",
                                      "studio-projects", "Data", "Cache") for x in path.parts):
        return False
    if name.startswith("docs/demo-previews/"):
        return path.parts[2] in DEMO and path.name in ("cover.webp", "motion.webp")
    if name.startswith(PPT + "/"):
        if len(path.parts) == 2:
            return path.suffix == ".py" or path.name == "requirements.txt"
        if path.parts[1] == "styles":
            return len(path.parts) == 4 and path.name == "style.yaml"
        return path.parts[1] in ("web", "skills", "editions", "scripts") or name.startswith(PPT + "/vendor/ppt-master/")
    if name.startswith(DECK + "/"):
        if path.parts[1] == "decks":
            return path.parts[2] in DEMO
        if path.parts[1] == "motion-library":
            return path.parts[2] in ("field-notes", "sonar-lock", "text-presets", "structural-layers",
                                     "editorial-trace", "two-ink-register")
        return path.parts[1] in ("motion-components", "runtime", "scripts", "skills", "editions", "vendor") or (
            name.startswith(DECK + "/upstream/frontend-slides-main/"))
    return False


def build_archive(archive, temporary):
    py, node, wheels = dependencies()
    window = build()
    exe = temporary / "ArtDirector.exe"
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    run([str(compiler), "/nologo", "/utf8output", "/codepage:65001", "/target:winexe", "/platform:x64",
         "/optimize+", "/r:System.Windows.Forms.dll", "/out:" + str(exe),
         "/win32icon:" + str(window.with_suffix(".ico")), str(HERE / "Portable.cs")])
    manifest = {}
    seen = set()

    def add(name, data):
        if (name.casefold() in seen or name.startswith("/") or "\\" in name or ":" in name
                or ".." in name.split("/") or not name.startswith(("ArtDirector.exe", "App/", "Runtime/"))):
            raise ValueError(f"非法或重复的发行条目 {name}")
        seen.add(name.casefold())
        raw = data.read_bytes() if isinstance(data, Path) else data
        if name.startswith("App/") and any(s in raw for s in (str(ROOT).encode(), str(Path.home()).encode(),
                                                               "D:\\Agent公共项目".encode(), b"PRIVATE KEY-----")):
            raise ValueError(f"检测到本机路径或私钥标记 {name}")
        manifest[name] = digest(raw)
        archive.writestr(PREFIX + name, raw)

    add("ArtDirector.exe", exe)
    for lib in DLLS:
        src = window.parent / Path(lib).name
        add("App/desktop/" + src.name, src)
    add("App/desktop/Workspace.exe", window)
    for name in ("launch.py", "portable_runtime.py", "portable-requirements.lock"):
        add("App/desktop/" + name, HERE / name)
    add("App/Open-Web.cmd", b'@echo off\r\n"%~dp0..\\Runtime\\Python\\python.exe" -E -s -B -X utf8 "%~dp0desktop\\launch.py" --web\r\nif errorlevel 1 pause\r\n')
    add("App/使用说明.txt", (HERE / "portable-guide.txt").read_text("utf8").encode("utf-8-sig"))
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode("utf8").split("\0")
    for name in filter(None, tracked):
        if public_file(name):
            file = ROOT / name
            if file.resolve() != file.absolute() or not file.is_file():
                raise ValueError(name)
            add("App/" + name, file)
    with zipfile.ZipFile(py) as src:
        for name in src.namelist():
            # Standard path discovery uses the local python311.zip landmark.
            # Keep sibling imports for CLI/worker scripts. Entry points use -E -s -B.
            if not name.endswith(("/","._pth")):
                add("Runtime/Python/" + name, src.read(name))
    for wheel in wheels:
        with zipfile.ZipFile(wheel) as src:
            for name in src.namelist():
                if name.endswith(("/", ".pyc")) or ".data/scripts/" in name or ".data/data/share/man/" in name:
                    continue
                if ".data/" in name or name.endswith(".pth"):
                    raise ValueError(f"需显式处理 wheel 路径 {name}")
                add("Runtime/Python/Lib/site-packages/" + name, src.read(name))
    add("Runtime/Node/node.exe", node)
    add("Runtime/Node/LICENSE", node.with_name("LICENSE"))
    add("App/portable.json", json.dumps(dict(edition="M5 Portable", arch="win-x64",
                                             files=manifest), ensure_ascii=False, indent=1).encode("utf8"))
    return len(manifest)


def main():
    OUT.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT.parent) as temp:
        tmp = Path(temp)
        target = tmp / OUT.name
        with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=5) as output:
            count = build_archive(output, tmp)
        with zipfile.ZipFile(target) as check:
            if bad := check.testzip():
                raise ValueError(bad)
        target.replace(OUT)
        checksum = digest(OUT.read_bytes())
        OUT.with_suffix(".zip.sha256").write_text(checksum + "  " + OUT.name + "\n", "ascii")
        print(OUT, OUT.stat().st_size, count, checksum)


if __name__ == "__main__":
    main()
