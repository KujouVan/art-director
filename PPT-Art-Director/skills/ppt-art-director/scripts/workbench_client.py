"""Shared by both Skill launchers. This file ships with the installed Skill."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.parse import urlsplit


def ensure(root, configured_url, get_version, *, workspace=None):
    root = Path(root).resolve()
    if not (root / 'app.py').is_file():
        raise RuntimeError(f'工作台目录已移动或缺少 app.py，请重新登记。{root}')
    # A copied handoff command may run from another installation's shell.
    # It is attach-only: never start a server or fall back to an unrelated port.
    if workspace is None and (root.parent / 'portable.json').is_file():
        workspace = root.parent.parent / 'Data'
    pinned = workspace is not None
    if pinned and not Path(workspace).is_absolute():
        raise ValueError('请使用领取说明中的完整工作区路径')
    data = Path(workspace if pinned else os.environ.get('PAD_DATA') or root).resolve()
    address = urlsplit(configured_url)
    if (address.scheme != 'http' or address.hostname not in ('127.0.0.1', 'localhost')
            or address.username is not None or address.path not in ('', '/') or address.query or address.fragment):
        raise RuntimeError('工作台地址必须是本机 HTTP 地址')
    port = None if pinned else int(os.environ.get('PAD_PORT') or address.port or 8765)
    if not pinned and not 1 <= port <= 65535:
        raise RuntimeError('工作台端口无效')

    def probe(endpoint, instance=None):
        try:
            info = get_version(endpoint)
        except OSError as exc:
            # A refused connection is a normal cold start. A timeout or bad
            # response is not evidence that the directory is free.
            if isinstance(getattr(exc, 'reason', exc), ConnectionRefusedError):
                return None
            raise RuntimeError(f'无法确认工作台归属，请检查 {endpoint}') from exc
        except (RuntimeError, ValueError) as exc:
            raise RuntimeError(f'端口冲突，无法识别 {endpoint} 上的程序') from exc
        if instance and (not isinstance(info, dict) or info.get('instance') != instance):
            return None
        if not (isinstance(info, dict) and info.get('version') and info.get('root')
                and (not pinned or info.get('code_root'))
                and Path(info['root']).resolve() == data
                and Path(info.get('code_root') or info['root']).resolve() == root):
            raise RuntimeError(f'端口冲突，{endpoint} 属于其他工作台或无法确认目录。'
                               '请先保存并关闭原工作台，或为另一数据目录设置不同的 PAD_PORT。')
        return dict(root=str(data), code_root=str(root), url=endpoint, version=info['version'],
                    handoff_protocol=info.get('handoff_protocol'))

    # Reuse a service on a non-default port only when both its instance ID and
    # paths match. Never trust a stale PID or an arbitrary URL from a data file.
    try:
        hint = json.loads((data / '.server.json').read_text('utf-8'))
        live_port, instance = hint['port'], hint['instance']
        if (type(live_port) is int and 1 <= live_port <= 65535 and isinstance(instance, str) and instance
                and (pinned or (live_port != port and not os.environ.get('PAD_PORT')))):
            old = probe(f'http://127.0.0.1:{live_port}/', instance)
            if old:
                if pinned:
                    old['instance'] = instance
                return dict(status='online', **old)
    except (OSError, KeyError, TypeError, ValueError):
        pass

    if pinned:
        raise RuntimeError('指定工作区未打开或登记已过期，请打开原工作台后重试。没有切换工作区。')

    url = f'http://127.0.0.1:{port}/'
    live = probe(url)
    if live:
        return dict(status='online', **live)
    env = dict(os.environ, PAD_PORT=str(port), PAD_DATA=str(data))
    subprocess.run([sys.executable, '-X', 'utf8', str(root / 'scripts/check_environment.py')],
                   cwd=root, env=env, check=True, stdout=sys.stderr)
    data.mkdir(parents=True, exist_ok=True)
    with (data / 'server.log').open('ab') as stdout, (data / 'server-error.log').open('ab') as stderr:
        process = subprocess.Popen(
            [sys.executable, '-X', 'utf8', str(root / 'app.py')], cwd=root, env=env,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
            stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr,
        )
    for _ in range(30):
        time.sleep(0.5)
        live = probe(url)
        if live:
            return dict(status='started', **live)
        if process.poll() is not None:
            break
    raise RuntimeError(f'工作台未启动，请检查数据目录占用、PAD_PORT 和 {data / "server-error.log"}')
