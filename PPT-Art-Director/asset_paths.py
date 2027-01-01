"""Local asset roots and no-follow traversal shared by the workbench and the two CLIs."""
from pathlib import Path
import os
import stat

IMAGES = {'.png', '.jpg', '.jpeg', '.webp'}
SKIP = {'.git', '.hg', '.svn', '.tmp', '.trash', '.history', 'node_modules', '__pycache__', '.venv'}
BLOCKED = getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 1024) | getattr(stat, 'FILE_ATTRIBUTE_OFFLINE', 4096)


def data_root():
    program = Path(__file__).resolve().parent
    default = program.parent.parent / 'Data' if (program.parent / 'portable.json').is_file() else program
    return Path(os.environ.get('PAD_DATA') or default).expanduser().resolve()


def blocked(st):
    return stat.S_ISLNK(st.st_mode) or bool(getattr(st, 'st_file_attributes', 0) & BLOCKED)


def checked(root, path, *, allow_missing=False):
    """Check every path component, including reparse points hidden by resolve()."""
    root, path = Path(root), Path(path)
    try:
        parts = path.relative_to(root).parts
    except ValueError:
        raise ValueError('素材路径超出来源范围') from None
    if any(x in ('.', '..') or ':' in x or '\\' in x or x.endswith((' ', '.')) for x in parts):
        raise ValueError('素材相对路径无效')
    current = root
    try:
        anchor = root.lstat()
        if blocked(anchor):
            raise ValueError('来源是链接或离线目录')
        for name in parts:
            current /= name
            st = current.lstat()
            if blocked(st) or st.st_dev != anchor.st_dev:
                raise ValueError('跳过链接、目录联接或离线文件')
    except FileNotFoundError:
        if not allow_missing:
            raise
    return path


def walk(root, *, errors=None):
    """Yield local regular files. DirEntry.stat().st_dev can be 0 on Windows."""
    root = Path(root)

    def skip(reason):
        if errors is not None:
            errors[reason] = errors.get(reason, 0) + 1

    try:
        base = root.lstat()
    except OSError:
        skip('unreadable')
        return
    if blocked(base) or not stat.S_ISDIR(base.st_mode):
        skip('blocked')
        return
    pending = [root]
    while pending:
        folder = pending.pop()
        try:
            checked(root, folder)
            with os.scandir(folder) as entries:
                for entry in entries:
                    if entry.name.casefold() in SKIP or entry.name.startswith('.'):
                        continue
                    try:
                        info = os.stat(entry.path, follow_symlinks=False)
                        if blocked(info) or info.st_dev != base.st_dev:
                            skip('blocked')
                        elif stat.S_ISDIR(info.st_mode):
                            pending.append(Path(entry.path))
                        elif stat.S_ISREG(info.st_mode):
                            yield Path(entry.path), info
                    except OSError:
                        skip('unreadable')
        except (OSError, ValueError):
            skip('unreadable')


def style_roots(data):
    return (data/'library/style-packs', data/'styles', data/'styles/custom')


def style_dirs(data):
    seen = set()
    for base in style_roots(data):
        try:
            checked(data, base)
            children = sorted(base.iterdir())
        except (ValueError, OSError):
            continue
        for directory in children:
            if directory.name in seen or directory.name.startswith('.'):
                continue
            try:
                rule = checked(data, directory/'style.yaml')
            except (ValueError, OSError):
                continue
            if rule.is_file():
                seen.add(directory.name)
                yield directory
