"""Runtime discovery for the unpacked Windows edition, independent of the build host."""
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

APP = Path(__file__).resolve().parents[1]
BASE = APP.parent
PYTHON = BASE / "Runtime/Python/python.exe"
NODE = BASE / "Runtime/Node/node.exe"
WINDOW = APP / "desktop/Workspace.exe"
DATA = BASE / "Data"
CACHE = BASE / "Cache"


def directory(path):
    if path.absolute() != path.resolve():
        raise RuntimeError(f"请使用本地普通目录，不能通过链接写入 {path}")
    path.mkdir(exist_ok=True, parents=True)
    return path


def configure():
    if Path(sys.executable).resolve() != PYTHON or Path(sys.prefix).resolve() != PYTHON.parent:
        raise RuntimeError("请通过 ArtDirector.exe 使用随包解释器。")
    for name in ("PYTHONPATH", "PYTHONHOME", "PYTHONUSERBASE", "NODE_PATH", "NODE_OPTIONS",
                 "AD_TEST", "PAD_DATA", "PAD_PPT_MASTER_DIR", "DAD_ROOT"):
        os.environ.pop(name, None)
    # PATH changes belong to the service and its children only.
    os.environ.update(PATH=os.pathsep.join((str(NODE.parent), str(PYTHON.parent), os.environ.get("PATH", ""))),
                      PYTHONNOUSERSITE="1", PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1")
    directory(CACHE)
    if not NODE.is_file():
        raise RuntimeError("缺少 Runtime/Node/node.exe，请重新解压完整程序包。")
    if not WINDOW.is_file():
        raise RuntimeError("缺少 App/desktop/Workspace.exe，请重新解压完整程序包。")


def webview_version():
    try:
        dll = ctypes.WinDLL(str(WINDOW.with_name("WebView2Loader.dll")))
        value = ctypes.c_wchar_p()
        if dll.GetAvailableCoreWebView2BrowserVersionString(None, ctypes.byref(value)) == 0:
            try:
                return value.value
            finally:
                ctypes.windll.ole32.CoTaskMemFree(value)
    except (OSError, AttributeError):
        pass
    return None


def browser():
    candidates = [os.environ.get("DECK_BROWSER_PATH")]
    for place in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
        if place in os.environ:
            candidates.extend(Path(os.environ[place]) / name for name in
                              ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"))
    return next((str(Path(x).resolve()) for x in candidates if x and Path(x).is_file()), None)


def diagnostics():
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"PowerPoint.Application\CLSID"):
            office = True
    except OSError:
        office = False
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full") as key:
            framework = winreg.QueryValueEx(key, "Release")[0]
    except OSError:
        framework = None
    engine = browser()
    if engine:
        os.environ["DECK_BROWSER_PATH"] = engine
    else:
        os.environ.pop("DECK_BROWSER_PATH", None)
    return dict(python=sys.version.split()[0], pythonPath=str(PYTHON), nodePath=str(NODE),
                node=subprocess.check_output([str(NODE), "-v"], creationflags=subprocess.CREATE_NO_WINDOW,
                                             timeout=10, text=True).strip(),
                webview=webview_version(), dotnet=framework, browser=engine, powerpoint=office,
                ffmpeg=bool(shutil.which("ffmpeg")), data=str(DATA))


def write_report(status):
    path = CACHE / "diagnostics.json"
    if path.is_symlink():
        raise RuntimeError("诊断文件不能是链接")
    # Replace the entry rather than mutating an existing file through a hard link.
    stream = tempfile.NamedTemporaryFile(dir=CACHE, mode="w", encoding="utf8", delete=False)
    pending = Path(stream.name)
    try:
        with stream:
            json.dump(status, stream, ensure_ascii=False, indent=2)
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def browser_session(url, reason):
    box = ctypes.windll.user32.MessageBoxW
    if reason and box(None, reason + "\n是否改用系统浏览器打开工作台？", "Art Director", 0x24) != 6:
        return
    os.startfile(url)
    while True:
        # The server lives exactly as long as its explicit control window.
        action = box(None, "工作台正在浏览器中运行。\n" + url +
                     "\n\n保存工作并关闭网页后，点击「是」结束服务。\n点击「否」重新打开网页。",
                     "Art Director · 结束本地服务？", 0x104)
        if action == 6:
            return
        os.startfile(url)
