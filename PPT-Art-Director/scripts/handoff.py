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


def _registration(host, home):
    """Inspect the two entry points and binding, never execute the installed plugins."""
    from scripts import install_skill

    if host == "codex":
        ppt = install_skill.default_codex_dest(home)
        deck = ppt.parent / "deck-art-director"
        src = studio.DECK
        spec = studio.ROOT / "editions/codex/SKILL.md"
    else:
        plugins = install_skill.default_antigravity_dest(home).parent
        ppt = plugins / "ppt-art-director/skills/ppt-art-director"
        deck = plugins / "deck-art-director/skills/deck-art-director"
        src = studio.DECK / "editions/antigravity"
        spec = studio.ROOT / "editions/antigravity/skills/ppt-art-director/SKILL.md"

    status = dict(registration="unverified", pptSkill=None, deckSkill=None, binding=None)
    try:
        status["pptSkill"] = (ppt / "SKILL.md").is_file()
        status["deckSkill"] = (deck / "SKILL.md").is_file()
        config = ppt / "workbench.json"
        if not config.is_file():
            status["registration"] = "partial" if status["pptSkill"] or status["deckSkill"] else "missing"
            return status
        meta = json.loads(config.read_text("utf-8-sig"))
        if not isinstance(meta, dict) or not isinstance(meta.get("root"), str):
            return status
        bound = Path(meta["root"])
        if not bound.is_absolute() or "\x00" in meta["root"]:
            return status
        # The binding is display data. Do not follow it to inspect unrelated installations.
        status["binding"] = str(bound)
        if not (status["pptSkill"] and status["deckSkill"]):
            return dict(status, registration="partial")
        if bound != studio.ROOT:
            return dict(status, registration="mismatch")
        if meta.get("edition") != host or meta.get("version") != VERSION:
            return dict(status, registration="modified")
        source = (src / "skills/deck-art-director/SKILL.md").read_bytes()
        expected = source.replace(b"{{SUITE_ROOT}}", str(studio.DECK.parent).encode())
        if (ppt / "SKILL.md").read_bytes() != spec.read_bytes() or (deck / "SKILL.md").read_bytes() != expected:
            return dict(status, registration="modified")
        for name in ("pad_cli.py", "workbench_client.py", "handoff_cli.py"):
            installed = ppt / "scripts" / name
            if not installed.is_file() or installed.read_bytes() != (studio.ROOT / "skills/ppt-art-director/scripts" / name).read_bytes():
                return dict(status, registration="modified")
        if host == "antigravity" and (home / ".gemini/config/skills/deck-art-director").exists():
            return dict(status, registration="legacy")
        return dict(status, registration="matched")
    except (OSError, ValueError, TypeError):
        return status


def capabilities(home=None):
    found = tasks.codex_available()
    hosts = {}
    for host in tasks.HOSTS:
        info = (_registration(host, home or Path.home()) if host in ("codex", "antigravity")
                else dict(pptSkill=None, deckSkill=None, binding=None, registration="unknown"))
        hosts[host] = dict(copy=True, claim=True, dispatch=host == "codex" and found,
                           cliFound=found if host == "codex" else None, **info,
                           modelReady=None, vision=None, imageGeneration=None)
    cli = studio.ROOT / "skills/ppt-art-director/scripts/pad_cli.py"
    return dict(operations=list(OPERATIONS), hosts=hosts, leaseSeconds=tasks.LEASE_SECONDS,
                cli=str(cli), workspace=str(studio.storage().parent), codeRoot=str(studio.ROOT),
                version=VERSION, automaticRetry=False)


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


def _execute(data, request, server):
    op = data.get("op")
    if op not in OPERATIONS:
        raise Problem("UNKNOWN_OPERATION", "未知操作，请查询 capabilities")
    if op == "capabilities":
        result = capabilities(getattr(server, "registration_home", None))
        if runtime := getattr(server, "portable_status", None):
            result["portable"] = runtime
        return result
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


def handle(data, *, server=None):
    request = data.get("operationId") if isinstance(data, dict) else None
    envelope = dict(protocol=PROTOCOL, operationId=None, ok=False)
    try:
        if not isinstance(request, str) or not re.fullmatch("[A-Za-z0-9_-]{1,80}", request):
            raise ValueError("需要有效的操作编号")
        envelope["operationId"] = request
        if type(data.get("protocol")) is not int or data["protocol"] != PROTOCOL:
            raise Problem("PROTOCOL_MISMATCH", "请更新工作台和宿主插件，当前支持协议 1")
        if "workspaceInstance" in data:
            expected = getattr(server, "instance_id", None)
            if not expected or data["workspaceInstance"] != expected:
                raise Problem("WORKSPACE_CHANGED", "工作台已重启或切换，请在原工作区重试。")
        return dict(envelope, ok=True, result=_execute(data, request, server))
    except Problem as exc:
        error = exc.error
    except edits.Conflict as exc:
        error = dict(code="REVISION_CONFLICT", message=str(exc))
    except (KeyError, ValueError) as exc:
        error = dict(code="INVALID_REQUEST", message=str(exc)[:500])
    except (OSError, subprocess.TimeoutExpired):
        error = dict(code="WORKSPACE_ERROR", message="请检查任务文件、权限及可用空间，保留副本后重试")
    return dict(envelope, error=error)
