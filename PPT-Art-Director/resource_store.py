"""Local source registrations and annotations. Only index/ is disposable."""
from collections import Counter
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import time
import uuid

import art_sources
from asset_paths import checked, walk
from scripts.workbench_instance import exclusive

SOURCE = re.compile(r's-[a-f0-9]{16}')
ROOT_TYPES = ('auto', 'font', 'image', 'reference', 'style', 'motion')
FONT_EXT = {'.ttf', '.otf', '.ttc', '.otc'}
IMAGE_EXT = {'.png', '.jpg', '.jpeg', '.webp'}
VIDEO_EXT = {'.gif', '.mp4', '.mov', '.webm', '.m4v'}
INDEX_SCHEMA = 3


def path_root(value):
    """Never expand an arbitrary relative path, remote share or parent traversal."""
    if not isinstance(value, str) or not value.strip() or '\x00' in value:
        raise ValueError('请选择存在的本机目录')
    path = Path(value.strip())
    if (not path.is_absolute() or path == path.parent or str(path).startswith(('\\\\', '//'))
            or '..' in path.parts or path == Path.home() or path.name.startswith('.')
            or any(p.lower() in ('.git','.ssh','.aws','.codex','.gemini') for p in path.parts)):
        raise ValueError('请使用本机绝对路径，不能选择盘符根目录、用户主目录或隐藏目录')
    if os.name == 'nt':
        import ctypes
        if ctypes.windll.kernel32.GetDriveTypeW(path.anchor) == 4:
            raise ValueError('不支持网络驱动器')
    try:
        checked(Path(path.anchor), path)
        if not path.is_dir():
            raise ValueError('请选择一个文件夹')
        with os.scandir(path):
            pass
    except OSError:
        raise ValueError('目录失联或没有读取权限') from None
    return path


def intersects(a, b):
    return a.is_relative_to(b) or b.is_relative_to(a)


def file_kind(file, category):
    ext = file.suffix.lower()
    if ext in FONT_EXT and category in ('auto', 'font'):
        return 'font'
    if category == 'motion' and ext == '.png' and (
            file.parent.name == 'text-presets' or file.parts[-2:] == ('frames','reference.png')):
        return 'motion'
    if ext in IMAGE_EXT and category in ('auto','image','reference','style','motion'):
        return 'image' if category in ('auto','image') else 'reference'
    if ext in VIDEO_EXT and category in ('auto','motion','reference'):
        return 'motion'
    if file.name in ('style.yaml','style.yml') and category in ('auto','motion','style'):
        return 'motion' if category == 'motion' else 'style'


def inventory(folders):
    """Metadata only. This command does not register, open or hash source files."""
    roots, results = [], []
    for number, folder in enumerate(folders, 1):
        root = path_root(folder)
        if any(intersects(root, other) for other in roots):
            raise ValueError('请选择互不重叠的本机目录')
        roots.append(root)
        types, markers, issues = Counter(), Counter(), {}
        size = 0
        start = time.perf_counter()
        for file, info in walk(root, errors=issues):
            types[file_kind(file, 'auto') or 'other'] += 1
            size += info.st_size
            if file.name.casefold() in ('catalog.json', 'overrides.json', 'references.json',
                                        'style.yaml', 'style.yml', 'study.json'):
                markers[file.name.casefold()] += 1
        results.append(dict(source=number, files=sum(types.values()), bytes=size, by_type=types,
                            known_markers=markers, issues=issues,
                            elapsed_ms=round((time.perf_counter() - start) * 1000, 2)))
    return results


def stamp(info):
    return [info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_ino]


def read_object(file):
    try:
        data = json.loads(file.read_text('utf-8'))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        raise ValueError('本机资源记录暂时无法读取，已保留原文件') from None
    if not isinstance(data, dict):
        raise ValueError('本机资源记录格式有误，已保留原文件')
    return data


