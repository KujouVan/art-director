"""Use a real loopback workbench and only public, disposable files."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
DECK = ROOT.parent/'Deck-Art-Director'
sys.path.insert(0, str(ROOT))

def hashes(source):
    return {file.name: hashlib.sha256(file.read_bytes()).digest()
            for file in source.iterdir() if file.is_file()}

with tempfile.TemporaryDirectory(prefix='资源测试 ') as temp:
    home = Path(temp).resolve()
    data = home/'隔离数据'
    source = home/'图库 B'
    os.environ.update(PAD_DATA=str(data), DAD_ROOT=str(DECK), HOME=str(home), USERPROFILE=str(home))
    import app
    app.initialize()
    assert app.DATA == data != ROOT
    source.mkdir()
    def sample(slug):
        return ROOT.parent/'docs/demo-previews'/slug/'cover.webp'
    for slug in ['deep-sonar', 'quiet-hours', 'city-shade']:
        shutil.copyfile(sample(slug), source/(slug+'.webp'))
    shutil.copyfile(sample('deep-sonar'), app.STYLES/'constructivism/references/sonar.webp')
    app.font_library.import_fonts(DECK/'decks/city-shade/assets/fonts', data/'library/fonts')
    before = hashes(source)
    with app.ThreadingHTTPServer(('127.0.0.1',0), app.Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            subprocess.run(['node','tests/assets.mjs',str(server.server_port),str(source),sys.executable],
                           cwd=ROOT/'frontend',check=True,timeout=160)
        finally:
            server.shutdown()
            thread.join(5)
    assert hashes(source)==before and len(list(source.iterdir()))==len(before)
    assert json.loads((data/'.resources/sources.json').read_text('utf8'))=={}
    print('PASS UI removed only the registration. Original source hashes match.')

    # Cross the actual CLI, workbench ZIP and presentation-only exporter boundaries.
    import base64
    from functools import partial
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    import io
    import re
    from zipfile import ZipFile
    import art_studio
    from asset_catalog import Library

    def deck_cli(script, *args):
        return json.loads(subprocess.check_output(
            [sys.executable,'-B','-X','utf8',DECK/'scripts'/script,*args], cwd=home))

    lib = Library()
    sid = lib.add(str(source),'离线素材 B','image')['id']
    row = lib.search(source=sid,query='deep-sonar')['items'][0]
    lib.label(sid,row['id'],tags=['私库专用标签'],note='未公开笔记',approved=True)
    work = home/'两页样稿'
    font = lib.search(source='fonts')['items'][0]
    result = deck_cli('scaffold_deck.py','两页样稿','--out',work,'--fonts',font['id'])
    assert result['bundled_fonts'][0]['status']=='permission_required'
    assert not list((work/'assets/fonts').iterdir())
    rel = deck_cli('list_assets.py','copy',sid,row['id'],'--deck',work)['file']
    original = (source/'deep-sonar.webp').read_bytes()
    assert (work/rel).read_bytes()==original
    unused = (source/'city-shade.webp').read_bytes()
    index = work/'index.html'
    slides = (f'<section class="slide active visible"><h1>第一页</h1><img id="chosen" src="{rel}" width="1120"></section>'
              '<section class="slide"><h1>第二页</h1></section>')
    index.write_text(re.sub(r'<section .*?</deck-stage>', slides+'</deck-stage>',
                            index.read_text('utf8'),count=1,flags=re.S), 'utf8')
    lib.remove(sid)
    assert hashes(source)==before
    source.rename(home/'已断开的目录')
    assert not source.exists()
    private = [s.encode() for s in (str(home),home.as_posix(),sid,'私库专用标签','未公开笔记','离线素材 B',
               'sources.json','annotations.json','X-Studio-Session','city-shade.webp')]
    archive = art_studio.deck_zip(work)
    with ZipFile(io.BytesIO(archive)) as z:
        assert z.read(rel)==original
        assert set(n for n in z.namelist() if not n.startswith('runtime/'))=={'index.html','assets/fonts.css',rel}
        for name in z.namelist():
            content = z.read(name)
            assert unused not in content and not any(t in content for t in private), name
        z.extractall(home/'reopen')

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(work))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            subprocess.run(['node','tests/asset_offline.mjs',str(server.server_port),str(home)],
                           cwd=ROOT/'frontend',check=True,timeout=100)
        finally:
            server.shutdown()
            thread.join(5)
    standalone = (home/'offline.html').read_bytes()
    assert base64.b64encode(original) in standalone and base64.b64encode(unused) not in standalone
    assert not any(t in standalone for t in private)
    print('PASS licensed selection only. No private labels, paths, unselected artwork or unverified font.')
