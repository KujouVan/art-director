"""Shared read-only asset queries. Only public rows leave this module over HTTP."""
from collections import Counter, defaultdict
from pathlib import Path
import hashlib
import json
import os
import re

import struct
import io
from functools import lru_cache

import yaml
from PIL import Image
from resource_store import Store, path_root, stamp, intersects, FONT_EXT

import art_sources
import asset_paths as paths
import pad_fonts
import style_refs


DEFAULT_DECK = Path(__file__).resolve().parent.parent / 'Deck-Art-Director'
BUILTINS = {'styles': '普通风格', 'curated': '精选风格', 'fonts': '本机字库',
            'motion': '动效图集', 'inbox': '待整理图片'}
TYPES = ('font', 'image', 'reference', 'style', 'motion')


def digest(file):
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for chunk in iter(lambda: stream.read(262144), b''):
            h.update(chunk)
    return h.hexdigest()


def key(*parts):
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:32]


def words(*fields):
    result = []
    for field in fields:
        for item in field if isinstance(field, (list, tuple)) else [field]:
            if isinstance(item, str) and item and item not in result:
                result.append(item[:120])
    return result[:48]


def item(source, rel, path, kind, name, sha, *, face=0, tags=(), **fields):
    # Labels and approvals belong to a file in one source, never to a global hash.
    return dict(id=key(source, rel, face, sha), source=source, type=kind,
                name=name, sha256=sha, tags=words(tags), face_index=face,
                _path=path, _rel=rel, **fields)


def style_records(data):
    for folder in paths.style_dirs(data):
        try:
            rule = paths.checked(data, folder/'style.yaml')
            doc = yaml.safe_load(rule.read_text('utf-8-sig'))
            if not isinstance(doc, dict) or doc.get('id') != folder.name:
                continue
            curated = folder.parent == data/'library/style-packs'
            rows = style_refs.curated_rows if curated else style_refs.ordinary_rows
            yield folder, doc, curated, list(rows(data, folder))
        except (OSError, ValueError, yaml.YAMLError, KeyError, TypeError):
            continue


@lru_cache(maxsize=4)
def _fonts(root, stamp_catalog, stamp_labels, installed):
    return pad_fonts.catalog(root)['fonts']


def font_records(data):
    root = data/'library/fonts'
    try:
        paths.checked(data, root/'catalog.json')
        paths.checked(data, root/'overrides.json', allow_missing=True)
    except (OSError, ValueError):
        return
    ov = root/'overrides.json'
    version = stamp(ov.stat()) if ov.is_file() else None
    for row in _fonts(root, tuple(stamp((root/'catalog.json').stat())), tuple(version or ()),
                      pad_fonts._installed_index()['stamp']):
        try:
            file = root/row['file']
            if not file.is_relative_to(root/'files') or not paths.checked(data, file).is_file():
                continue
        except (OSError, ValueError):
            continue
        yield row, file


def font_item(source, rel, file, row):
    return item(source, rel, file, 'font', row.get('full_name') or row['family'], row['sha256'],
                face=row.get('face_index', 0), tags=words(row.get('role_labels'), row.get('traits'), row.get('scenes')),
                detail=row.get('usage_tip',''),
                family=row['family'], full_name=row.get('full_name'), weight=row.get('weight') or 400,
                roles=row.get('roles', []), traits=row.get('traits', []),
                installed=row.get('installed', False), cjk_glyphs=row.get('cjk_glyphs', 0),
                render_ok=row.get('render_ok', True), font_id=row.get('id'), variable=bool(row.get('variable')),
                restricted=bool((row.get('embedding_fsType') or 0) & 2))


