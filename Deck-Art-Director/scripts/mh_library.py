"""Motion Hub reference browser. No login, uploads, project imports or execution of template code."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CACHE = (ROOT.parent.parent / "Cache/mh-cache" if (ROOT.parent / "portable.json").is_file()
         else ROOT / ".tmp/mh-cache")
TOKEN = r"[a-zA-Z0-9_][a-zA-Z0-9_-]{0,79}"
BASE = "https://motionharness.top/templates/t/"
LINK = re.compile(r"(?:https://(?:www\.)?motionharness\.top/templates/t/)?(" + TOKEN +
                  r")/?(?:\?version=(" + TOKEN + r"))?")
OFFLINE = "MotionHarness 暂时不可用，仍可使用本地参考或自由创作。"


def parse_link(value):
    m = LINK.fullmatch(value.strip()) if isinstance(value, str) else None
    if not m:
        raise ValueError("请填写 MotionHarness 模板 ID 或官方模板链接")
    return m.groups()


def normalize(value):
    key, version = parse_link(value)
    return BASE + key + ("?version=" + version if version else "")


def cli():
    binary = shutil.which("mh")
    if not binary:
        raise ValueError("找不到本机 mh CLI")
    entry = Path(binary).parent / "node_modules/@motionharness/cli/bin/mh"
    if entry.is_file():
        return ["node", str(entry)]
    if Path(binary).is_file() and Path(binary).suffix.lower() not in (".bat", ".cmd", ".ps1"):
        return [binary]
    raise ValueError("找不到本机 mh CLI")


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    try:
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def tags(values):
    return [x for x in values if isinstance(x, str) and re.fullmatch(TOKEN, x)]


def browse(query="", purpose="", styles="", sort="recommended", limit=8, refresh=False):
    """Only manual search sends the query. Automatic searches send controlled tags."""
    if sort not in ("recommended", "hot", "latest") or not 1 <= limit <= 32:
        raise ValueError("排序或数量无效")
    if len(query) > 80 or re.search(r"[\x00-\x1f]", query):
        raise ValueError("搜索词过长或包含控制字符")
    args = ["hub", "browse", "--limit", str(limit)]
    args.extend(["--recommended"] if sort == "recommended" else ["--sort", sort])
    for name, val in (("purpose", purpose), ("styles", styles), ("query", query.strip())):
        if val:
            if name != "query" and not re.fullmatch(TOKEN + (r"(?:," + TOKEN + ")?" if name == "styles" else ""), val):
                raise ValueError("模板筛选条件无效")
            args.append("--" + name + "=" + val)
    digest = hashlib.sha256(json.dumps(args).encode()).hexdigest()
    path = CACHE / "metadata" / (digest + ".json")
    cached = None
    try:
        cached = json.loads(path.read_text("utf8"))
        if not refresh and time.time() - path.stat().st_mtime < 600:
            return cached
    except (OSError, ValueError):
        pass
    try:
        p = subprocess.run([*cli(), *args], timeout=8, capture_output=True, check=True,
                           encoding="utf8", creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        data = json.loads(p.stdout)
        items = []
        for row in data["items"][:limit]:
            key, ver = row.get("id"), row.get("versionId")
            if len(tags([key, ver])) != 2:
                continue
            link = BASE + key + "?version=" + ver
            if normalize(row.get("fixedLink", link)) != link:
                continue
            items.append(dict(id=key, versionId=ver, fixedLink=link, title=str(row["title"])[:150],
                              summary=str(row.get("summary") or "")[:520], styles=tags(row.get("styles", [])),
                              purpose=str(row.get("purpose", ""))[:60], projectType=row.get("projectType"),
                              featured=bool(row.get("featured")), favoriteCount=row.get("favoriteCount", 0),
                              cover="/api/studio/mh-cover/" + ver if row.get("coverUrl") else "",
                              video="/api/studio/mh-video/" + ver if row.get("previewVideoUrl") else ""))
        result = dict(items=items, purposes=tags(data.get("purposes", [])), styles=tags(data.get("styles", [])))
        atomic(path, json.dumps(result, ensure_ascii=False).encode())
        return result
    except (OSError, ValueError, subprocess.SubprocessError, KeyError, AttributeError, TypeError):
        if cached:
            return dict(cached, warning="连接失败，正在使用上次的检索结果。")
        return dict(items=[], purposes=[], styles=[], warning=OFFLINE)


def cached_row(link):
    # A selected pick originated in browse(). Preserve its title and category without another query.
    for path in (CACHE / "metadata").glob("*.json"):
        try:
            for row in json.loads(path.read_text("utf8"))["items"]:
                if row["fixedLink"] == link:
                    return row
        except (ValueError, OSError, KeyError, TypeError):
            continue
    return None


def resolve(link):
    key, version = parse_link(link)
    if version:
        return normalize(link)
    for row in browse(sort="hot", limit=32)["items"]:
        if row["id"] == key:
            return row["fixedLink"]
    return BASE + key


class MediaRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        dest = urlsplit(newurl)
        if dest.scheme != "https" or dest.netloc not in ("assets.motionharness.top", "preview.motionharness.top"):
            raise ValueError("模板媒体重定向不可用")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def asset(version, video=False):
    """Only the Hub's two public preview endpoints are accepted. Never proxy a supplied URL."""
    if not re.fullmatch(TOKEN, version):
        raise ValueError("模板版本无效")
    suffix, folder, ext, cap = (("preview.mp4", "previews", ".mp4", 32) if video
                                else ("thumbnail", "covers", ".img", 5))
    path = CACHE / folder / ("v-" + version + ext)
    if path.is_file():
        return path
    url = "https://preview.motionharness.top/published/" + version + "/" + suffix
    with urllib.request.build_opener(MediaRedirect).open(url, timeout=8) as response:
        maximum = cap * 1024 * 1024
        data = response.read(maximum + 1)
    if not data or len(data) > maximum:
        raise ValueError("模板预览为空或超出大小限制")
    if video:
        if data[4:8] != b"ftyp":
            raise ValueError("预览视频格式不可用")
    else:
        from PIL import Image
        from io import BytesIO
        with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as im:
            if im.width * im.height > 18000000:
                raise ValueError("预览图过大")
            im.verify()
    atomic(path, data)
    return path