class Store:
    def __init__(self, data, deck):
        self.data, self.deck = data, deck
        self.home = data/'.resources'
        self.registry = self.home/'sources.json'
        self.labels = self.home/'annotations.json'

    def index_file(self, sid):
        if not isinstance(sid, str) or not SOURCE.fullmatch(sid):
            raise ValueError('请选择一个外部来源')
        return self.home/'index'/f'{sid}.json'

    def read(self, path):
        return read_object(checked(self.data, path, allow_missing=True))

    def write(self, file, data):
        checked(self.data, file, allow_missing=True)
        file.parent.mkdir(parents=True, exist_ok=True)
        tmp = file.with_suffix('.'+uuid.uuid4().hex+'.tmp')
        try:
            with tmp.open('x', encoding='utf-8') as out:
                json.dump(data, out, ensure_ascii=False, indent=2)
                out.flush()
                os.fsync(out.fileno())
            tmp.replace(file)
        finally:
            tmp.unlink(missing_ok=True)

    @contextmanager
    def transaction(self):
        checked(self.data, self.home/'.server.lock', allow_missing=True)
        try:
            with exclusive(self.home):
                yield
        except RuntimeError as exc:
            raise ValueError('资源登记正在被其他进程使用，请稍后重试') from exc

    def sources(self):
        entries = self.read(self.registry)
        for sid, src in entries.items():
            self.index_file(sid)
            if (not isinstance(src,dict) or src.get('id') != sid or src.get('kind') not in ROOT_TYPES
                    or not isinstance(src.get('path'), str) or not isinstance(src.get('name'), str)
                    or not isinstance(src.get('revision'), str)):
                raise ValueError('来源登记格式无效，已保留原文件')
        return entries

    def roots(self):
        return [self.home, self.data/'library', self.data/'styles', self.data/'projects',
                self.data/'studio-projects', self.deck/'motion-library', self.deck/'motion-studies']

    def validate(self, path, sid=''):
        root = path_root(path)
        protected = self.roots() + [Path(s['path']) for k,s in self.sources().items() if sid != k]
        if any(intersects(root, p) for p in protected):
            raise ValueError('目录与已有来源或工作台目录重叠，请选择独立的子目录')
        return root

    def index(self, source):
        try:
            cache = self.read(self.index_file(source['id']))
            if (cache.get('schema') != INDEX_SCHEMA or cache.get('revision') != source['revision']
                    or not isinstance(cache.get('files'), dict) or not isinstance(cache.get('issues'), dict)):
                return None
            for name, entry in cache['files'].items():
                if (not name or Path(name).is_absolute() or '..' in Path(name).parts or
                        not isinstance(entry,dict) or not isinstance(entry.get('rows'),list)
                        or not isinstance(entry.get('stamp'),list)):
                    return None
                if any(part.startswith('.') for part in Path(name).parts):
                    return None
                actual = file_kind(Path(name), source['kind'])
                allowed = ('style','motion') if actual == 'style' else (actual,)
                for row in entry['rows']:
                    if (not isinstance(row,dict) or not isinstance(row.get('name'),str)
                            or not re.fullmatch('[a-f0-9]{64}', str(row.get('sha256')))
                            or not actual or row.get('type') not in allowed
                            or type(row.get('face_index', 0)) is not int
                            or (actual == 'font' and (not isinstance(row.get('family'), str)
                                or type(row.get('embedding_fsType') or 0) is not int))):
                        return None
            return cache
        except ValueError:
            return None

    def scan(self, source, probe, *, persist=False):
        root = path_root(source['path'])
        old = (self.index(source) or {}).get('files', {})
        files, problems = {}, {}
        reused = 0
        selected = art_sources.selection(root, source['kind'])
        if selected == {}:
            problems['empty_manifest'] = 1
        for file, info in walk(root, errors=problems):
            kind = file_kind(file, source['kind'])
            if not kind:
                continue
            rel = file.relative_to(root).as_posix()
            if selected is not None and rel not in selected:
                continue
            if source['kind'] == 'motion' and not art_sources.motion_entry(rel,root):
                continue
            if old.get(rel, {}).get('stamp') == stamp(info):
                if selected is None or all(r['sha256']==selected[rel] for r in old[rel]['rows']):
                    files[rel] = old[rel]
                    reused += 1
                    continue
            try:
                checked(root, file)
                rows = probe(file, kind, rel)
                if selected is not None and any(r['sha256'] != selected[rel] for r in rows):
                    continue
                if stamp(file.lstat()) != stamp(info):
                    raise ValueError('读取期间文件已改变')
                files[rel] = dict(stamp=stamp(info), rows=rows)
            except (OSError, ValueError, SyntaxError):
                problems['unreadable'] = problems.get('unreadable', 0) + 1
        if selected is not None and set(selected) - files.keys():
            problems['unmatched'] = len(set(selected) - files.keys())
        result = dict(schema=INDEX_SCHEMA, revision=source['revision'], files=files,
                      reused=reused, issues=problems, updated=int(time.time()))
        if persist:
            self.write(self.index_file(source['id']), result)
        return result

    def register(self, path, name, kind, probe, sid=None):
        with self.transaction():
            sources = self.sources()
            root = self.validate(path, sid)
            if sid is not None:
                if sid not in sources:
                    raise ValueError('来源未登记')
                kind, name = sources[sid]['kind'], sources[sid]['name']
            else:
                sid = 's-'+uuid.uuid4().hex[:16]
            if kind not in ROOT_TYPES or not isinstance(name,str):
                raise ValueError('请选择有效的目录用途和名称')
            name = name.strip() or root.name
            if len(name)>60 or re.search(r'[\\/\x00-\x1f]',name):
                raise ValueError('来源名称须在 60 字以内，请不要填写路径')
            if any(s['name']==name for k,s in sources.items() if k!=sid):
                raise ValueError('来源名称重复，请换一个便于区分的名称')
            src = dict(id=sid, path=str(root), kind=kind, name=name, revision=uuid.uuid4().hex)
            index = self.scan(src, probe, persist=True)
            sources[sid] = src
            self.write(self.registry, sources)
            return self.summary(src, index)

    def summary(self, src, index=None):
        if index is None:
            index = self.index(src) or {}
        status = dict(id=src['id'], name=src['name'], kind=src['kind'], managed=False,
                      files=len(index.get('files', {})), updated=index.get('updated'),
                      issues=index.get('issues', {}), reused=index.get('reused',0))
        try:
            path_root(src['path'])
            status['available'] = True
        except ValueError:
            status.update(available=False, reason='失联或无权读取')
        return status

    def remove(self, sid):
        with self.transaction():
            sources = self.sources()
            if sid not in sources:
                raise ValueError('来源未登记')
            del sources[sid]
            self.write(self.registry, sources)
            checked(self.data, self.index_file(sid), allow_missing=True).unlink(missing_ok=True)
        return dict(removed=sid)