def builtins(data, deck, sources, kind):
    if sources.intersection(('styles', 'curated')) and kind not in ('font', 'motion'):
        for folder, spec, curated, refs in style_records(data):
            source = 'curated' if curated else 'styles'
            if source not in sources:
                continue
            # Rule files ship without images. Keep empty user-created drafts discoverable.
            if not refs and folder.parent != data/'styles/custom':
                continue
            title = spec.get('name') or folder.name
            rule = folder/'style.yaml'
            cover = next((p for r,p in refs if p is not None and r.get('status')!='invalid'),None)
            yield item(source, folder.name, rule, 'style', title, digest(rule),
                       _preview=cover, _curated=curated,
                       style_id=folder.name, detail=spec.get('description', ''),
                       references_count=sum(1 for r, p in refs if p and r.get('status') != 'invalid'))
            for row, path in refs:
                if not path or row.get('status') == 'invalid':
                    continue
                t = ('image' if row.get('kind') == 'assets' and not curated and
                     row.get('direct_asset_use') is not False else 'reference')
                yield item(source, folder.name+'/'+row['file'], path, t, path.name,
                           row.get('sha256') or digest(path), style_id=folder.name,
                           tags=words(title, row.get('page_type'), row.get('features')),
                           detail=row.get('notes', ''), width=row.get('width'), height=row.get('height'),
                           _curated=curated)
    if 'fonts' in sources and kind in ('', 'font'):
        for row, file in font_records(data):
            yield font_item('fonts', row['file'], file, row)
    if 'inbox' in sources and kind in ('', 'reference'):
        inbox = data/'library/inbox'
        if inbox.exists():
            for file, _ in paths.walk(paths.checked(data, inbox)):
                if file.suffix.lower() in paths.IMAGES:
                    yield item('inbox', file.relative_to(inbox).as_posix(), file, 'reference',
                               file.name, digest(file))
    if 'motion' in sources and kind in ('', 'motion'):
        for group in ('motion-library', 'motion-studies'):
            root = deck/group
            for file, _ in paths.walk(root):
                rel = file.relative_to(deck).as_posix()
                if file.name == 'style.yaml':
                    try:
                        info = yaml.safe_load(file.read_text('utf-8-sig')) or {}
                    except (OSError, yaml.YAMLError):
                        continue
                    if isinstance(info, dict):
                        cover = file.parent/'preview.webp'
                        yield item('motion', rel, file, 'motion', info.get('title') or file.parent.name,
                                   digest(file), tags=words(info.get('tags')), detail=info.get('usage') or info.get('description',''),
                                   _preview=cover if cover.is_file() else None)
                elif (group == 'motion-studies' and file.name == 'study.json') or (
                        'text-presets' in file.parts and file.suffix == '.png'):
                    yield item('motion', rel, file, 'motion', file.stem if file.suffix == '.png'
                               else file.parent.name, digest(file))


def public(row):
    return {k:v for k,v in row.items() if not k.startswith('_')}


def checked_file(data, deck, row):
    root = row.get('_root') or (deck if row['source']=='motion' else data)
    path = row['_path']
    if row.get('_curated'):
        root = Path(path.anchor)
    try:
        if paths.checked(root, path).is_file() and digest(path) == row['sha256']:
            return path
    except (OSError, ValueError):
        pass
    raise ValueError('文件已变更或失联，请刷新来源后重新选择')



