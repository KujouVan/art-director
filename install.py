"""Set up the public distribution. A host registration is always explicit."""
import argparse
import importlib.util
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
PPT = ROOT / "PPT-Art-Director"
DECK = ROOT / "Deck-Art-Director"
PM = PPT / "vendor/ppt-master"


def run(script, *args):
    subprocess.run([sys.executable, "-B", "-X", "utf8", str(script), *map(str, args)],
                   cwd=ROOT, check=True)


def install():
    parser = argparse.ArgumentParser(description="Prepare Art Director and optionally register the selected host.")
    parser.add_argument("target", nargs="?", choices=("workbench", "codex", "antigravity", "all"),
                        default="workbench")
    parser.add_argument("--upgrade", action="store_true", help="Replace installed plugin files in the selected host")
    args = parser.parse_args()
    if not (PPT / "library/fonts/catalog.json").is_file():
        run(PPT / "scripts/font_library.py", "import", DECK / "decks/city-shade/assets/fonts")
    if args.target == "workbench":
        print("本地工作台已准备好，未注册任何宿主。")
        return
    # The two projects both name their installer install_skill.py.
    spec = importlib.util.spec_from_file_location("deck_installer", DECK / "scripts/install_skill.py")
    deck = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(deck)
    home = Path.home()
    hosts = ("codex", "antigravity") if args.target == "all" else (args.target,)
    if not args.upgrade:
        for host in hosts:
            pairs = deck.codex_pairs(home) if host == "codex" else deck.agy_pairs(home)
            if any(dst.exists() and not deck.files_equal(src, dst) for src, dst in pairs):
                raise SystemExit(f"{host} 已有其他版本的 Deck 插件。确认需要更新时追加 --upgrade。")
    if "codex" in hosts:
        dst = home / ".codex/skills/ppt-master"
        if not dst.exists():
            shutil.copytree(PM, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        run(dst / "scripts/attribution_guard.py")
    for host in hosts:
        run(PPT / "scripts/install_skill.py", "upgrade" if args.upgrade else "install",
            "--target", host, "--no-cleanup-legacy", "--ppt-master-source", PM)
        if host == "codex":
            deck.install_codex(home)
        else:
            deck.install_antigravity(home, cleanup_legacy=False)
        print(f"已注册 {host} 的 PPT 和 Deck 插件。")


if __name__ == "__main__":
    install()
