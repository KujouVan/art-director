"""Local poster and hover sheet. Nothing is written inside a deck or included in exports."""
import hashlib
from pathlib import Path

import asset_paths
import re
import shutil
import subprocess
import tempfile
import threading

from PIL import Image

_RENDER = threading.BoundedSemaphore(2)


def directory(key):
    import app
    if not isinstance(key, str) or not re.fullmatch(r"[wd]-[0-9a-f]{16}", key):
        raise ValueError("无效的预览编号")
    root = app.DATA / "library" / "project-previews"
    folder = root / key
    if not folder.resolve().is_relative_to(app.DATA.resolve()):
        raise ValueError("预览缓存目录无效")
    return folder


def inputs(deck):
    """Fast change detection for previews only. Saves still verify all bytes."""
    index = asset_paths.checked(deck, deck / 'index.html')
    files = [(index,index.stat())]
    errors = {}
    if (deck / 'assets').exists():
        files.extend(asset_paths.walk(deck / 'assets',errors=errors))
    if errors:
        raise ValueError("无法核对预览所用的素材")
    fingerprint = hashlib.sha256()
    latest = 0
    for file, info in sorted(files):
        latest = max(latest, info.st_mtime_ns)
        entry = (file.relative_to(deck).as_posix(), info.st_size, info.st_mtime_ns,
                 info.st_ctime_ns, info.st_ino)
        fingerprint.update(repr(entry).encode('utf8'))
    return fingerprint.hexdigest(), latest


def proof_changed(folder, rec):
    if not (rec.get('proof') and rec.get('output_format') == 'html' and rec.get('status') == 'ready'):
        return False
    try:
        marker, latest = inputs(folder/'published')
        if rec.get('proof_inputs'):
            return marker != rec['proof_inputs']
        # Legacy projects have no fingerprint. Never rewrite a record on read.
        return latest > (folder/'proof/sheet.png').stat().st_mtime_ns
    except (OSError, ValueError):
        return True


def describe(key, deck):
    folder = directory(key)
    poster = folder / "cover.webp"
    try:
        stamp = poster.stat().st_mtime_ns
        marker, latest = inputs(deck)
        version = folder / "inputs.txt"
        if (version.is_file() and marker != version.read_text('ascii')) or stamp < latest:
            return None
        return {"stamp": str(stamp), "motion": (folder / "motion.webp").is_file()}
    except (OSError, ValueError):
        return None


def image(key, filename):
    folder = directory(key)
    if filename not in ("cover.webp", "motion.webp"):
        raise ValueError("未知的项目预览")
    file = folder / filename
    if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(folder.resolve()):
        raise ValueError("项目还没有预览")
    return file.read_bytes()


def capture(key, deck, engine, position=0.45):
    target = directory(key)
    node = shutil.which("node")
    script = Path(__file__).with_name("project_preview.mjs")
    if not node or not (engine / "scripts/edge.mjs").is_file():
        raise ValueError("生成动态预览需要 Node.js 和 Deck Art Director")
    if not _RENDER.acquire(blocking=False):
        raise ValueError("正在生成其他预览，请稍后重试")
    try:
        before, _ = inputs(deck)
        target.mkdir(exist_ok=True, parents=True)
        with tempfile.TemporaryDirectory(dir=target) as work:
            tmp = Path(work)
            try:
                result = subprocess.run(
                    [node, script, engine, deck, tmp, str(position)], capture_output=True, timeout=65,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except subprocess.TimeoutExpired as exc:
                raise ValueError("本地预览生成超时") from exc
            if result.returncode or not (tmp / "cover.jpg").is_file():
                raise ValueError("未能提取演示画面，请检查 Edge 或 Chrome 和原稿播放情况")
            with Image.open(tmp / "cover.jpg") as poster:
                poster.save(tmp / "cover.webp", quality=91)
            if inputs(deck)[0] != before:
                raise ValueError("素材在生成期间已更新，请重试")
            (tmp / "inputs.txt").write_text(before, 'ascii')
            motion = target / "motion.webp"
            if (tmp / "23.jpg").is_file():
                sheet = Image.new("RGB", (6 * 432, 4 * 243))
                for n in range(24):
                    with Image.open(tmp / f"{n}.jpg") as frame:
                        thumb = frame.resize((432, 243), Image.Resampling.LANCZOS)
                        sheet.paste(thumb, (n % 6 * 432, n // 6 * 243))
                sheet.save(tmp / "motion.webp", quality=82)
                (tmp / "motion.webp").replace(motion)
            else:
                motion.unlink(missing_ok=True)
            (tmp / "cover.webp").replace(target / "cover.webp")
            (tmp / "inputs.txt").replace(target / "inputs.txt")
        return describe(key, deck)
    finally:
        _RENDER.release()
