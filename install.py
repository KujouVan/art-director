"""Set up the public distribution. A host registration is always explicit."""
import argparse
import os
import hashlib
import importlib.util
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
PPT = ROOT / "PPT-Art-Director"
DECK = ROOT / "Deck-Art-Director"
PM = PPT / "vendor/ppt-master"
DATA = Path(os.environ.get("PAD_DATA") or PPT).resolve()

# Fingerprints cover the HTML, runtime and assets of the three shipped examples.
DEMO_PREVIEWS = {
    "city-shade": "4b47d9568689451dc7a72a010fc2d49445ae18acc5930c50213a7d465b6df5ed",
    "deep-sonar": "f9c22f840e3b3232666f9de3a5629e07976aaf7dc22d8b8f9919c1338f888212",
    "quiet-hours": "01f39a04bbe3662467d452286ecdee0b33ee12081923f155661ead2b6ea7ad73",
}


def demo_digest(folder):
    digest = hashlib.sha256()
    for path in sorted(folder.rglob("*"), key=lambda p: p.relative_to(folder).as_posix()):
        if not path.resolve().is_relative_to(folder):
            return None
        if path.is_file():
            digest.update(path.relative_to(folder).as_posix().encode("utf-8") + b"\0")
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def install_demo_previews():
    """Seed only unmodified examples. Never run a deck or replace a local preview."""
    for slug, expected in DEMO_PREVIEWS.items():
        folder = DECK / "decks" / slug
        source = ROOT / "docs/demo-previews" / slug
        # Same local ID as art_studio.existing().
        key = "d-" + hashlib.sha256(slug.encode()).hexdigest()[:16]
        cache = DATA / "library/project-previews" / key
        files = ("motion.webp", "cover.webp")
        if cache.exists() or not all((source / name).is_file() for name in files):
            continue
        if folder.resolve() != folder or not cache.resolve().is_relative_to(DATA):
            continue
        if demo_digest(folder) == expected:
            cache.mkdir(parents=True)
            for name in files:
                shutil.copyfile(source / name, cache / name)


def run(script, *args):
    subprocess.run([sys.executable, "-B", "-X", "utf8", str(script), *map(str, args)],
                   cwd=ROOT, check=True)


def install():
    parser = argparse.ArgumentParser(description="Prepare Art Director and optionally register the selected host.")
    parser.add_argument("target", nargs="?", choices=("workbench", "codex", "antigravity", "all"),
                        default="workbench")
    parser.add_argument("--upgrade", action="store_true", help="Replace installed plugin files in the selected host")
    args = parser.parse_args()
    if not (DATA / "library/fonts/catalog.json").is_file():
        run(PPT / "scripts/font_library.py", "import", DECK / "decks/city-shade/assets/fonts")
    install_demo_previews()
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
