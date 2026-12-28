"""Art Director local handoff. Standard library only. Read-only, no service or model."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import stat
import sys

ROOT = Path(__file__).resolve().parent
REPARSE = getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400)


def checked(root, name):
    # Inspect known public filenames only. Do not follow junctions or symlinks within the tree.
    parts = name.split('/')
    if (not name or any(piece in ('', '.', '..') for piece in parts)
            or '\\' in name or ':' in name or PureWindowsPath(name).is_absolute()):
        raise ValueError("清单路径无效")
    p = root
    for part in parts:
        p = p / part
        s = p.lstat()
        if stat.S_ISLNK(s.st_mode) or getattr(s, 'st_file_attributes', 0) & REPARSE:
            raise ValueError("遇到链接或目录联接")
    if not stat.S_ISREG(s.st_mode):
        raise ValueError("遇到非普通文件")
    return p


def read_json(name):
    return json.loads(checked(ROOT, name).read_text(encoding='utf-8'))


def fingerprint(root, name, limit=None):
    try:
        path = checked(root, name)
        if limit and path.stat().st_size > limit:
            return 'too-large'
        h = hashlib.sha256()
        with path.open('rb') as stream:
            for data in iter(lambda: stream.read(262144), b''):
                h.update(data)
        return h.hexdigest()
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        return 'unreadable'


def verify():
    manifest = read_json("SHA256.json")
    items = manifest["files"]
    if not items or manifest["head"] != "711137bd1c70274484230a1e00d082c010ca744d":
        raise ValueError("清单版本不符")
    bad = [n for n, value in items.items() if fingerprint(ROOT, n) != value]
    print("交接包校验  |  列入清单 %d 项，差异 %d 项" % (len(items), len(bad)))
    for name in bad[:15]:
        print("  差异  " + name)
    if bad:
        print("请对照未改动的解压副本。已开始开发的文件有差异也会报告。")
        return 1
    print("通过。已核对清单中的内容，未检查额外文件。")
    return 0


def compare(path):
    # A comparison never installs, upgrades, starts the server, or scans a library.
    root = Path(os.path.abspath(path))
    info = root.lstat()
    if (not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode)
            or getattr(info, 'st_file_attributes', 0) & REPARSE):
        raise ValueError("请选择实际目录，避免链接或联接")
    for marker in ("install-dsh.ps1", "uninstall-dsh.ps1"):
        try:
            (root / marker).lstat()
        except FileNotFoundError:
            continue
        print("发现 DSH 标识。请保持独立，按 DSH 差异表核对。")
        return 3
    for n in ('install.py','PPT-Art-Director/app.py','Deck-Art-Director/scripts/list_assets.py'):
        checked(root, n)
    manifest = read_json('records/versions.json')
    status = 0
    for group in ('code','design','anchors'):
        item = manifest[group]
        versions = item['versions']
        names = item['paths']
        observed = [fingerprint(root, n, 16*1024*1024) for n in names]
        matches = [label for label, values in versions.items() if values == observed]
        print("%s  |  %d 项  |  %s" % (item['title'], len(names), ' / '.join(matches) if matches else '有差异，需核对'))
        if not matches:
            status = 2
            nearest = min(versions, key=lambda v: sum(x!=y for x,y in zip(versions[v], observed)))
            print("  与 %s 相比" % nearest)
            for name, value, expected in zip(names, observed, versions[nearest]):
                if value != expected:
                    note = {None:'缺少','unreadable':'未读或链接','too-large':'跳过超大文件'}.get(value,'内容不同')
                    print("  " + note + "  " + name)
    print("仅比对列明的公开路径，未检查本地其他修改、私库或宿主注册。未写入任何文件。")
    return status


def main():
    parser = argparse.ArgumentParser(description="直接运行校验交接包。--compare 仅比对指定目录的公开代码。")
    parser.add_argument('--compare', metavar='REPO', help='含 install.py 的本机仓库根目录')
    args = parser.parse_args()
    try:
        return compare(args.compare) if args.compare else verify()
    except (KeyError, TypeError, OSError, ValueError) as exc:
        print("无法检查。请核对解压完整性、仓库根目录、权限和目录联接。", file=sys.stderr)
        if isinstance(exc,ValueError) and not isinstance(exc,json.JSONDecodeError):
            print(str(exc), file=sys.stderr)
        return 4


if __name__ == '__main__':
    raise SystemExit(main())