def probe(path, kind, rel):
    """No rendered HTML, plugin code or network fetches during discovery."""
    size = path.stat().st_size
    if not size or size > (512 if kind == 'motion' else 100)*1024**2:
        raise ValueError('空文件或超过本机扫描限制')
    sha = digest(path)
    base = dict(name=path.name, type=kind, sha256=sha)
    if kind == 'font':
        from fontTools.ttLib import TTLibError
        try:
            faces = list(pad_fonts.inspect_file(path))
            for face in faces:
                face.update(pad_fonts.verify_font_render(path, face['face_index'], face['cjk_glyphs']))
            return [dict(base, **{k:face.get(k) for k in (
                'family','full_name','subfamily','face_index','cjk_glyphs','weight','postscript_name','embedding_fsType','variable','render_ok')})
                    for face in faces]
        except (TTLibError, KeyError, IndexError, AssertionError, OverflowError, TypeError,
                struct.error) as exc:
            raise ValueError('不能解析字体') from exc
    if path.suffix.lower() in paths.IMAGES:
        try:
            info = style_refs.image_info(path)
            # Some legacy .jpg references decode as AVIF. Only their PNG thumbnails are served.
            if info['format'] not in ('JPEG', 'PNG', 'WEBP') and not (
                    kind == 'reference' and info['format'] == 'AVIF'):
                raise ValueError('图片格式与可用类型不符')
            base.update(info)
        except Image.DecompressionBombError as exc:
            raise ValueError('图片尺寸过大') from exc
    if path.suffix.lower() in ('.yaml','.yml'):
        if size > 200000:
            raise ValueError('风格文件过大')
        try:
            info = yaml.safe_load(path.read_text('utf-8-sig'))
        except yaml.YAMLError as exc:
            raise ValueError('风格格式不正确') from exc
        if not isinstance(info,dict):
            raise ValueError('风格文件无效')
        if str(info.get('format','')).startswith('dad.motion-style'):
            base['type'] = 'motion'
        name = info.get('name') or info.get('title')
        base.update(name=name[:120] if isinstance(name,str) else path.parent.name,
                    tags=words(info.get('tags'), info.get('suitable_for'), info.get('design_principles')),
                    detail=safe_description(info.get('description') or info.get('usage')),
                    style_id=info.get('id') if isinstance(info.get('id'),str) else '')
    return [base]


def font_annotations(root):
    # Font metadata is keyed by relative file + face. It cannot point outside the source.
    catalog = art_sources.metadata(root, 'catalog.json', {})
    overrides = art_sources.metadata(root, 'overrides.json', {})
    if not isinstance(catalog, dict) or not isinstance(catalog.get('fonts'), list):
        return {}
    notes = {}
    for row in catalog['fonts']:
        if not isinstance(row, dict):
            continue
        rel = art_sources.relative_name(row.get('file'))
        if not rel or type(row.get('face_index',0)) is not int or not isinstance(row.get('sha256'),str):
            continue
        ov = overrides.get(str(row.get('id')), {}) if isinstance(overrides,dict) else {}
        if not isinstance(ov,dict):
            ov = {}
        notes[rel,row.get('face_index',0)] = dict(
            sha=row['sha256'], roles=words(ov.get('roles') or row.get('suggested_roles')),
            traits=words(ov.get('traits')) if 'traits' in ov else None,
            sources=words(row.get('sources')), render=ov.get('usable_override', row.get('render_ok',True)))
    return notes


@lru_cache(maxsize=1024)
def _installed(root, rel, sha, family, full_name, postscript_name, system_version):
    return pad_fonts.is_entry_installed(root, dict(file=rel, sha256=sha, family=family,
                                                  full_name=full_name, postscript_name=postscript_name))


def mounted_font(root, sid, rel, path, record, meta):
    font = dict(record, file=rel, sources=meta.get('sources',[]))
    font.update(pad_fonts.classify_font(font))
    if meta.get('roles'):
        font['roles'] = meta['roles']
        font['role_labels'] = [pad_fonts._ROLE_LABEL.get(k,k) for k in font['roles']]
    if meta.get('traits') is not None:
        font['traits'] = meta['traits']
    font['render_ok'] = bool(record.get('render_ok') and meta.get('render', True))
    font['installed'] = _installed(root,rel,font['sha256'],font['family'],font.get('full_name'),
                                   font.get('postscript_name'),pad_fonts._installed_index()['stamp'])
    return font_item(sid, rel, path, font)


def safe_description(value):
    if not isinstance(value,str) or re.search(r'(?i)(?:[a-z]:[\\/]|https?://|file:|\\\\)',value):
        return ''
    return value[:1200]


