"""Cross-process ownership of a workspace. Kernel locks die with the process."""
from contextlib import contextmanager
import json
import os
import uuid


@contextmanager
def exclusive(data):
    data.mkdir(parents=True, exist_ok=True)
    path = data / ".server.lock"
    if path.is_symlink():
        raise RuntimeError("工作台锁文件不能是链接")
    # Never delete the lock file. A second opener must lock the same inode.
    with path.open("a+b") as lock:
        try:
            if os.name == "nt":
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError(f"数据目录已被占用或不可锁定，请检查现有工作台及目录权限。{data}") from exc
        yield


@contextmanager
def advertise(data, server):
    """A discovery hint only. A matching live response is always required."""
    path = data / ".server.json"
    server.instance_id = uuid.uuid4().hex
    tmp = data / (".server-" + server.instance_id + ".tmp")
    with tmp.open("x", encoding="utf-8") as stream:
        json.dump(dict(port=server.server_port, instance=server.instance_id, pid=os.getpid()), stream)
    tmp.replace(path)
    try:
        yield
    finally:
        path.unlink(missing_ok=True)