SCOPES = {"opening": "首页开场", "ending": "结尾谢幕", "chapters": "章节过渡", "content": "内容页"}
CUES = {"opening": "开场|片头|揭幕|标题|序幕", "ending": "收束|谢幕|结尾|片尾|定格|落版|收尾",
        "chapters": "章节|衔接|转场|过渡", "content": "讲解|展示|图表|流程"}


def workbench_refs(raw):
    """Keep project briefs local, including older scoped and fixed online choices."""
    if not isinstance(raw, dict):
        raise ValueError("动效参考选项无效")
    if raw.get("mode") == "free":
        return {"mode": "free"}
    if raw.get("mode") == "pick" and raw.get("local"):
        return {"mode": "pick", "local": raw["local"]}
    return {"mode": "auto"}


def options(raw, local_ids):
    if not isinstance(raw, dict):
        raise ValueError("动效参考选项无效")
    mode = raw.get("mode", "auto")
    if mode not in ("auto", "pick", "link", "free"):
        raise ValueError("未知的动效参考模式")
    links, local = raw.get("templates", []), raw.get("local", [])
    if not isinstance(local, list) or not isinstance(links, list) or len(links) + len(local) > 3:
        raise ValueError("每次最多选择三个参考")
    if any(not isinstance(v, str) or v not in local_ids for v in local):
        raise ValueError("本地动效参考不存在")
    if mode == "link" and (not links or local):
        raise ValueError("请填写模板链接")
    if mode == "pick" and not (links or local):
        raise ValueError("请先选择动态模板")
    manual = mode in ("pick", "link") and bool(links)
    if manual and raw.get("online", True) is not True:
        raise ValueError("MotionHarness 已关闭，请移除在线模板或开启扩展")
    online = manual or (mode == "auto" and raw.get("online") is True)
    scope = raw.get("scope", ["opening"]) if online else []
    if online and (not isinstance(scope, list) or not scope or
                   any(not isinstance(k, str) or k not in SCOPES for k in scope)):
        raise ValueError("请选择 MotionHarness 使用范围")
    if mode == "auto" and not (raw.get("useLocal", True) is True or online):
        raise ValueError("请至少保留一个参考来源，或选择自由创作")
    return dict(mode=mode, useLocal=mode == "auto" and raw.get("useLocal", True) is True,
                online=online, scope=[k for k in SCOPES if k in scope],
                templates=list(dict.fromkeys(normalize(v) for v in links)) if mode in ("pick", "link") else [],
                local=list(dict.fromkeys(local)) if mode == "pick" else [])