def external(store, src, kind, summary=None, requested=None):
    try:
        root = path_root(src['path'])
    except ValueError:
        return
    cache = store.index(src) or store.scan(src, probe)
    if summary is not None:
        summary['files'] = len(cache['files'])
        summary['issues'] = cache['issues'].copy()
    counts = Counter((row['sha256'], row.get('face_index', 0))
                     for entry in cache['files'].values() for row in entry['rows'])
    if kind and not any(r['type']==kind or (r['type']=='image' and kind=='reference')
                        for entry in cache['files'].values() for r in entry['rows']):
        return
    notes, covers = art_sources.gallery_details(store, root, cache) if src['kind'] not in ('motion','font') else ({},{})
    if src['kind'] in ('auto','font'):
        notes.update(font_annotations(root))
    style_names = {Path(rel).parent.name:r['name'] for rel,entry in cache['files'].items()
                   for r in entry['rows'] if r['type']=='style'}
    for rel, cached in cache['files'].items():
        # Thumbnail requests should only stat the requested file, never every preceding item.
        if requested and not any(key(src['id'], rel, r.get('face_index',0), r['sha256']) == requested
                                 for r in cached['rows']):
            continue
        try:
            path = paths.checked(root, root/rel)
            if stamp(path.lstat()) != cached['stamp']:
                raise ValueError('来源有变更')
        except (OSError, ValueError):
            if summary is not None:
                summary['stale'] = summary.get('stale', 0) + 1
            continue
        for record in cached['rows']:
            t = record['type']
            face = record.get('face_index',0)
            meta = notes.get((rel,face),{})
            parts = {part.casefold() for part in Path(rel).parts}
            if t == 'image' and (meta.get('ref') or 'references' in parts or '01_精选参考' in parts):
                t = 'reference'
            if kind and t!=kind:
                continue
            if meta.get('sha') and meta['sha'] != record['sha256']:
                meta = {}
            if t == 'font':
                r = mounted_font(root,src['id'],rel,path,record,meta)
            else:
                name = record['name']
                style_id = meta.get('style_id') or record.get('style_id')
                title = style_names.get(style_id) if isinstance(style_id,str) else None
                if t == 'motion' and path.suffix.lower()=='.png':
                    if path.name=='reference.png':
                        study = art_sources.metadata(root,Path(rel).parents[1]/'source.json',{})
                        name = safe_description(study.get('title')) if isinstance(study,dict) else ''
                        name = name or path.parent.parent.name
                    else:
                        name = path.stem
                r = item(src['id'], rel, path, t, name, record['sha256'],
                         tags=words(title,record.get('tags'), meta.get('page'), meta.get('features')),
                         detail=safe_description(meta.get('detail') or record.get('detail')),
                         style_id=style_id, width=record.get('width'), height=record.get('height'))
                if rel in covers:
                    r['_cover_root'],r['_preview'],r['_cover_sha'] = covers[rel]
                elif t == 'motion' and path.name == 'style.yaml':
                    try:
                        cover = paths.checked(root, path.parent/'preview.webp')
                        if cover.is_file():
                            r.update(_preview=cover, _cover_root=root)
                    except (ValueError,OSError):
                        pass
            r['_root'] = root
            r['_unique'] = counts[(r['sha256'],face)] == 1
            yield r


