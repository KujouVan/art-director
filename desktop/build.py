"""Build the WinForms/WebView2 prototype with the Windows .NET Framework compiler."""
from pathlib import Path
import hashlib
import os
import shutil
import subprocess
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = ROOT / ".tmp" / "m4"
SDK_VERSION = "1.0.4402.50"
SDK_SHA256 = "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b"
DLLS = ("lib/net462/Microsoft.Web.WebView2.Core.dll",
        "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
        "runtimes/win-x64/native/WebView2Loader.dll", "LICENSE.txt")


def sdk():
    path = CACHE / "sdk" / "webview2.nupkg"
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        url = ("https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/"
               f"{SDK_VERSION}/microsoft.web.webview2.{SDK_VERSION}.nupkg")
        with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
            part = Path(tmp) / "package"
            run(["curl.exe", "--silent", "--show-error", "--fail", "--location",
                 "--max-time", "60", "--output", str(part), url])
            if hashlib.sha256(part.read_bytes()).hexdigest() != SDK_SHA256:
                raise ValueError("WebView2 SDK 下载校验失败，请重试")
            part.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != SDK_SHA256:
        raise ValueError(f"WebView2 SDK 校验失败，请检查 {path}")
    return path


def run(args):
    p = subprocess.run(args, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
    if p.returncode:
        raise RuntimeError((p.stdout + p.stderr).decode("utf-8", "replace")[:1800])


def icon(dest):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (512, 512))
    draw = ImageDraw.Draw(im)
    draw.rounded_rectangle((0, 0, 511, 511), 86, "#121720")
    for pts, color in [([(0,35), (18,1), (28,1), (10,35)], "white"),
                       ([(17,35),(21,27),(31,27),(24,14),(29,4),(45,35)], "white"),
                       ([(25,1),(37,1),(30,15)], "#ffdf00")]:
        draw.polygon([(53 + x*9, 94 + y*9) for x, y in pts], fill=color)
    im.save(dest, sizes=[(n, n) for n in (16, 20, 24, 32, 48, 64, 128, 256)])


def build():
    if os.name != "nt":
        raise RuntimeError("桌面原型需要 Windows x64 与 WebView2 运行时")
    src = [HERE / name for name in ("Workspace.cs", "Smoke.cs", "Library.cs", "toolbar.html", "controls.js", "library.js", "viewer.js", "flow-check.js", "library.css")]
    fingerprint = hashlib.sha256(Path(__file__).read_bytes() + b"".join(p.read_bytes() for p in src)).hexdigest()
    # Versioned build directories avoid replacing the files of an open window.
    out = CACHE / "bin" / fingerprint[:16]
    exe = out / "ArtDirector.exe"
    if exe.is_file() and all((out / Path(f).name).is_file() for f in DLLS):
        return exe
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not compiler.is_file():
        raise RuntimeError("未找到 Windows .NET Framework 4.x 的 64 位 C# 编译器")
    package = sdk()
    out.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        stage = Path(tmp) / "build"
        stage.mkdir()
        with zipfile.ZipFile(package) as z:
            for name in DLLS:
                (stage / Path(name).name).write_bytes(z.read(name))
        icon(stage / "ArtDirector.ico")
        run([str(compiler), "/nologo", "/codepage:65001", "/utf8output", "/target:winexe",
             "/platform:x64", "/optimize+", "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
             "/r:System.Web.Extensions.dll", "/out:" + str(stage / exe.name),
             "/win32icon:" + str(stage / "ArtDirector.ico")] +
            ["/r:" + str(stage / Path(f).name) for f in DLLS[:2]] +
            ["/resource:" + str(p) + "," + p.name for p in src[3:]] + [str(p) for p in src[:3]])
        if out.exists() and not exe.exists():
            for f in stage.iterdir():
                shutil.copyfile(f, out / f.name)
        elif not out.exists():
            stage.rename(out)
    return exe


if __name__ == "__main__":
    print(build())
