"""Local protocol client shared by installed Skills. Never print or pass the grant on argv."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import uuid

COMMANDS = {
    "capabilities": "查看宿主注册、派发与领取能力",
    "project-open": "查询工作台工程和当前基线",
    "project-create": "从正文创建本地 HTML，或准备当前聊天的提案任务",
    "task-create": "从指定版本建立 HTML 修改任务",
    "task-status": "查看任务状态和候选编号",
    "task-claim": "在本机领取修改任务，获得独立工作副本",
    "task-submit": "交回候选稿，等待创作者核对",
    "task-cancel": "结束任务并撤销交回权限，保留文件",
    "task-dispatch": "明确授权后启动独立 Codex 任务，可能消耗额度",
    "review-check": "在本机运行可信候选的播放与编辑检查",
    "review-accept": "创作者确认后将已检查候选接收为新版本",
}


def register(sub):
    for name, help_text in COMMANDS.items():
        p = sub.add_parser(name, help=help_text, description=help_text)
        p.add_argument("--workspace", help="只连接这个已打开的工作区，使用绝对路径，不自动启动其他工作台")
        p.add_argument("--request-id", help="同一操作重试时沿用原编号，默认自动生成")
        if name == "project-create":
            p.add_argument("--title", required=True)
            p.add_argument("--method", default="quick", choices=("quick", "chat"))
            p.add_argument("--pages", type=int, default=8)
            body = p.add_mutually_exclusive_group()
            body.add_argument("--text", default="")
            body.add_argument("--text-file", help="本机 UTF-8 正文")
        elif name != "capabilities":
            p.add_argument("project", help="工作台工程编号")
        if name.startswith(("task-", "review-")) and name != "task-create":
            p.add_argument("task", help="修改任务编号")
        if name in ("task-create", "task-claim", "task-dispatch"):
            p.add_argument("--base", required=True, help="project-open 或任务返回的完整 base")
        if name == "task-create":
            p.add_argument("--scope", required=True, help="用户指定的修改范围")
        if name == "task-claim":
            p.add_argument("--host", choices=("codex", "antigravity", "workbuddy", "dsh", "other"),
                           required=True, help="本次实际使用的宿主")
        if name == "task-submit":
            p.add_argument("--claim", required=True, help="task-claim 返回的 operationId")
            p.add_argument("--summary", default="", help="修改说明和待核实项")
        if name.startswith("review-"):
            p.add_argument("--candidate", required=True, help="交回后 task-status 返回的候选编号")
        if name in ("task-cancel", "task-dispatch", "review-check", "review-accept"):
            p.add_argument("--confirm", action="store_true", help="已取得创作者对本次操作的明确确认")


def _receipt(server, fields, request):
    """Keep a private receipt outside projects to survive CLI and service restarts."""
    if not re.fullmatch("[a-zA-Z0-9_-]{1,80}", request):
        raise ValueError("领取请求编号无效")
    binding = [str(Path(server["root"]).resolve()), fields["project"], fields["task"], request]
    name = hashlib.sha256(json.dumps(binding).encode()).hexdigest()
    directory = Path.home() / ".art-director" / "claims"
    path = directory / (name + ".json")
    if fields["op"] == "task.claim":
        directory.mkdir(mode=0o700, exist_ok=True, parents=True)
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w", encoding="utf8") as stream:
                json.dump(dict(secret=secrets.token_hex(32), base=fields["base"], host=fields["host"]), stream)
    if not path.is_file() or path.is_symlink():
        raise ValueError("当前用户没有对应的领取记录，请在原领取环境交回")
    saved = json.loads(path.read_text("utf8"))
    if fields["op"] == "task.claim" and (saved["base"] != fields["base"] or saved["host"] != fields["host"]):
        raise ValueError("领取请求编号已用于其他基线或宿主")
    fields.update(secret=saved["secret"], base=saved["base"])


def _run(args, request, connect, http):
    op = args.cmd.replace("-", ".")
    fields = dict(protocol=1, operationId=request, op=op)
    for name in ("project", "task", "base", "host", "candidate", "scope", "summary", "confirm",
                 "title", "method", "pages", "text"):
        if hasattr(args, name):
            fields[name] = getattr(args, name)
    if not re.fullmatch("[a-zA-Z0-9_-]{1,80}", request):
        raise ValueError("操作编号无效")
    if op == "project.create" and args.text_file:
        fields["text"] = Path(args.text_file).read_text("utf-8-sig")
    if op == "task.dispatch":
        fields["host"] = "codex"
    server = connect()
    if type(server.get("handoff_protocol")) is not int or server["handoff_protocol"] != 1:
        return dict(protocol=1, operationId=request, ok=False, error=dict(
            code="PROTOCOL_MISMATCH", message="工作台不支持接力协议 1，请先更新工作台、重新登记插件并重启服务"))
    if server.get("instance"):
        fields["workspaceInstance"] = server["instance"]
    if op in ("task.claim", "task.submit"):
        _receipt(server, fields, request if op == "task.claim" else args.claim)
    reply = http(server["url"], "/api/studio/handoff", fields, timeout=480 if op == "review.check" else 120)
    if (not isinstance(reply, dict) or reply.get("protocol") != 1 or reply.get("operationId") != request
            or not isinstance(reply.get("ok"), bool)):
        raise RuntimeError("工作台协议不匹配，请更新底座并重新登记插件")
    if reply["ok"] and op == "task.claim":
        submit = ["task-submit", args.project, args.task, "--claim", request]
        if server.get("instance"):
            submit.extend(["--workspace", server["root"]])
        reply["result"]["submitArgs"] = submit
    return reply


def run(args, connect, http):
    request = args.request_id or uuid.uuid4().hex
    if args.cmd == "task-submit" and not args.request_id:
        request = hashlib.sha256(("submit:" + args.claim).encode()).hexdigest()
    try:
        reply = _run(args, request, connect, http)
    except (ValueError, KeyError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
        code = "INVALID_REQUEST" if isinstance(exc, (ValueError, KeyError)) else "WORKBENCH_UNAVAILABLE"
        reply = dict(protocol=1, operationId=request, ok=False, error=dict(code=code, message=str(exc)[:500]))
    print(json.dumps(reply, ensure_ascii=False))
    if not reply["ok"]:
        raise SystemExit(2)