class Library:
    def __init__(self, data=None, deck=None):
        self.data = Path(data) if data is not None else paths.data_root()
        self.deck = Path(deck or os.getenv('DAD_ROOT') or DEFAULT_DECK).resolve()
        self.store = Store(self.data, self.deck)

    def sources(self):
        return ([dict(id=s, name=name, available=True, managed=True) for s,name in BUILTINS.items()]
                + [self.store.summary(src) for src in self.store.sources().values()])

    def add(self, path, name='', kind='auto'):
        return self.store.register(path, name, kind, probe)

    def remove(self, source):
        return self.store.remove(source)

    def refresh(self, source):
        with self.store.transaction():
            src = self.store.sources().get(source)
            if not src:
                raise ValueError('请选择已登记的外部来源')
            if not self.store.summary(src)['available']:
                return self.store.summary(src)
            return self.store.summary(src, self.store.scan(src, probe, persist=True))

    def relocate(self, source, path):
        return self.store.register(path, '', '', probe, source)

    def label(self, source, id, tags=None, note=None, approved=None):
        with self.store.transaction():
            row = self.find(id, source)
            labels = self.store.read(self.store.labels)
            record = labels.get(id, {})
            if tags is not None:
                if (not isinstance(tags,list) or len(tags)>16
                        or not all(isinstance(tag,str) and len(tag)<=40 for tag in tags)):
                    raise ValueError('最多添加 16 个标签，每个标签不超过 40 字')
                record['tags'] = words(tags)
            if note is not None:
                if not isinstance(note,str) or len(note)>500:
                    raise ValueError('请将本地笔记控制在 500 字内')
                record['note'] = note.strip()
            if approved is not None:
                if type(approved) is not bool or (approved and (
                        row['permission'] in ('reference','restricted') or not row.get('render_ok',True))):
                    raise ValueError('这条来源不允许随稿交付，请选择已有授权的其他来源')
                record['approved'] = approved
            record.update(source=source, location=key(source, row['_rel'], row['face_index']),
                          sha256=row['sha256'], face_index=row['face_index'])
            labels[id] = record
            self.store.write(self.store.labels, labels)
        return dict(id=id, saved=True)

    def rows(self, source='', kind='', summaries=None, requested=None):
        selected = {source} if source else set(BUILTINS)
        labels = self.store.read(self.store.labels)
        # A rename can suggest notes for review, never inherit a grant from a different ID.
        by_content = defaultdict(list)
        locations = set()
        for label in labels.values():
            if not isinstance(label, dict):
                raise ValueError('本地标注格式有误，已保留原文件')
            if label.get('source'):
                by_content[(label['source'],label.get('sha256'),label.get('face_index'))].append(label)
                locations.add(label.get('location'))

        def candidates():
            yield from builtins(self.data, self.deck, selected, kind)
            for sid,src in self.store.sources().items():
                if not source or sid==source:
                    yield from external(self.store, src, kind, (summaries or {}).get(sid), requested)
        for row in candidates():
            if kind and row['type'] != kind:
                continue
            custom = labels.get(row['id'], {})
            if not custom:
                if key(row['source'],row['_rel'],row['face_index']) in locations:
                    row['review'] = 'changed'
                elif row.get('_unique'):
                    old = by_content.get((row['source'],row['sha256'],row['face_index']), [])
                    if len(old) == 1:
                        row['review'] = 'renamed'
                        custom = {k:old[0][k] for k in ('tags','note') if k in old[0]}
                    elif old:
                        row['review'] = 'ambiguous'
            row.update(local_tags=custom.get('tags', []), note=custom.get('note', ''))
            row['tags'] = words(row['tags'],row['local_tags'])
            if row['type'] in ('reference','motion','style'):
                row['permission'] = 'reference'
            elif row.get('restricted') or not row.get('render_ok',True):
                row['permission'] = 'restricted'
            else:
                row['permission'] = 'approved' if custom.get('approved') is True else 'unverified'
            yield row

    def find(self, asset_id, source):
        if not isinstance(source,str) or not source or not isinstance(asset_id,str) or not re.fullmatch('[0-9a-f]{32}', asset_id):
            raise ValueError('请选择有效来源和资源')
        for row in self.rows(source, requested=asset_id):
            if row['id'] == asset_id:
                checked_file(self.data, self.deck, row)
                return row
        raise ValueError('资源已变更或来源不可用，请刷新')

    def search(self, query='', source='', kind='', text='', offset=0, limit=40, group=False):
        if kind and kind not in TYPES:
            raise ValueError('资源类型无效')
        if not all(isinstance(s,str) and len(s)<=500 for s in (query, source, text)):
            raise ValueError('搜索内容过长或格式无效')
        offset = max(0, int(offset))
        limit = max(1, min(100, int(limit)))
        sources = self.sources()
        if source and not any(s['id']==source for s in sources):
            raise ValueError('来源未登记')
        tokens = query.casefold().split()
        rows = []
        summaries = {src['id']:src for src in sources}
        for row in self.rows(source, kind, summaries):
            terms = [row['name'], summaries.get(row['source'],{}).get('name'), row.get('family'),
                     row.get('style_id'), row.get('detail'),
                     row.get('note'), *row['tags']]
            hay = ' '.join(str(t) for t in terms if t).casefold()
            if all(t in hay for t in tokens):
                rows.append(row)
        order = ['image','reference','font','motion','style']
        rows.sort(key=lambda r:(order.index(r['type']), r['name'].casefold(), r['source'], r['id']))
        groups = {}
        for row in rows:
            key = (row['sha256'], row['face_index'])
            groups.setdefault(key, []).append(row)

        def describe(row):
            info = public(row)
            info['copies'] = len(groups[(row['sha256'], row['face_index'])])
            info['preview'] = bool(row.get('_preview')) or row['_path'].suffix.lower() in paths.IMAGES or row['type']=='font'
            if text and row['type'] == 'font':
                file = checked_file(self.data, self.deck, row)
                result = pad_fonts.check_face(file, row, text)
                info.update(missing=result['missing'], covered=result['covered'])
            return info

        if group:
            visible = list(groups.values())[offset:offset+limit]
            items = [dict(describe(batch[0]), alternatives=[describe(r) for r in batch[1:]]) for batch in visible]
        else:
            items = [describe(row) for row in rows[offset:offset+limit]]
        return dict(items=items, sources=sources, total=len(groups) if group else len(rows),
                    records=len(rows), offset=offset, limit=limit)

    def preview(self, source, id, text=''):
        row = self.find(id, source)
        file = row['_path']
        if row.get('_preview'):
            cover = row['_preview']
            root = row.get('_cover_root') or (self.deck if row['source']=='motion' else self.data)
            file = paths.checked(Path(cover.anchor) if row.get('_curated') else root, cover)
            if row.get('_cover_sha') and digest(file) != row['_cover_sha']:
                raise ValueError('预览图已变更，请刷新来源')
        if row['type'] == 'font':
            return pad_fonts.preview_face(file, row, text[:32].strip())
        if file.suffix.lower() not in paths.IMAGES:
            raise ValueError('该资源仅提供静态信息')
        with Image.open(file) as image:
            image.thumbnail((850, 620))
            out = io.BytesIO()
            image.convert('RGBA').save(out, 'PNG')
            return out.getvalue()

    def selected(self, source, id):
        row = self.find(id, source)
        if row['permission'] != 'approved':
            raise ValueError('仅可导出已确认允许随稿交付的图片和字体')
        file = row['_path']
        ext = file.suffix.lower()
        if ext not in (FONT_EXT if row['type']=='font' else paths.IMAGES):
            raise ValueError('暂不支持此类交付')
        data = file.read_bytes()
        if hashlib.sha256(data).hexdigest() != row['sha256']:
            raise ValueError('素材在读取时已更换，请刷新')
        return 'ad-'+row['sha256'][:24]+ext, data

    def copy(self, source, id, deck):
        """Only the local CLI can write to a selected working copy."""
        dest = path_root(deck)
        protected = self.store.roots() + [Path(src['path']) for src in self.store.sources().values()]
        if (any(intersects(dest, root) for root in protected)
                or not paths.checked(dest, dest/'index.html', allow_missing=True).is_file()):
            raise ValueError('请选择独立 HTML 工程副本，不能写入图库或受管原稿')
        filename, data = self.selected(source, id)
        folder = 'fonts' if Path(filename).suffix in FONT_EXT else 'images'
        rel = f'assets/{folder}/{filename}'
        output = paths.checked(dest, dest/rel, allow_missing=True)
        output.parent.mkdir(parents=True, exist_ok=True)
        try:
            with output.open('xb') as stream:
                stream.write(data)
        except FileExistsError:
            if output.read_bytes()!=data:
                raise ValueError('工程内有同名异物，已保留原件') from None
        return dict(file=rel)
