Deck Art Director V4.5 / ink-trace only. Changed again for configurable dimensions, colors, speed, Canvas and local timing. The other effects do not use this upstream code.

# 离岛电台 / Island Radio

本演示的 runtime/dad-components.js 从 MotionHarness 中的墨线描边圈注入场提取圆角弧长定位与下划线路径，按原版时间表改写描边、笔尖、裁切标记与闭合加粗。原件为 React + TSX，本稿以可配置的 Canvas、Deck 时间轴和原生 HTML 重建。页面图形、配色和文案为新作。此处只保留移植部分的许可声明，以下为源模板的原始说明。原许可文件在此目录改名为 dad-components.LICENSE.txt。

Source https://motionharness.top/templates/t/i4DaiY37?version=Jxz2qYgt

# NOTICE

## 中文

本模板改编自 Vincentwei1021 的 video-shotcraft（https://github.com/Vincentwei1021/video-shotcraft ，提交 59f3e9b），原项目采用 Apache-2.0 许可，许可全文见 `LICENSE.upstream`。

使用的上游文件：

- `demos/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx` → `src/upstream/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx`
- `demos/_fixtures/Look.tsx` → `src/upstream/_fixtures/Look.tsx`
- `demos/_fixtures/Polish.tsx` → `src/upstream/_fixtures/Polish.tsx`
- `demos/_fixtures/Brand.tsx` → `src/upstream/_fixtures/Brand.tsx`

修改内容：Remotion API 改为本仓库的兼容层（`src/compat/remotion.tsx`，基于 MotionHarness SDK 时钟的独立实现）；video-shotcraft 品牌名、标志和宣传语替换为中性默认值，说明文字改为中性文案；新增模板参数（标题、重点数字、说明文字、眉题、右上角信息、图表标题、柱高、柱标签、品牌名、署名附注、强调色）并通过 React context 传入，长文案会自动缩字号或截断。新增代码同样按 Apache-2.0 提供。

## English

This template is adapted from video-shotcraft by Vincentwei1021 (https://github.com/Vincentwei1021/video-shotcraft, commit 59f3e9b), licensed under Apache-2.0. The full license text is in `LICENSE.upstream`.

Upstream files used:

- `demos/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx` → `src/upstream/ui-entrance/draw-svg-trace/DrawSvgTrace.tsx`
- `demos/_fixtures/Look.tsx` → `src/upstream/_fixtures/Look.tsx`
- `demos/_fixtures/Polish.tsx` → `src/upstream/_fixtures/Polish.tsx`
- `demos/_fixtures/Brand.tsx` → `src/upstream/_fixtures/Brand.tsx`

Changes: Remotion APIs replaced by this repository's compatibility layer (`src/compat/remotion.tsx`, an independent implementation on the MotionHarness SDK clock); the video-shotcraft brand name, mark and motto replaced with neutral defaults, and the caption rewritten as neutral copy; template parameters added (headline, key figure, caption, eyebrow, corner meta, chart title, bar heights, bar labels, brand label, byline note, accent color) and passed in through React context, with long text shrunk or truncated to fit. New code is also provided under Apache-2.0.

