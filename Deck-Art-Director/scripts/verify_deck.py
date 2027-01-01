"""调用无头 Edge 验收脚本并拼出接触表（contact-sheet.png）"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw
from style_ref import compact_sheet, row_for

ROOT = Path(__file__).resolve().parents[1]
VERIFY_MJS = ROOT / "scripts" / "verify_deck.mjs"


def build_contact_sheet(verify_dir: Path, report: dict) -> Path | None:
    slides = report.get("slides") or []
    if not slides:
        return None
    cols = min(3, len(slides))
    rows = math.ceil(len(slides) / cols)
    thumb_w, thumb_h = 640, 360
    pad, head_h = 20, 34
    sheet_w = pad + cols * (thumb_w + pad)
    sheet_h = pad + rows * (thumb_h + head_h + pad)

    canvas = Image.new("RGB", (sheet_w, sheet_h), (18, 20, 24))
    draw = ImageDraw.Draw(canvas)

    for idx, s in enumerate(slides):
        shot_path = verify_dir / s["screenshot"]
        if not shot_path.is_file():
            continue
        r = idx // cols
        c = idx % cols
        x = pad + c * (thumb_w + pad)
        y = pad + r * (thumb_h + head_h + pad)

        issues = (
            len(s.get("brokenImages") or [])
            + len(s.get("overflowText") or [])
            + len(s.get("outOfBounds") or [])
        )
        badge_color = (46, 170, 96) if issues == 0 else (217, 65, 54)
        status_txt = "OK" if issues == 0 else f"ISSUES:{issues}"

        draw.rectangle([x, y, x + thumb_w, y + head_h], fill=(28, 31, 38))
        draw.rectangle([x, y, x + 8, y + head_h], fill=badge_color)
        draw.text(
            (x + 16, y + 9),
            f"P{s['index']:02d}  steps:{s.get('stepCount', 0)}  [{status_txt}]",
            fill=(235, 235, 240),
        )

        with Image.open(shot_path) as im:
            resized = im.convert("RGB").resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
            canvas.paste(resized, (x, y + head_h))
        draw.rectangle([x, y, x + thumb_w, y + head_h + thumb_h], outline=(60, 66, 78), width=1)

    out_path = verify_dir / "contact-sheet.png"
    canvas.save(out_path, optimize=True)
    return out_path


def sample_pair(raw):
    try:
        page, target = map(int, raw.split(":"))
        if page > 0 and target >= 0:
            return page, target
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("请输入 页:段 或 起页:止页，如 1:0 或 1:2")


def matches_sample(scope, sample, count):
    """Unscoped references (user files and legacy manifests) keep their original coverage."""
    if scope is None:
        return True
    if sample["kind"] == "transition":
        return "chapters" in scope
    page = sample["page"]
    return ((page == 1 and "opening" in scope) or (page == count and "ending" in scope)
            or (1 < page < count and "content" in scope))


def render_samples(folder, report, manifest):
    sources = []
    if manifest:
        data = json.loads(manifest.read_text(encoding="utf-8-sig"))
        if data.get("format") != "dad.reference/1":
            raise ValueError("需要 style_ref.py 的 manifest.json")
        report["motionReferences"] = []
        for i, src in enumerate(data["references"], 1):
            for frame in src["frames"]:
                if not (manifest.parent / frame["file"]).resolve().is_relative_to(manifest.parent.resolve()):
                    raise ValueError("参考帧须位于参考目录内")
            label = f"R{i} {src['role']}"
            if src.get("kind") == "mh":
                label += " / MH " + str(src.get("template") or "")[:12]
            report["motionReferences"].append({
                "label": label, "clock": src.get("clock"), "link": src.get("link"),
                "frameCount": len(src["frames"]),
            })
            sources.append((label, row_for(src, manifest.parent), src.get("scope")))
    for sample in report["samples"]:
        if sample["kind"] == "transition":
            label = f"T{sample['from']}-{sample['to']} {sample['mode']}"
        else:
            label = f"P{sample['page']} S{sample['step']}"
        if sample.get("rewind"):
            with Image.open(folder / sample["compare"]) as a, Image.open(folder / sample["rewind"]) as b:
                diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
                sample["repeatablePixels"] = diff.getbbox() is None
                if not sample["repeatablePixels"]:
                    report["ok"] = False
                    diff.save(folder / (label.replace(" ", "-") + "-diff.png"))
        if sample["kind"] == "segment":
            sample["changedPixels"] = peak_pixels(folder, sample["frames"])
        rows = [(name, frames) for name, frames, scope in sources
                if matches_sample(scope, sample, report.get("slideCount", len(report.get("slides", []))))]
        if manifest:
            sample["referenceLabels"] = [name for name, _ in rows]
        rows.append((label, row_for(sample, folder)))
        filename = label.replace(" ", "-") + ".png"
        compact_sheet(rows, folder / filename)
        sample["sheet"] = filename


def peak_pixels(folder, frames):
    """Compare the opening with every sampled pose, including the middle of a loop."""
    if len(frames) < 2:
        return 0
    with Image.open(folder / frames[0]["file"]) as source:
        start = source.convert("RGB")
    most = 0
    for frame in frames[1:]:
        with Image.open(folder / frame["file"]) as img:
            bands = ImageChops.difference(start, img.convert("RGB")).split()
            diff = ImageChops.lighter(ImageChops.lighter(*bands[:2]), bands[2])
            most = max(most, sum(diff.histogram()[5:]))
    return most


def assess_motion(report, policy, required_canvas=()):
    motion = report.get("motion") or {}
    checks = {(c["page"], c["step"]): c for c in motion.get("checks", [])}
    issues = list(motion.get("declarationIssues", []))
    if report.get("playback") and not report["playback"]["ok"]:
        issues.append("播放方式不符或未按顺序自动播放到末页")
    segments = [s for s in report["samples"] if s["kind"] == "segment"]
    if policy == "dynamic" and not segments:
        issues.append("动态稿缺少关键段实帧")
    if policy == "static" and any(t != "none" for t in report.get("transitions", [])):
        issues.append("静态稿仍有切页转场，请将转场设为 none")
    if policy == "static" and any(c["changed"] for c in checks.values()):
        issues.append("静态稿仍有页内动效，请核对生成选项")
    for sample in report["samples"]:
        if sample.get("repeatablePixels") is False:
            issues.append(f"{sample['sheet']} 回拖后画面不一致")
    for sample in segments:
        key = sample["page"], sample["step"]
        label = f"第 {key[0]} 页第 {key[1]} 段"
        # Ignore a single flickering pixel. A visual review still judges the effect.
        visible = sample["changedPixels"] >= 16
        if key in checks:
            checks[key]["visibleChange"] = visible
            checks[key]["changed"] = visible
        if policy == "dynamic" and not visible:
            issues.append(label + "抽帧无有效画面变化，请检查动效、时间轴和采样段")
        if key in required_canvas and not checks.get(key, {}).get("canvasChanged"):
            issues.append(label + "的 Canvas 未随时间变化，检查 dad:frame")
    motion["issues"] = issues
    motion["transportOk"] = bool(motion.get("ok"))
    motion["ok"] = motion["transportOk"] and not issues
    report["motion"] = motion
    report["ok"] = bool(report["ok"] and not issues and (motion["ok"] or policy != "dynamic"))


def main() -> int:
    parser = argparse.ArgumentParser(description="使用本机无头 Edge 逐页验收 HTML 演示并生成接触表")
    parser.add_argument("deck_dir", help="演示工程目录（包含 index.html）")
    parser.add_argument("--out", default="", help="输出验收目录（默认 <deck_dir>/verify）")
    parser.add_argument("--motion-policy", choices=("dynamic", "layout", "static"), default="dynamic",
                        help="默认验收动态成品。layout 仅看构图，static 用于明确指定的静态稿")
    parser.add_argument("--playback", choices=("manual", "auto"), help="同时核验实际播放方式")
    parser.add_argument("--canvas", action="append", type=sample_pair, default=[], help="要求 Canvas 发生变化的页:段")
    parser.add_argument("--cue", help="用动效面板导出的 motion-notes.json 还原一帧")
    parser.add_argument("--note-id", help="按 ID 选择批注，默认最后一条")
    parser.add_argument(
        "--segment", action="append", type=sample_pair, default=[], help="页:段，开场为 0，可重复"
    )
    parser.add_argument(
        "--transition", action="append", type=sample_pair, default=[], help="起页:止页，可重复"
    )
    parser.add_argument("--frames", type=int, choices=(5, 12), default=5)
    parser.add_argument("--reference", type=Path, help="style_ref.py 生成的 manifest.json")
    args = parser.parse_args()
    if any(not b or a == b for a, b in args.transition):
        parser.error("转场需要两个不同的页，页码从 1 开始")
    args.segment.extend(args.canvas)
    samples = [
        {"kind": kind, "pair": pair, "count": args.frames}
        for kind, pairs in (("segment", args.segment), ("transition", args.transition))
        for pair in dict.fromkeys(pairs)
    ]
    if args.reference and not samples:
        parser.error("--reference 需同时指定 --segment 或 --transition")

    if args.note_id and not args.cue:
        parser.error("--note-id 需要同时提供 --cue")

    deck_dir = Path(args.deck_dir).resolve()
    verify_dir = Path(args.out).resolve() if args.out else (deck_dir / "verify")
    node = ROOT.parent.parent / "Runtime/Node/node.exe" if (ROOT.parent / "portable.json").is_file() else "node"
    cmd = [str(node), str(VERIFY_MJS), str(deck_dir), "--out", str(verify_dir)]
    cmd.extend(["--motion-policy", args.motion_policy, "--frames", str(args.frames)])
    if args.playback:
        cmd.extend(["--playback", args.playback])
    if samples:
        cmd.extend(["--samples", json.dumps(samples)])
    if args.cue:
        cmd.extend(["--cue", str(Path(args.cue).resolve())])
    if args.note_id:
        cmd.extend(["--note-id", args.note_id])
    proc = subprocess.run(
        cmd, check=False, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    if proc.returncode != 0:
        print(proc.stderr or proc.stdout, file=sys.stderr)
        return proc.returncode

    report_path = verify_dir / "verify-report.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    render_samples(verify_dir, report, args.reference)
    assess_motion(report, args.motion_policy, set(args.canvas))
    sheet = build_contact_sheet(verify_dir, report)
    if sheet:
        report["contact_sheet"] = str(sheet)
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                "ok": report["ok"],
                "slides": report["slideCount"],
                "hasEditor": report["hasEditor"],
                "hasClickPresenter": report["hasClickPresenter"],
                "interaction": report["interaction"],
                "motion_ok": (report.get("motion") or {}).get("ok"),
                "motion_policy": args.motion_policy,
                "motion_issues": report["motion"]["issues"],
                "playback": report.get("playback"),
                "segments": len((report.get("motion") or {}).get("checks", [])),
                "cue": report.get("cue"),
                "samples": [
                    {k: s.get(k) for k in ("sheet", "changedPixels", "repeatablePixels", "reason") if k in s}
                    for s in report["samples"]
                ],
                "loadedFonts": report["loadedFonts"],
                "consoleErrors": report["consoleErrors"],
                "contact_sheet": report.get("contact_sheet"),
                "report": str(report_path),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
