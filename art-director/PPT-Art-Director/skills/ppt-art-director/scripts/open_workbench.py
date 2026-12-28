"""Locate and start the installed local workbench, verifying exact root ownership and version sync."""
import argparse
import json
import workbench_client
import sys
from pathlib import Path
from urllib.request import Request, urlopen


def _http_json(url, data=None, timeout=30):
    body = json.dumps(data).encode('utf-8') if data is not None else None
    headers = {'Content-Type': 'application/json'} if body is not None else {}
    req = Request(url, data=body, headers=headers)
    with urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _warn_version_drift(info, live_version, root):
    installed_ver = (info.get('version') or '').strip()
    edition = (info.get('edition') or 'all').strip() or 'all'
    if installed_ver and live_version and installed_ver != live_version:
        print(
            f'[版本提示] 已安装的 {edition} 版插件 ({installed_ver}) 与工作台底座 ({live_version}) 不一致，'
            f'请运行：python -X utf8 "{root / "scripts/install_skill.py"}" upgrade --target {edition}',
            file=sys.stderr,
        )


def import_attachment(url, source):
    source = Path(source).expanduser().resolve(strict=True)
    if source.suffix.lower() != '.pptx':
        raise ValueError('附件必须是 PPTX 文件')
    res = _http_json(url + 'api/import-local', {'path': str(source), 'reuse': True}, timeout=60)
    return res, not res.get('reused', False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', help='用户在聊天中提供的 PPTX 绝对路径')
    args = parser.parse_args()
    config = Path(__file__).resolve().parents[1] / 'workbench.json'
    if not config.exists():
        raise RuntimeError('工作台尚未登记，请在工作台根目录运行 python -X utf8 scripts/install_skill.py upgrade --target all')
    info = json.loads(config.read_text(encoding='utf-8'))
    root = Path(info['root']).resolve()
    service = workbench_client.ensure(root, info['url'],
                                      lambda url: _http_json(url + 'api/version', timeout=3))
    url = service['url']
    _warn_version_drift(info, service['version'], root)

    if args.input:
        project, created = import_attachment(url, args.input)
        print(json.dumps({'project': project['id'], 'name': project['name'], 'status': project['status'], 'created': created}, ensure_ascii=False))
    print(url + '#projects')


if __name__ == '__main__':
    main()
