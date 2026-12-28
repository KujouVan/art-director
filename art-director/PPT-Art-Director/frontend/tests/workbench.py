"""Launch one private test server. Only fixture projects can receive writes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
temp_root = ROOT / 'test-artifacts'
temp_root.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="ui-test-", dir=temp_root) as tmp:
    data = Path(tmp).resolve()
    os.environ["PAD_DATA"] = str(data)
    os.environ["DAD_ROOT"] = str(data / "studio-engine")
    import app
    import art_studio as studio

    assert app.DATA == data != app.ROOT and app.PROJECTS.parent == data
    assert studio.storage().parent == data and studio.builtins().parent == data
    (studio.DECK / "scripts").mkdir(parents=True)
    (studio.DECK / "scripts/verify_deck.py").touch()
    app.PROJECTS.mkdir()
    (app.LIBRARY / "inbox").mkdir(parents=True)
    style = next((ROOT / 'styles').glob('*/style.yaml'))
    style_dir = app.STYLES / style.parent.name
    style_dir.mkdir(parents=True)
    shutil.copyfile(style, style_dir / "style.yaml")
    for key, status in (('ready','ready'),('busy','running')):
        app.save_project(dict(id=key, name=key+'.pptx', status=status, pages=2 if key=='ready' else 0,
                              motion_strategy='hybrid' if key=='ready' else 'native',
                              style_id=style_dir.name, covers=[]))
    index = studio.builtins() / 'local' / 'index.html'
    index.parent.mkdir(parents=True)
    index.write_text('<title>Local</title><section>Browser test</section>', encoding='utf8')
    staged = []

    def record_intake(folder, step):
        assert folder.parent == studio.storage() and step == 'prepare'
        staged.append(json.loads((folder / 'work/brief.json').read_text('utf8')))

    with patch.object(studio, 'start', record_intake), app.ThreadingHTTPServer(('127.0.0.1',0), app.Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            subprocess.run(['node', 'tests/fixture.mjs', str(server.server_port)],
                           cwd=ROOT / 'frontend', check=True, timeout=90)
        finally:
            server.shutdown()
            thread.join()
    assert index.is_file() and (app.PROJECTS / 'busy/project.json').is_file()
    assert not (app.PROJECTS / 'ready').exists()
    assert len(list((data / '.trash/projects').glob('ready-*/project.json'))) == 1
    assert [s['output_format'] for s in staged] == ['html','pptx'], staged
    assert staged[0]['intensity'] == 'cinematic' and staged[0]['pages'] == 4
    assert staged[0]['method'] == 'chat' and staged[1]['method'] == 'quick'
    assert staged[1]['text'] == '第一节\n内容'
    print("PASS: real intake and trash endpoints, simulated creation worker")
