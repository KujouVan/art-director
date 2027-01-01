"""Read the two existing reference formats without mutating either one."""
import hashlib
import json
from pathlib import Path
import re

from PIL import Image
from asset_paths import IMAGES, checked, walk


def read(path, default):
    try:
        return json.loads(path.read_text('utf-8-sig'))
    except FileNotFoundError:
        return default


def image_info(path):
    with Image.open(path) as im:
        im.verify()
    with Image.open(path) as im:
        im.load()
        return {'width': im.width, 'height': im.height, 'format': im.format}


def curated_root(data, sid):
    collection = 'endfield' if sid.startswith('endfield-') else 'mrfz'
    config = read(checked(data, data/'library'/f'{collection}-curated.json', allow_missing=True), {})
    base = data/Path(config.get('root', f'library/{collection}'))
    # Existing curated config may point to a separate local collection.
    if '..' in base.parts:
        raise ValueError('精选目录无效')
    root = base/'01_精选参考'
    return checked(data if base.is_relative_to(data) else Path(base.anchor), root, allow_missing=True)


def curated_path(data, sid, row, root=None):
    if not re.fullmatch(r'[CRE][0-9]{4}', row.get('id', '')):
        raise ValueError('无效的图片编号')
    root = root or curated_root(data, sid)
    raw = data/row['path']
    if raw.suffix.lower() not in IMAGES:
        raise ValueError('图片不在已登记的精选目录中')
    return checked(root, raw, allow_missing=True)


def curated_rows(data, folder):
    rows = read(checked(data, folder/'references.json', allow_missing=True), [])
    root = None
    sid = folder.name
    for row in rows:
        r = dict(row)
        r.setdefault('status', 'unlabeled')
        r.update(file='external/'+r['id'], external=True, kind='references',
                 url='/api/reference/'+sid+'/'+r['id'])
        try:
            root = root or curated_root(data, sid)
            path = curated_path(data, sid, row, root)
            if not path.is_file():
                raise FileNotFoundError()
        except (OSError, ValueError, KeyError):
            r.update(status='invalid', error='精选图不可用，请核对来源')
            path = None
        yield r, path


def reference_files(data, folder):
    for kind in ('references', 'assets'):
        try:
            root = checked(data, folder/kind)
        except (OSError, ValueError):
            continue
        for path, st in sorted(walk(root)):
            if path.suffix.lower() in IMAGES:
                yield path, st


def archived(data, folder):
    return data/'library/reference-history'/f'{folder.name}.json'


def ordinary_rows(data, folder):
    """Only yield present rows. Missing files always retain the on-disk annotation."""
    refs = read(checked(data, folder/'references.json', allow_missing=True), {})
    history = None
    for path, info in reference_files(data, folder):
        rel = path.relative_to(folder).as_posix()
        kind = rel.split('/')[0]
        stamp = {'size': info.st_size, 'mtime_ns': info.st_mtime_ns, 'ctime_ns': info.st_ctime_ns}
        previous = refs.get(rel, {})
        if previous.get('_stat') == stamp and previous.get('sha256'):
            yield {**previous, 'file': rel, 'kind': kind}, path
            continue
        try:
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if previous.get('sha256') != digest:
                if history is None:
                    history = read(checked(data, archived(data, folder), allow_missing=True), {})
                previous = history.get(rel, {}).get(digest)
            if previous:
                yield {**previous, 'file': rel, 'kind': kind, '_stat': stamp}, path
            else:
                yield dict(id=digest[:16], file=rel, sha256=digest, **image_info(path),
                           status='unlabeled', page_type=[], features=[], composition={},
                           notes='', source='', kind=kind, _stat=stamp), path
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            yield dict(file=rel, status='invalid', kind=kind, error='图片无法读取', _stat=stamp), path


def merge(data, folder, write):
    """Only called from explicit import/tag actions under the workbench lock."""
    manifest = checked(data, folder/'references.json', allow_missing=True)
    before = read(manifest, {})
    result = before.copy()
    history = None
    backup = checked(data, archived(data, folder), allow_missing=True)
    for row, _ in ordinary_rows(data, folder):
        key = row['file']
        old = before.get(key, {})
        if row['status'] == 'invalid':
            continue
        if old.get('sha256') and old['sha256'] != row['sha256']:
            if history is None:
                history = read(backup, {})
            history.setdefault(key, {})[old['sha256']] = old
        result[key] = row
    if history is not None:
        write(backup, history)
    if result != before:
        write(manifest, result)
    return result
