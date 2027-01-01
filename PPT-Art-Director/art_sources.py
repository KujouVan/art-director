"""Read the original Art Director collections through their existing registrations.

Manifest paths are keys into already discovered files. A manifest never grants
permission to open a path, create a source, or approve an asset.
"""
from functools import lru_cache
import json
from pathlib import Path

import asset_paths as paths


@lru_cache(maxsize=64)
def _read_json(file, version):
    return json.loads(file.read_text('utf-8-sig'))


def metadata(root, rel, default=None):
    try:
        file = paths.checked(root, root/rel)
        stat = file.stat()
        if stat.st_size <= 16_000_000 and file.is_file():
            return _read_json(file, (stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns))
    except (OSError, ValueError, RecursionError):
        pass
    return default


def relative_name(raw):
    if not isinstance(raw, str):
        return None
    name = raw.replace('\\', '/')
    if ':' in name or any(not p or p.startswith('.') for p in name.split('/')):
        return None
    return name


def selected_images(root):
    """Recognize both versions of the curated manifest, excluding the rejection log."""
    if not (root/'筛选清单.json').exists():
        return None
    data = metadata(root, '筛选清单.json')
    rows = data.get('items') if isinstance(data, dict) else None
    if not isinstance(rows, list):
        return {}
    result = {}
    for row in rows:
        if not isinstance(row, dict) or row.get('selected', True) is not True:
            continue
        name = relative_name(row.get('current_path') or row.get('path'))
        if not name:
            continue
        rel = name.removeprefix('library/' + root.name + '/')
        if rel.startswith('01_精选参考/') and isinstance(row.get('sha256'), str):
            result[rel] = row
    return result


def selection(root, category):
    """Only narrow a scan for a recognizable library. Ordinary loose folders still work."""
    if category in ('reference', 'auto', 'style'):
        images = selected_images(root)
        if images is not None:
            return {rel:row['sha256'] for rel,row in images.items()}
    if category == 'font' and (root/'catalog.json').exists() and (root/'files').is_dir():
        catalog = metadata(root, 'catalog.json')
        entries = catalog.get('fonts') if isinstance(catalog, dict) else None
        return {name:row['sha256'] for row in (entries if isinstance(entries,list) else [])
                if isinstance(row,dict) and (name := relative_name(row.get('file')))
                and name.startswith('files/') and isinstance(row.get('sha256'),str)}
    return None


def motion_entry(rel, root):
    """An existing collection contributes its cards, never every extracted frame."""
    file = Path(rel)
    if root.name == 'motion-studies':
        return len(file.parts) == 3 and file.parts[1:] == ('frames','reference.png')
    if root.name == 'motion-library':
        return (len(file.parts) == 2 and
                (file.name == 'style.yaml' or file.parts[0] == 'text-presets' and file.suffix == '.png'))
    return True


def reference_note(row, style=''):
    return dict(sha=row.get('sha256'), page=row.get('page_type') or row.get('role'),
                features=row.get('features'), detail=row.get('notes') or row.get('design_note'),
                style_id=style or row.get('style_id'),
                ref=row.get('direct_asset_use') is False or row.get('kind') == 'references')


def references(root, cache):
    """Relative names in ordinary references.json belong to the directory of that style."""
    notes = {}
    dirs = {Path('.')}
    for rel, entry in cache['files'].items():
        if any(row['type']=='style' for row in entry['rows']):
            dirs.add(Path(rel).parent)
    for directory in dirs:
        doc = metadata(root, directory/'references.json')
        if isinstance(doc, dict):
            entries = doc.items()
        elif isinstance(doc,list):
            entries = ((r.get('path'),r) for r in doc if isinstance(r,dict))
        else:
            continue
        for raw,row in entries:
            name = relative_name(raw)
            if not name or not isinstance(row,dict):
                continue
            rel = (directory/name).as_posix()
            if rel in cache['files']:
                note = reference_note(row, directory.name)
                if isinstance(doc, list):
                    note['ref'] = True
                notes[rel,0] = note
    return notes


def pairs(store, root, entries):
    """Pair separately registered sibling packs and curated folders by relative name AND hash."""
    from resource_store import path_root
    if root.name == 'style-packs':
        packs = [(root, entries)]
        galleries = []
    elif (root/'筛选清单.json').exists():
        packs = []
        galleries = [(root, entries)]
    else:
        return
    for src in store.sources().values():
        candidate = Path(src['path'])
        if candidate.parent != root.parent or candidate == root:
            continue
        ispack = candidate.name == 'style-packs' and src['kind'] == 'style'
        isgallery = src['kind'] == 'reference' and root.name == 'style-packs'
        if not (ispack or isgallery):
            continue
        try:
            candidate = path_root(src['path'])
        except ValueError:
            continue
        index = store.index(src)
        if index:
            (packs if ispack else galleries).append((candidate,index['files']))
    gallery = {p.name:(p,files) for p,files in galleries}
    for folder, rules in packs:
        for rule, data in rules.items():
            if not rule.endswith('/style.yaml') or len(Path(rule).parts) != 2:
                continue
            directory = Path(rule).parent
            refs = metadata(folder, directory/'references.json')
            if not isinstance(refs,list):
                continue
            for ref in refs:
                if not isinstance(ref,dict):
                    continue
                raw = relative_name(ref.get('path'))
                if not raw:
                    continue
                parts = raw.split('/',2)
                if len(parts)!=3 or parts[0]!='library' or not parts[2].startswith('01_精选参考/'):
                    continue
                _, name, rel = parts
                if name not in gallery:
                    continue
                srcroot, files = gallery[name]
                item = files.get(rel)
                if not item or not any(r['sha256']==ref.get('sha256') and r['type']=='reference'
                                       for r in item['rows']):
                    continue
                yield rule, srcroot, rel, ref


def gallery_details(store, root, cache):
    notes = references(root, cache)
    covers = {}
    for rel, row in (selected_images(root) or {}).items():
        note = reference_note(row)
        note['ref'] = True
        notes[rel,0] = note
    for rule, source, rel, row in pairs(store,root,cache['files']):
        if source == root:
            note = reference_note(row,Path(rule).parent.name)
            note['ref'] = True
            notes[rel,0] = note
        else:
            covers.setdefault(rule, (source, source/rel, row['sha256']))
    for rel, face in notes:
        if (entry := cache['files'].get(rel)) and 'references' in Path(rel).parts:
            rule = (Path(rel).parent.parent/'style.yaml').as_posix()
            if rule in cache['files'] and entry['rows']:
                covers.setdefault(rule,(root, root/rel, entry['rows'][0]['sha256']))
    return notes, covers
