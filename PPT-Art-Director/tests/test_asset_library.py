"""Real disk, synthetic assets only. No production profiles or external hosts."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class AssetFixture(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory(prefix="资源 测试 ")
        self.addCleanup(sandbox.cleanup)
        self.home = Path(sandbox.name).resolve()
        self.data = self.home / "工作台"
        self.library = self.data / "library"
        roots = patch.multiple(app, DATA=self.data, STYLES=self.data / "styles",
                               LIBRARY=self.library, PROJECTS=self.data / "projects")
        roots.start()
        self.addCleanup(roots.stop)
        self.style = app.STYLES / "paper"
        self.refs = self.style / "references"
        self.refs.mkdir(parents=True)
        (self.style / "style.yaml").write_text("id: paper\nname: 纸张\n", "utf8")
        self.file = self.refs / "sample.png"
        self.rel = "references/sample.png"
        self.manifest = self.style / "references.json"
        Image.new("RGB", (40, 23), "red").save(self.file)

    def tag(self, note="手工标注", rel=None):
        return app.Handler.action(None, "/api/tags", dict(
            style="paper", file=rel or self.rel, tags=dict(notes=note, features=["人工"])))


class LabelTests(AssetFixture):
    def test_queries_never_write_even_on_first_visit_or_disconnect(self):
        app.all_styles()
        self.assertFalse(self.manifest.exists())
        self.tag()
        old = self.manifest.read_bytes()
        self.refs.rename(self.style / "offline")
        self.assertFalse(app.get_style("paper")["references"])
        self.assertEqual(old, self.manifest.read_bytes())
        (self.style / "offline").rename(self.refs)
        self.assertEqual(app.retrieve("paper", "人工")[0]["notes"], "手工标注")
        self.assertEqual(old, self.manifest.read_bytes())

    def test_offline_notes_survive_other_writes_and_changed_pixels(self):
        self.tag()
        self.file.rename(self.style / "old.png")
        Image.new("RGB", (42, 22), "green").save(self.refs / "other.png")
        self.tag("另一张", "references/other.png")
        self.assertEqual(app.read_json(self.manifest)[self.rel]["notes"], "手工标注")
        Image.new("RGB", (35, 28), "blue").save(self.file)
        rows = {r["file"]: r for r in app.scan_style("paper")}
        self.assertEqual(rows[self.rel]["features"], [])
        self.tag("新图")
        (self.style / "old.png").replace(self.file)
        rows = {r["file"]: r for r in app.scan_style("paper")}
        self.assertEqual(rows[self.rel]["notes"], "手工标注")
        self.assertEqual(rows["references/other.png"]["notes"], "另一张")

    def test_cannot_tag_a_missing_file(self):
        self.tag()
        old = self.manifest.read_bytes()
        self.file.unlink()
        with self.assertRaises(ValueError):
            self.tag("不能覆盖")
        self.assertEqual(old, self.manifest.read_bytes())


class SharedQueries(AssetFixture):
    def cli(self, *args):
        import subprocess
        deck = app.ROOT.parent/'Deck-Art-Director'
        return json.loads(subprocess.check_output(
            [sys.executable, '-B', '-X', 'utf8', deck/'scripts/list_assets.py', *args],
            cwd=self.home, env=dict(os.environ, PAD_DATA=str(self.data))))

    def test_cli_uses_same_separated_data_and_order_as_web(self):
        curated = self.library/'style-packs/paper'
        curated.mkdir(parents=True)
        (curated/'style.yaml').write_text("id: paper\nname: 精选\n", "utf8")
        rel = 'library/mrfz/01_精选参考/a.png'
        (self.data/rel).parent.mkdir(parents=True)
        (self.data/rel).write_bytes(self.file.read_bytes())
        app.write_json(curated/'references.json', [dict(id='C0001', path=rel, direct_asset_use=False)])
        before = (curated/'references.json').read_bytes()
        rows = self.cli('styles')
        self.assertEqual(len(rows['frontend_slides_bold_templates']), 34)
        self.assertEqual([(s['name'], s['references_count']) for s in rows['art_director_styles']],
                         [('精选', 1)])
        self.assertEqual([x['name'] for x in app.all_styles()], ['精选'])
        self.assertEqual(before, (curated/'references.json').read_bytes())
        self.assertFalse(self.manifest.exists())

    def test_font_roles_override_and_missing_char(self):
        src = app.ROOT.parent/'Deck-Art-Director/decks/city-shade/assets/fonts'
        fonts = self.library/'fonts'
        first = app.font_library.import_fonts(src, fonts)['fonts'][0]
        app.font_library.save_font_override(fonts, first['id'], roles=['hero_title'], traits=['手工用途'])
        rows = self.cli('fonts', '--query', first['family'])
        self.assertTrue(rows)
        self.assertIn('手工用途', rows[0]['traits'])
        self.assertEqual(rows[0]['roles'][0], 'hero_title')
        rows = self.cli('search', '--type', 'font', '--text', '文\U0010ffff')
        self.assertIn('\U0010ffff', rows['items'][0]['missing'])
        self.assertNotIn(str(self.data), json.dumps(rows, ensure_ascii=False))
        # An unreadable override file must never become an empty replacement on save.
        file = fonts/'overrides.json'
        file.write_bytes(b'{"truncated":')
        with self.assertRaisesRegex(ValueError, 'overrides.json'):
            app.font_library.save_font_override(fonts, first['id'], roles=['hero_title'])
        self.assertEqual(file.read_bytes(), b'{"truncated":')


class SourceTests(AssetFixture):
    def setUp(self):
        super().setUp()
        from asset_catalog import Library
        self.lib = Library(self.data, self.home/'测试 Deck')
        self.other = self.home/'只读 图库 B'
        self.other.mkdir()
        self.b = self.other/'sample.png'
        self.b.write_bytes(self.file.read_bytes())

    def add(self, kind='auto'):
        return self.lib.add(str(self.other), '图集 B', kind)['id']

    def test_unbundled_styles_wait_for_images_but_custom_drafts_are_visible(self):
        def gallery():
            return [s['style_id'] for s in self.lib.search(source='styles', kind='style')['items']]

        self.assertEqual(gallery(), ['paper'])
        self.file.unlink()
        self.assertEqual(gallery(), [])
        self.assertTrue((self.style / 'style.yaml').is_file())
        draft = app.STYLES / 'custom' / 'my-style'
        draft.mkdir(parents=True)
        (draft / 'style.yaml').write_text("id: my-style\nname: 草稿\n", "utf8")
        self.assertEqual(gallery(), ['my-style'])
        self.file.write_bytes(self.b.read_bytes())
        self.assertCountEqual(gallery(), ['paper', 'my-style'])

    def test_duplicate_contents_separate_use_and_offline_recovery(self):
        self.tag()
        sid = self.add()
        original = self.b.read_bytes()
        result = self.lib.search(query='sample')
        self.assertEqual(result['total'], 2)
        a, b = sorted(result['items'], key=lambda r:r['type'], reverse=True)
        self.assertEqual(a['copies'], 2)
        self.assertEqual(a['permission'], 'reference')
        self.assertEqual(b['permission'], 'unverified')
        self.assertNotIn('人工', b['tags'])
        self.assertNotIn(str(self.other), json.dumps(result,ensure_ascii=False))
        with self.assertRaises(ValueError):
            self.lib.label(a['source'], a['id'], approved=True)
        self.lib.label(sid, b['id'], note='独立用途', tags=['静物'], approved=True)
        self.assertEqual(self.lib.search(query='静物')['total'], 1)
        self.assertEqual(self.lib.search(source='styles',kind='reference')['items'][0]['permission'],'reference')
        cache = self.lib.store.index_file(sid)
        cache.write_text('{', 'utf8')
        self.assertEqual(self.lib.find(b['id'], sid)['permission'],'approved')
        cache.unlink(missing_ok=True)
        self.lib.refresh(sid)
        self.assertEqual(self.lib.find(b['id'], sid)['note'],'独立用途')
        new = self.home/'搬家 B'
        self.other.rename(new)
        self.assertEqual(self.lib.search(source=sid)['total'], 0)
        self.assertFalse(next(s['available'] for s in self.lib.sources() if s['id']==sid))
        self.lib.relocate(sid, str(new))
        self.assertEqual(self.lib.find(b['id'], sid)['permission'],'approved')
        self.lib.remove(sid)
        self.assertFalse(any(x['id']==sid for x in self.lib.sources()))
        self.assertEqual((new/self.b.name).read_bytes(), original)
        self.assertEqual(list(new.iterdir()), [new/self.b.name])
        self.assertEqual(app.retrieve('paper','人工')[0]['notes'], '手工标注')

    def test_overlap_boundaries_and_incremental_refresh(self):
        for root in (self.home, self.data, self.style, self.home/'missing'):
            with self.assertRaises(ValueError):
                self.lib.add(str(root),'不允许','auto')
        sid = self.add()
        inner = self.other/'子目录'
        inner.mkdir()
        for root in (self.other, inner):
            with self.assertRaises(ValueError):
                self.lib.add(str(root),'重叠','auto')
        self.assertEqual(self.lib.refresh(sid)['reused'], 1)
        first = self.lib.search(source=sid)['items'][0]
        self.lib.label(sid, first['id'], approved=True)
        Image.new("RGB",(80,15),"green").save(self.b)
        with self.assertRaises(ValueError):
            self.lib.find(first['id'], sid)
        self.lib.refresh(sid)
        after = self.lib.search(source=sid)['items'][0]
        self.assertNotEqual(first['id'], after['id'])
        self.assertEqual(after['permission'], 'unverified')
        self.assertEqual(self.lib.search(query='sample')['total'],2)
        self.assertEqual(after['copies'],1)

    def test_real_file_copy_only_on_approval_and_not_into_source(self):
        sid = self.add()
        row = self.lib.search(source=sid)['items'][0]
        dest = self.home/'演示工程'
        dest.mkdir()
        (dest/'index.html').write_text('test', 'utf8')
        with self.assertRaises(ValueError):
            self.lib.copy(sid, row['id'], str(dest))
        self.lib.label(sid, row['id'], approved=True)
        (self.other/'index.html').write_text('test','utf8')
        with self.assertRaises(ValueError):
            self.lib.copy(sid, row['id'], str(self.other))
        rel = self.lib.copy(sid, row['id'], str(dest))['file']
        self.assertEqual((dest/rel).read_bytes(), self.b.read_bytes())
        self.assertFalse(self.b.name in rel)
        self.lib.label(sid, row['id'], approved=False)
        with self.assertRaises(ValueError):
            self.lib.copy(sid, row['id'], str(dest))

    def test_mounted_font_coverage_and_reference_type(self):
        self.b.unlink()
        raw = next((app.ROOT.parent/'Deck-Art-Director/decks/city-shade/assets/fonts').glob('*.ttf'))
        (self.other/'字样.ttf').write_bytes(raw.read_bytes())
        sid = self.add('font')
        result = self.lib.search(source=sid, text='中\U0010ffff')
        self.assertFalse(result['items'][0]['covered'])
        self.assertEqual(result['items'][0]['permission'],'unverified')
        self.assertIsInstance(result['items'][0]['installed'],bool)
        self.lib.remove(sid)
        self.b.write_bytes(self.file.read_bytes())
        sid = self.add('reference')
        rows = self.lib.search(source=sid)['items']
        self.assertEqual(len(rows), 1)
        with self.assertRaises(ValueError):
            self.lib.label(sid, rows[0]['id'], approved=True)

    def test_rename_suggests_notes_but_duplicates_and_replacements_get_no_grants(self):
        sid = self.add()
        old = self.lib.search(source=sid)['items'][0]
        self.lib.label(sid, old['id'], tags=['旧标签'], note='原件', approved=True)
        saved = self.lib.store.labels.read_bytes()
        duplicate = self.other/'新名字.png'
        duplicate.write_bytes(self.b.read_bytes())
        self.lib.refresh(sid)
        copy = self.lib.search(source=sid,query='新名字')['items'][0]
        self.assertEqual((copy['note'],copy['permission']), ('','unverified'))
        self.b.unlink()
        stale = self.lib.search(source=sid)
        self.assertEqual(next(s['stale'] for s in stale['sources'] if s['id']==sid),1)
        self.lib.refresh(sid)
        renamed = self.lib.search(source=sid)['items'][0]
        self.assertEqual((renamed['review'],renamed['note'],renamed['permission']),
                         ('renamed','原件','unverified'))
        Image.new('RGB',(100,70),'green').save(self.b)
        self.lib.refresh(sid)
        changed = self.lib.search(source=sid,query='sample')['items'][0]
        self.assertEqual((changed['review'],changed['note'],changed['permission']),
                         ('changed','','unverified'))
        duplicate.replace(self.b)
        self.lib.refresh(sid)
        self.assertEqual(self.lib.find(old['id'],sid)['permission'],'approved')
        self.assertEqual(self.lib.store.labels.read_bytes(), saved)

    def test_readonly_inventory_skips_hidden_and_never_creates_index(self):
        from resource_store import inventory
        for name in ('下级 目录','.git'):
            nested = self.other/name
            nested.mkdir()
            (nested/'a.png').write_bytes(self.file.read_bytes())
        with patch.object(Path,'read_bytes',side_effect=AssertionError('no reads')):
            data = inventory([str(self.other)])
        self.assertEqual(data[0]['files'],2)
        self.assertEqual(data[0]['by_type'],{'image':2})
        self.assertNotIn('sample',json.dumps(data))
        self.assertFalse(self.lib.store.home.exists())
        with self.assertRaises(ValueError):
            inventory([str(self.other), str(self.other/'下级 目录')])

    @unittest.skipUnless(os.name == 'nt', 'NTFS junction test')
    def test_nested_windows_junction_cannot_escape_inventory_mount_or_copy(self):
        import _winapi
        from resource_store import inventory
        dest = self.home/'副本'
        dest.mkdir()
        (dest/'index.html').write_text('sample','utf8')
        for junction in (self.other/'跨界', dest/'assets'):
            _winapi.CreateJunction(str(self.refs),str(junction))
            self.addCleanup(os.rmdir,junction)
        result = inventory([str(self.other)])[0]
        self.assertEqual((result['files'],result['issues'].get('blocked')),(1,1))
        with self.assertRaises(ValueError):
            self.lib.add(str(self.other/'跨界'),'linked','image')
        sid = self.add()
        result = self.lib.search(source=sid)
        self.assertEqual(result['total'],1)
        fid = result['items'][0]['id']
        self.lib.label(sid, fid, approved=True)
        with self.assertRaises(ValueError):
            self.lib.copy(sid,fid,str(dest))
        self.assertEqual(list(self.refs.iterdir()), [self.file])

    def test_same_name_different_sources_and_invalid_cache_cannot_promote_reference(self):
        c = self.home/'同名目录 C'
        c.mkdir()
        Image.new('RGB',(32,28),'blue').save(c/self.b.name)
        sid = self.add('reference')
        another = self.lib.add(str(c),'图集 C','image')['id']
        cache = self.lib.store.index_file(sid)
        doc = json.loads(cache.read_text('utf8'))
        doc['files']['sample.png']['rows'][0]['type']='image'
        cache.write_text(json.dumps(doc),'utf8')
        results = self.lib.search(query='sample',group=True)
        self.assertEqual(results['total'],2)
        self.assertEqual(self.lib.search(source=another)['items'][0]['permission'],'unverified')
        ref = self.lib.search(source=sid)['items'][0]
        self.assertEqual(ref['permission'],'reference')
        with self.assertRaises(ValueError):
            self.lib.label(sid,ref['id'],approved=True)

    def test_invalid_marker_and_malformed_annotation_do_not_erase_previous_saved_file(self):
        sid = self.add()
        row = self.lib.search(source=sid)['items'][0]
        self.lib.label(sid,row['id'],tags=['saved'])
        ann = self.lib.store.labels
        ann.write_bytes(b'{invalid')
        with self.assertRaises(ValueError):
            self.lib.label(sid,row['id'],approved=True)
        self.assertEqual(ann.read_bytes(),b'{invalid')

    def test_font_scaffold_explicit_authorization_and_revoke(self):
        import subprocess
        deck = app.ROOT.parent/'Deck-Art-Director'
        fonts = self.library/'fonts'
        app.font_library.import_fonts(deck/'decks/city-shade/assets/fonts',fonts)
        item = self.lib.search(source='fonts')['items'][0]
        for approved, expected in ((True,'bundled'),(False,'permission_required')):
            self.lib.label('fonts',item['id'],approved=approved)
            target = self.home/('deck-'+expected)
            args = [sys.executable,'-B','-X','utf8',deck/'scripts/scaffold_deck.py','test',
                    '--out',target,'--fonts',item['id']]
            response = json.loads(subprocess.check_output(args,cwd=self.home,env=dict(os.environ,PAD_DATA=str(self.data))))
            result = response['bundled_fonts'][0]
            self.assertEqual(result['status'],expected)
            files = list((target/'assets/fonts').iterdir())
            self.assertEqual(len(files),int(approved))
            if approved:
                self.assertEqual(target/result['file'],files[0])
                self.assertIn('fonts/ad-',(target/'assets/fonts.css').read_text('utf8'))

    def test_curated_folder_and_style_pack_share_notes_only_while_both_mounted(self):
        from hashlib import sha256
        import shutil
        gallery = self.home/'paint'
        packs = self.home/'style-packs'
        pack = packs/'paper'
        pack.mkdir(parents=True)
        (pack/'style.yaml').write_text('id: paper\nname: 纸张\n','utf8')
        image = gallery/'01_精选参考/group/a.png'
        image.parent.mkdir(parents=True)
        shutil.copy(self.b, image)
        shutil.copy(self.b, gallery/'thumbnail.png')
        row = dict(path='library/paint/01_精选参考/group/a.png',
                   sha256=sha256(image.read_bytes()).hexdigest(), notes='构图笔记',
                   features=['斜分割'], page_type=['封面'], direct_asset_use=False)
        app.write_json(gallery/'筛选清单.json',dict(items=[
            dict(current_path=row['path'],selected=True,sha256=row['sha256'],design_note='初选'),
            dict(row,path='../../leak.png'),dict(row,path='thumbnail.png',selected=False)]))
        app.write_json(pack/'references.json',[row])
        art = self.lib.add(str(gallery),'原图','reference')['id']
        self.assertEqual(self.lib.search(source=art)['total'],1)
        self.assertEqual(self.lib.search(source=art)['items'][0]['detail'],'初选')
        style = self.lib.add(str(packs),'规则','style')['id']
        matches = self.lib.search(source=art,query='斜分割 封面')
        self.assertEqual(len(matches['items']),1)
        self.assertEqual(matches['items'][0]['detail'],'构图笔记')
        fid = self.lib.search(source=style)['items'][0]['id']
        self.assertTrue(self.lib.preview(style,fid).startswith(b'\x89PNG'))
        Image.new('RGB',(20,16),'green').save(image)
        with self.assertRaises(ValueError):
            self.lib.preview(style,fid)
        self.assertEqual(self.lib.refresh(art)['issues']['unmatched'],1)
        self.lib.remove(art)
        self.assertFalse(self.lib.search(source=style)['items'][0]['preview'])

    def test_library_source_keeps_notes_and_skips_motion_frame_files(self):
        self.tag()
        archive = self.home/'旧风格'
        target = archive/'paper'
        target.mkdir(parents=True)
        (target/'references').mkdir()
        (target/'style.yaml').write_bytes((self.style/'style.yaml').read_bytes())
        (target/'references.json').write_bytes(self.manifest.read_bytes())
        (target/self.rel).write_bytes(self.file.read_bytes())
        sid = self.lib.add(str(archive),'旧风格','style')['id']
        self.assertEqual(self.lib.search(source=sid,query='手工标注')['total'],1)
        folder = self.home/'motion-studies'
        frames = folder/'001/frames'
        frames.mkdir(parents=True)
        (frames/'reference.png').write_bytes(self.b.read_bytes())
        (frames/'frame-00.png').write_bytes(self.b.read_bytes())
        app.write_json(frames.parent/'source.json',dict(title='节奏练习',link='https://invalid.example/path'))
        motion = self.lib.add(str(folder),'动效学习','motion')['id']
        result = self.lib.search(source=motion)
        self.assertEqual(result['total'],1)
        self.assertEqual(result['items'][0]['name'],'节奏练习')
        self.assertNotIn('invalid.example',json.dumps(result))
