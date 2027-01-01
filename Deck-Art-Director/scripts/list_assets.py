"""只读查询共享美术资产：
1. 隔壁 PPT-Art-Director 的深度风格库（styles/ 与 library/style-packs/）与真实字体库（library/fonts/）
2. 上游 frontend-slides 的 34 套精选 Bold 视觉模板索引
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROGRAM = ROOT.parent / "PPT-Art-Director"
sys.path.insert(0, str(PROGRAM))
import asset_catalog
from scripts import assets

PPT_ART_DIRECTOR = asset_catalog.paths.data_root()
BOLD_INDEX_PATH = ROOT / "upstream" / "frontend-slides-main" / "bold-template-pack" / "selection-index.json"


def list_styles() -> dict:
    art_styles = []
    for style_dir, data, curated, rows in asset_catalog.style_records(PPT_ART_DIRECTOR):
        manifest = style_dir / "references.json"
        refs_dir = style_dir / "references"
        valid = [str(p.resolve()) for r,p in rows if p and r.get("kind") == "references"
                 and r.get("status") != "invalid"]
        art_styles.append(dict(id=data.get("id",style_dir.name), name=data.get("name",style_dir.name),
                               description=data.get("description",""), references_count=len(valid),
                               style_yaml=str(style_dir/"style.yaml"),
                               references_dir=str(refs_dir) if refs_dir.is_dir() else None,
                               references_manifest=str(manifest) if manifest.is_file() else None,
                               example_paths=valid[:3]))

    bold_templates = []
    if BOLD_INDEX_PATH.is_file():
        raw = json.loads(BOLD_INDEX_PATH.read_text(encoding="utf-8"))
        items = raw.get("templates", raw) if isinstance(raw, dict) else raw
        for item in items:
            if isinstance(item, dict):
                bold_templates.append(
                    {
                        "slug": item.get("slug") or item.get("id") or item.get("name"),
                        "name": item.get("name"),
                        "mood": item.get("mood"),
                        "scheme": item.get("scheme"),
                        "best_for": item.get("best_for"),
                        "preview_md": item.get("preview_md"),
                        "design_md": item.get("design_md"),
                    }
                )
    return {"art_director_styles": art_styles, "frontend_slides_bold_templates": bold_templates}


def search_fonts(query: str = "", cjk_only: bool = False, limit: int = 30) -> list[dict]:
    results = []
    q = query.strip().casefold()
    for f, path in asset_catalog.font_records(PPT_ART_DIRECTOR):
        if not f.get("render_ok", True) or (cjk_only and int(f.get("cjk_glyphs") or 0) < 500):
            continue
        hay = " ".join(str(x) for x in [f.get("family"), f.get("full_name"), *f.get("sources", []),
                                        *f.get("roles", []), *f.get("traits", [])])
        if q and q not in hay.casefold():
            continue
        item = asset_catalog.public(asset_catalog.font_item("fonts", f["file"], path, f))
        item.update(path=str(path), source=(f.get("sources") or [""])[0],
                    rights_status=f.get("rights_status","unverified"))
        results.append(item)
        if len(results) >= limit:
            break
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="查询 Deck Art Director 共享风格库与字体库")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("styles", help="列出全部可用美术风格与模板")

    fp = sub.add_parser("fonts", help="检索本地共享字体库")
    fp.add_argument("--query", default="", help="按字体名或文件名模糊匹配")
    fp.add_argument("--cjk", action="store_true", help="仅显示含中文字形的字体")
    fp.add_argument("--limit", type=int, default=30)

    assets.register(sub)
    args = parser.parse_args()
    if args.cmd == "styles":
        print(json.dumps(list_styles(), ensure_ascii=False, indent=2))
    elif args.cmd == "fonts":
        print(json.dumps(search_fonts(args.query, args.cjk, args.limit), ensure_ascii=False, indent=2))
    else:
        try:
            print(json.dumps(assets.execute(vars(args)), ensure_ascii=False, indent=2))
        except (OSError, ValueError) as exc:
            parser.error(str(exc) if isinstance(exc, ValueError) else "目录暂不可读")
    return 0


if __name__ == "__main__":
    sys.exit(main())
