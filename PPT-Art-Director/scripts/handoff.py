"""Protocol v1 for local UI and installed host CLIs. No vendor API or login."""
import hashlib
import json
from pathlib import Path
import re
import subprocess

import art_studio as studio
from scripts import agent_tasks as tasks, deck_edits as edits
from scripts.agent_tasks import Problem
from version import HANDOFF_PROTOCOL as PROTOCOL, VERSION

OPERATIONS = ("capabilities", "project.open", "project.create", "task.create", "task.status", "task.claim",
              "task.submit", "task.cancel", "task.dispatch", "review.check", "review.accept")


def _registration(host):
    """Read the relevant local registration only. Never load executable plugin code."""
    home = Path.home()
    if host == "codex":
        root = home / ".codex/skills"
        ppt, deck = root / "ppt-art-director", root / "deck-art-director"
        src = studio.DECK
    else:
        root = home / ".gemini/config/plugins"
        ppt = root / "ppt-art-director/skills/ppt-art-director"
        deck = root / "deck-art-director/skills/deck-art-director"
        src = studio.DECK / "editions/antigravity"
    installed = (deck / "SKILL.md").is_file()
    bound = (ppt / "workbench.json").is_file()
    if not installed or not bound:
        return installed, "partial" if installed or bound else "missing"
    try:
        meta = json.loads((ppt / "workbench.json").read_text("utf8"))
        if (not isinstance(meta, dict) or meta.get("edition") != host
                or Path(meta["root"]).resolve() != studio.ROOT or meta.get("version") != VERSION):
            return installed, "mismatch"
        source = (src / "skills/deck-art-director/SKILL.md").read_bytes()
        expected = source.replace(b"{{SUITE_ROOT}}", str(studio.DECK.parent).encode())
        if (deck / "SKILL.md").read_bytes() != expected:
            return installed, "modified"
        for name in ("pad_cli.py", "workbench_client.py", "handoff_cli.py"):
            if (ppt / "scripts" / name).read_bytes() != (studio.ROOT / "skills/ppt-art-director/scripts" / name).read_bytes():
                return installed, "modified"
        if host == "antigravity" and (home / ".gemini/config/skills/deck-art-director").exists():
            return installed, "legacy"
        return installed, "matched"
    except (OSError, ValueError, KeyError, TypeError):
        return installed, "unverified"


def capabilities():
    found = tasks.codex_available()
    hosts = {}
    for host in tasks.HOSTS:
        installed, registration = _registration(host) if host in ("codex", "antigravity") else (None, "unknown")
        hosts[host] = dict(copy=True, claim=True, dispatch=host == "codex" and found,
                           cliFound=found if host == "codex" else None, deckSkill=installed,
                           registration=registration, modelReady=None, vision=None, imageGeneration=None)
    cli = studio.ROOT / "skills/ppt-art-director/scripts/pad_cli.py"
    return dict(operations=list(OPERATIONS), hosts=hosts, leaseSeconds=tasks.LEASE_SECONDS,
                cli=str(cli), automaticRetry=False)


def _create(data, request):
    # Creation by an Agent is limited to local text intake. No background model call.
    params = {k: data[k] for k in ("title", "text", "method", "pages") if k in data}
    params.setdefault("method", "quick")
    if (params["method"] not in ("quick", "chat") or type(params.get("pages", 8)) is not int
            or any(not isinstance(params.get(k, ""), str) for k in ("text", "title"))):
        raise ValueError("仅支持本机快速排版或当前聊天，请核对标题、正文和页数")
    params["output_format"] = "html"
    fingerprint = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
    key = "w-" + hashlib.sha256(("create:" + request).encode()).hexdigest()[:16]
    with studio.GATE:
        folder = studio.storage() / key
        if folder.exists():
            edits._plain(folder)
            edits._plain(folder / "record.json")
            rec = studio.load(folder / "record.json")
            if rec.get("creation") != fingerprint:
                raise Problem("REQUEST_MISMATCH", "相同创建请求已用于其他内容")
            return dict(id=key, output_format=rec["output_format"])
        return studio.create(params, creation=(key, fingerprint))


def _open(folder):
    with edits.lock(folder):
        data = studio.record_for_browser(folder)
        if data["output_format"] == "html" and data["status"] == "ready":
            current = edits.current(folder)
            data.update(current)
            if data.get("edit_task"):
                data["edit_task"] = tasks.describe(folder, edits._record(folder)["edit_task"], current)
        return data


def _execute(data, request):
    op = data.get("op")
    if op not in OPERATIONS:
        raise Problem("UNKNOWN_OPERATION", "未知操作，请查询 capabilities")
    if op == "capabilities":
        return capabilities()
    if op == "project.create":
        return _create(data, request)
    folder = studio.job(data.get("project"))
    if op == "project.open":
        return _open(folder)
    base = data.get("base")
    if op == "task.create":
        scope = data.get("scope")
        if not isinstance(scope, str):
            raise ValueError("请填写本次修改范围")
        return tasks.create(folder, base, scope, request)
    key = data.get("task")
    edits.task_path(folder, key)  # Validate before using any identifier.
    if op == "task.status":
        return tasks.status(folder, key, brief=data.get("brief") is True)
    if op == "task.claim":
        return tasks.claim(folder, key, base, data.get("host"), request, data.get("secret"))
    if op == "task.submit":
        return tasks.submit(folder, key, base, request, data.get("secret"), data.get("summary", ""))
    if data.get("confirm") is not True:
        raise Problem("CONFIRM_REQUIRED", "此操作需要创作者明确确认")
    if op == "task.cancel":
        return tasks.cancel(folder, key)
    if op == "task.dispatch":
        if data.get("host") != "codex":
            raise Problem("HOST_UNAVAILABLE", "该宿主请使用复制说明或主动领取")
        return tasks.dispatch(folder, key, base, request)
    digest = data.get("candidate")
    if not isinstance(digest, str) or not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("需要明确的候选编号")
    action = tasks.check if op == "review.check" else tasks.accept
    return action(folder, key, digest)


def handle(data):
    request = data.get("operationId") if isinstance(data, dict) else None
    envelope = dict(protocol=PROTOCOL, operationId=None, ok=False)
    try:
        if not isinstance(request, str) or not re.fullmatch("[A-Za-z0-9_-]{1,80}", request):
            raise ValueError("需要有效的操作编号")
        envelope["operationId"] = request
        if type(data.get("protocol")) is not int or data["protocol"] != PROTOCOL:
            raise Problem("PROTOCOL_MISMATCH", "请更新工作台和宿主插件，当前支持协议 1")
        return dict(envelope, ok=True, result=_execute(data, request))
    except Problem as exc:
        error = exc.error
    except edits.Conflict as exc:
        error = dict(code="REVISION_CONFLICT", message=str(exc))
    except (KeyError, ValueError) as exc:
        error = dict(code="INVALID_REQUEST", message=str(exc)[:500])
    except (OSError, subprocess.TimeoutExpired):
        error = dict(code="WORKSPACE_ERROR", message="请检查任务文件、权限及可用空间，保留副本后重试")
    return dict(envelope, error=error)