# Classify locally. The project name, text, images and notes never enter browse().
PURPOSE = {"data": "数据|增长|销量|统计|调研|趋势|图表", "report": "报告|汇报|总结|复盘",
           "product": "新品|产品|发布|图鉴|展品", "brand": "品牌|形象|宣传",
           "interface": "界面|软件|交互", "typography": "文字|排版|字体|标题",
           "animation": "动画|游戏|角色|动漫", "explainer": "科普|教程|流程|地图|原理",
           "art": "插画|画展|艺术|摄影", "packaging": "片头|转场|开场"}
LOOK = {"bright": "浅色|明亮|白底|极简", "dark": "暗色|黑底|暗黑|夜",
        "tech": "科技|数码|机械|工业|数智", "editorial": "杂志|编辑|报告|克制|极简",
        "illustrated": "插画|动漫|手绘", "oriental": "国风|东方|水墨", "retro": "复古|怀旧",
        "cinematic": "电影|镜头|强表现", "geometric": "几何|图形", "glow": "发光|霓虹"}


def auto_candidates(brief, purpose="", styles="", scope=()):
    text = " ".join(str(brief.get(k, ""))[:1500] for k in ("title", "notes", "text"))
    if scope and "content" not in scope:
        purpose = purpose or "packaging"
    purpose = purpose or next((k for k, pat in PURPOSE.items() if re.search(pat, text)), "")
    looks = styles.split(",") if styles else [k for k, pat in LOOK.items() if re.search(pat, text)][:2]
    if not looks and brief.get("intensity") == "cinematic":
        looks = ["cinematic"]
    found, warning = {}, ""
    for p, s, rank in dict.fromkeys([(purpose, ",".join(looks), "recommended"), (purpose, "", "recommended"),
                                     ("", ",".join(looks), "recommended"), ("", "", "hot")]):
        if rank == "recommended" and not p and not s and (purpose or looks):
            continue
        result = browse(purpose=p, styles=s, sort=rank)
        warning = result.get("warning", "")
        for item in result["items"]:
            found.setdefault(item["fixedLink"], item)
        if warning or len(found) >= 3:
            break
    keywords = set(re.findall(r"转场|地图|轮播|卡片|文字|流程|聚光灯|时间轴|标题|图表|数据|展示|品牌|套印|开场|描边|蒙太奇|百叶窗|产品", text))
    def score(row):
        cues = sum(bool(re.search(CUES[k], row["title"] + " " + row.get("summary", ""))) for k in scope)
        return (5 * cues + 4 * (row["purpose"] == purpose) + len(set(row["styles"]) & set(looks)) +
                3 * sum(word in row["title"] for word in keywords))
    return sorted(found.values(), key=score, reverse=True)[:3], warning


