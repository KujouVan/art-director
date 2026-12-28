"""Summarize explicitly selected local folders. Never open any asset or follow links."""
from collections import Counter
import json
import os
from pathlib import Path
import stat
import sys

CATEGORIES = {
    'fonts': '.ttf .otf .ttc .otc .woff .woff2',
    'images': '.jpg .jpeg .png .webp .avif .bmp .gif .heic .tif .tiff',
    'vectors': '.svg .ai .eps',
    'video': '.mp4 .mov .m4v .webm .avi .mkv',
    'audio': '.wav .m4a .ogg .mp3 .flac',
    'design': '.psd .psb .indd .fig .sketch',
    'metadata': '.json .yaml .yml .csv .jsonl .toml',
    'code': '.html .htm .js .mjs .css',
    'slides': '.pptx .ppt .pdf .key',
}
SUFFIX = {e: group for group, exts in CATEGORIES.items() for e in exts.split()}
IGNORE = {'.git','.hg','.svn','node_modules','__pycache__','.venv','.env','.cache','.trash'}
MARKERS = {'catalog.json','overrides.json','style.yaml','references.json'}
REPARSE = getattr(stat,'FILE_ATTRIBUTE_REPARSE_POINT',0x400)
OFFLINE = getattr(stat,'FILE_ATTRIBUTE_OFFLINE',0x1000)


def skip(s):
    return stat.S_ISLNK(s.st_mode) or getattr(s, 'st_file_attributes', 0) & (REPARSE | OFFLINE)


def validate(arg):
    if not arg.strip() or arg.startswith(('\\\\','//')) or '..' in Path(arg).parts:
        raise ValueError
    root = Path(os.path.abspath(arg))
    if root == root.parent or root == Path.home() or str(root).startswith(('\\\\','//')):
        raise ValueError
    for item in [*reversed(root.parents), root]:
        s = item.lstat()
        if skip(s) or not stat.S_ISDIR(s.st_mode):
            raise ValueError
    return root


def summarize(root):
    root_dev = root.lstat().st_dev
    counters, markers = Counter(), Counter()
    stack = [root]
    skipped = errors = total = directories = 0
    while stack:
        path = stack.pop()
        try:
            with os.scandir(path) as entries:
                directories += 1
                for e in entries:
                    lower = e.name.lower()
                    if lower in IGNORE:
                        skipped += 1
                        continue
                    try:
                        st = e.stat(follow_symlinks=False)
                        if skip(st):
                            skipped += 1
                        elif stat.S_ISDIR(st.st_mode):
                            if st.st_dev != root_dev:
                                skipped += 1
                            else:
                                stack.append(e.path)
                        elif stat.S_ISREG(st.st_mode):
                            total += st.st_size
                            counters[SUFFIX.get(os.path.splitext(lower)[1], 'other')] += 1
                            if lower in MARKERS:
                                markers[lower] += 1
                        else:
                            skipped += 1
                    except OSError:
                        errors += 1
        except OSError:
            errors += 1
    return dict(directories=directories, files=sum(counters.values()), bytes=total,
                by_type=dict(sorted(counters.items())), known_markers=dict(sorted(markers.items())),
                skipped=skipped, errors=errors)


def main(paths):
    if not paths or paths==['--help']:
        print('用法  python -B -X utf8 inventory.py "本地字体目录" "本地参考目录"')
        print('只统计明确指定的本地文件夹，按输入顺序编号。请勿传入磁盘根、用户主目录或网络路径。')
        return 0 if paths else 2
    rows=[]
    status=0
    for i,raw in enumerate(paths,1):
        try:
            result=summarize(validate(raw))
            if result['errors']:
                status=1
        except (ValueError,OSError):
            result={'error':'请选择可读的本地子目录，避开链接、联接、云端占位和网络路径'}
            status=1
        rows.append(dict(source=i,**result))
    print(json.dumps(rows,ensure_ascii=False,indent=2))
    return status


if __name__=='__main__':
    raise SystemExit(main(sys.argv[1:]))