def prepare(out, brief, purpose="", styles=""):
    """Keep evidence next to plan.md, away from the published deck."""
    import yaml
    if __package__:
        from . import style_ref
    else:
        import style_ref
    local = {}
    for path in (ROOT / "motion-library").glob("*/style.yaml"):
        try:
            data = yaml.safe_load(path.read_text("utf8"))
            if data["id"] == path.parent.name and re.fullmatch("[a-z0-9-]+", path.parent.name):
                local[path.parent.name] = dict(id=path.parent.name, title=data["title"],
                                               tags=data.get("tags", []), directory=str(path.parent))
        except (KeyError, TypeError, OSError, yaml.YAMLError):
            continue
    raw = brief.get("motion_refs", {})
    choice = options(workbench_refs(raw) if brief.get("id") else raw, local)
    rows, warning = [], ""
    if choice["online"] and choice["mode"] == "auto":
        rows, warning = auto_candidates(brief, purpose, styles, choice["scope"])
    if choice["templates"]:
        for value in choice["templates"]:
            link = resolve(value)
            rows.append(cached_row(link) or dict(fixedLink=link, title=parse_link(link)[0]))
    if choice["useLocal"]:
        text = " ".join(str(brief.get(k, "")) for k in ("title", "notes", "text"))
        chosen = sorted(local, key=lambda k: -sum(tag in text for tag in local[k]["tags"]))[:3]
    else:
        chosen = choice["local"]
    selected = [local[key] for key in chosen]
    # Prepare only the leading online candidates. The author decides which to use after looking.
    links = [r["fixedLink"] for r in rows[:2 if choice["mode"] == "auto" else 3]]
    evidence = dict(mode=choice["mode"], online=choice["online"], scope=choice["scope"],
                    local=selected, candidates=rows, sampled=[], warning=warning)
    if out.exists() and any(out.iterdir()):
        raise ValueError("请指定空的参考输出目录")
    out.mkdir(parents=True, exist_ok=True)
    if links:
        args = argparse.Namespace(out=out, inputs=["motion=mh:" + v for v in links], count=5,
                                  duration=None, start=0, times=None, mh_scope=choice["scope"])
        result = style_ref.collect(args)
        evidence["sampled"] = [v["link"] for v in result["references"]]
        if result["errors"]:
            evidence["warning"] = "部分在线模板未取得实帧，请查看 manifest.json 并使用其余参考或原创。"
    thumbs = []
    for i, row in enumerate(rows, 1):
        _, version = parse_link(row["fixedLink"])
        if version:
            try:
                thumbs.append((asset(version), f"MH {i}"))
            except (OSError, ValueError):
                pass
    if thumbs:
        style_ref.compact_sheet([("Cover", thumbs)], out / "covers.png")
    atomic(out / "selection.json", json.dumps(evidence, ensure_ascii=False, indent=2).encode())
    return evidence


def main():
    parser = argparse.ArgumentParser(description="MotionHarness 模板检索与分镜参考")
    subs = parser.add_subparsers(dest="cmd", required=True)
    search = subs.add_parser("browse")
    search.add_argument("--query", default="")
    search.add_argument("--limit", type=int, default=8)
    search.add_argument("--sort", choices=["recommended", "hot", "latest"], default="recommended")
    search.add_argument("--refresh", action="store_true")
    prep = subs.add_parser("prepare")
    prep.add_argument("--out", type=Path, required=True)
    prep.add_argument("--brief", type=Path)
    prep.add_argument("--template", action="append", default=[])
    prep.add_argument("--local", action="append", default=[])
    source = prep.add_mutually_exclusive_group()
    source.add_argument("--online", action="store_true", help="本次启用 MotionHarness 自动匹配")
    source.add_argument("--no-online", action="store_true")
    prep.add_argument("--scope", help="在线参考使用位置，用逗号分隔 " + ", ".join(SCOPES))
    prep.add_argument("--no-local", action="store_true")
    for p in (search, prep):
        p.add_argument("--purpose", default="")
        p.add_argument("--styles", default="")
    args = parser.parse_args()
    if args.cmd == "browse":
        result = browse(args.query, args.purpose, args.styles, args.sort, args.limit, args.refresh)
    else:
        brief = json.loads(args.brief.read_text("utf-8-sig")) if args.brief else {}
        if args.brief:
            if args.online or args.template or args.scope:
                parser.error("项目 brief 只用于本地匹配。请单独在动效图集学习在线模板。")
            brief["motion_refs"] = workbench_refs(brief.get("motion_refs", {}))
        if args.local or args.template:
            brief["motion_refs"] = dict(mode="pick", local=args.local, templates=args.template)
        refs = brief.setdefault("motion_refs", {})
        if args.online or args.template:
            refs["online"] = True
            refs["scope"] = refs.get("scope") or ["opening"]
        if args.no_online:
            if refs.get("templates"):
                parser.error("--no-online 与指定在线模板冲突")
            refs.update(online=False, scope=[])
        if args.scope is not None:
            if not (refs.get("online") is True or refs.get("templates")):
                parser.error("--scope 需要 --online 或指定在线模板")
            refs["scope"] = [k.strip() for k in args.scope.split(",")]
        if args.no_local:
            if refs.get("local"):
                parser.error("--no-local 与指定本地模板冲突")
            refs["useLocal"] = False
        result = prepare(args.out, brief, args.purpose, args.styles)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
