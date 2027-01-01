# Deck Art Director

基于 Anchor Deck 与 GSAP 的 **HTML 美术导演演示工具箱**——不重复造轮子，用标准 PPT 点击翻页手感 + 浏览器内可视化编辑器替代封闭的 `.pptx` 链路。

## 导出成品

[深海声呐 · 可编辑工程](decks/deep-sonar/index.html)　下载仓库后双击打开，按 E 或 M 导出放映版。

1. 工作台新生成的 HTML 工程可以继续编辑。按 E 改排版，按 M 调动效。试播中的效果请先应用或取消。
2. 在工作台选择「编辑并保存」，`Ctrl+S` 覆盖当前稿并保留历史，`Ctrl+Shift+S` 下载完整工程 ZIP。点封面进入普通放映时，只能下载 HTML 副本。[查看保存和恢复说明](../PPT-Art-Director/docs/project-saving.md)。
3. 在 E 或 M 顶部点「导出成品」，默认下载一个 `标题-放映版.html`。工作台预览可直接导出。本机双击打开工程时，按提示选择当前 HTML 所在的文件夹，浏览器以只读方式获取打包所需的资源。
4. 只需把放映版发给观众。它保留翻页、步进、动效和原有连播设置，支持 P 重播、G 总览、F 全屏。成品不带 E/M、批注、讲者备注或本机草稿。导出包含当前已应用的修改，不会覆盖编辑稿或重置未保存标记。HTML 源码仍然可以手工修改。

适用于新版 Anchor 工程。旧稿使用自己的运行时，升级前请复制整份工程。导出会嵌入本地字体、图片、音视频、样式和播放脚本，无法读取所引用的资源时会提示。自定义脚本请使用明确的本地资源路径，如 `assets/score.wav`。动态拼接的 URL、远程接口等需要单独验证，外部网页嵌入和模块脚本暂不支持。浏览器回归测试用 `node tests/publish.mjs`。

## 讲解时保持场景运动

分镜写明等待下一次点击时，什么要收稳，什么还在运行。一次性入场、冲击、读数和音效结束后保持结果。例见[深海声呐](decks/deep-sonar/index.html)的雷达、回波和鲸尾。场景自行延续，翻页仍由演讲者控制。静态阅读页、停机和刻意定格遵循原设计。

`dad:progress` 的时长有限。在自绘场景中可参考上述工程的 `assets/hold.js`，只在当前页主段完成后驱动场景，不更新数据或重复播放主段。E、M、总览和减少动态时暂停。现有循环组件沿用自己的时钟。

用下列命令在正常放映模式抽查主段后的画面。传入工程目录或单个 HTML、页:步、主段结束秒数、截图目录和可选的目标范围（左、上、宽、高）。脚本在主段后约 3、5.3、9.1 秒截图。三帧完全相同会报错，变化是否来自目标需要实看。

```powershell
node scripts/check_hold.mjs "decks/deep-sonar" 1:0 4.56 .tmp/hold 864,80,920,920
```

## 放映时临时圈画

移动鼠标，在右下角勾选「圈画」。按住左键拖动可自由画线，按住右键从任一角拖出矩形。右击清空。左击仍按原规则步进或翻页，页内按钮照常可点。一次拖动中只要离起点超过 5 个屏幕像素，就算画回起点也不会翻页。

默认在最后一笔松开 1.2 秒后沿线消散。旁边的箭头可调颜色、线宽、停留时间和柔光。浏览器允许本地存储时只记住这些偏好，重开时默认关闭圈画。切页、步进和重播会清除笔迹，进入 E、M 或总览会关闭圈画。开启时暂停自动连播，关闭后可按 A 继续。

导出的单文件保留圈画工具。笔迹不进草稿、撤销历史、打印或成品。旧稿请在独立副本里更新配套 runtime 后复测，原文件不会自动变化。

## E 和 M 共用撤销、重做与保存

[打开《深海声呐》编辑示例](decks/deep-sonar/index.html)

- 在 E 改字，再在 M 调动效。两个面板都能用 `Ctrl+Z` 按修改顺序撤销，用 `Ctrl+Shift+Z` 或 `Ctrl+Y` 重做。文字输入框内保留原生撤销。撤销后再做新修改会清除后面的重做记录。
- 拖动时间尺、翻页、试播和取消不会写进历史。震动曲线、场景图层与多对象联动在应用时作为一次修改提交。试播中的参数要先应用或取消，才能保存文件。
- 直接双击新版 HTML 时，`Ctrl+S` 和「保存 HTML」共用文件选择器。首次请明确选择原文件。之后沿用这个文件，`Ctrl+Shift+S` 另存 HTML 副本，保留原保存目标。浏览器只支持下载时，副本不代表原稿已更新，仍显示未保存圆点。保留配套的 `assets/` 和 `runtime/`。
- 已应用的修改自动写入本机浏览器草稿。相同浏览器、同一路径重开会恢复匹配的草稿，恢复后可撤销回到打开的文件。外部更新的文件与草稿不匹配时不会自动覆盖。草稿空间不足时请立即保存 HTML。
- 逐步撤销记录仅在本次打开期间有效，最多保留 100 个状态，大稿按内存预算提前裁剪。M 的帧批注单独保存。新建的 Anchor 工程自带新版运行时，旧稿升级请先复制整份项目。回归测试用 `node tests/history.mjs`。也可用 `node tests/history.mjs --http` 验证本地 HTTP 流程。

## V4.7.4　图集与成稿编辑

- [镜头震动](motion-components/index.html#charge)与 M 面板共用一张震动曲线图。横拖曲线或圆点调节奏，竖拖圆点调力度，拖橙色标记调整冲击时间。数值与参数名支持左右拖动，Shift 慢调，单击输入。用 `node tests/tempo.mjs` 验证节奏，用 `node tests/curve.mjs` 验证浏览器操作。

- 按 M，在「本页动效」里编辑已有震动、场景图层与进度。可修改、复制、删除、取消试播和撤销。选「进度联动」建立同一容器内的多对象绑定。[操作与限制](motion-components/README.md) · 浏览器回归用 `node tests/binding.mjs`。

- [蓄力震动](motion-components/index.html#charge)默认不拉镜，也可套用《深海声呐》的镜头参数。[打开试验版](decks/deep-sonar/index.html)，按 M 点选对象，再打开动效图集。支持试播、取消、应用、撤销和导出。工作台与本地演示之间用「复制到 M」传参数。[操作说明](motion-components/README.md)。
- 查询模型可用动作时运行 `node scripts/components.mjs --brief`。知道 ID 时直接查该项。制作与提案分开加载规范，保留最终画面和回拖检查。收藏会保留 Canvas 场景和动作次序，替换标题时按新稿填入 text。
- 验收报告的 motion.declarationIssues 会列出无效声明、数字与文字动效冲突及联动异常。运行 `node tests/insert.mjs` 验证本地图集和离线演示，工作台运行时可追加 `http://127.0.0.1:8765` 检查真实入口。
- 新工程自带新版运行时。已有作品保持原样，升级在副本进行。

## V4.6.1 外部动效学习

[深海声呐](decks/deep-sonar/index.html) 通过三个连续镜头展示分档校准、海床搜索与点云锁定。[工作台动效图集](http://127.0.0.1:8765/#motion) 现在有 7 个 Canvas 场景和 2 个可定位的 DOM 组件。新建工程已带 [镜头震动](motion-components/index.html#shake) 和 [进度联动](motion-components/index.html#progress)，见 [参数和示例](motion-components/README.md)。

在「学习记录」导入 100 MB 以内的本地 MP4。浏览器选择的文件只存入本机 motion-studies，按内容摘要去重并抽 12 帧。学习案例 001《Chrono Horizon》引用用户本地原片，含逐帧拆解路径与原创工程入口。制作时只检索已确认的本地风格，例如 motion-library/sonar-lock。回归运行 node tests/cues.mjs、node tests/components.mjs 和 node tests/transitions.mjs。

## V4.5 本地动效组件

打开[动效图集](motion-components/index.html)调整七个精选效果，或直接放映《候潮》（本地扩展示例）。可通过 [组件说明](motion-components/README.md) 查坐标、时长、步进和参数。

新建 Anchor 工程会带上 `runtime/dad-components.js`，无需联网。执行 `node scripts/components.mjs` 列出可直接运行的组件，关键词检索示例为 `node scripts/components.mjs 花火`。组件用 `data-dad-scene` 配置，与本地风格参考 `motion-library` 分开。

## V4.5.1 工作台动效图集

[动效图集](http://127.0.0.1:8765/#motion) 与风格图集并列。「场景组件」可直接播放、调参和复制 7 个本地动作。[文字动效](http://127.0.0.1:8765/#motion-text) 提供 10 个真实预设的中英数字试播、回拖、参数、搭配建议和 12 帧样张。

新建 HTML 动态稿在「动效参考」选 AI 匹配本地收藏、选择本地收藏（最多三项）或自由创作。直聊和工作台的制作流程均不调用 MotionHarness。旧项目保留，重新准备任务时忽略原在线设置。静态、快速排版与 PPTX 流程不依赖图集。

只在「动效图集 → 在线灵感」手动浏览 MotionHarness，选择参考或粘贴官方链接后加入「学习记录」。在那里点「抽取 12 帧」，查看拼图并复制学习任务给聊天助手。仅搜索关键词和模板请求会用于在线访问。离线时可能使用缓存或显示不可用。结果保存在 Deck-Art-Director/motion-studies/，不自动并入成稿、个人偏好或本地收藏。

独立打开 [文字演示](motion-library/text-presets/index.html) 或阅读[文字动效导演规则](skills/deck-art-director/text-motion.md)。改动预设后运行 node scripts/text_cards.mjs 更新样张与 cards.json。启动共用工作台后运行 node tests/mh_picker.mjs 检查页面、播放、回拖与在线分区隔离。

借阅潮汐（本地扩展示例） 与 叠印实验室（本地扩展示例） 是视觉学习案例。离岛电台（本地扩展示例） 是 V4.5 单个组件的手动移植验证，原模板许可与署名见其 assets 目录。当前不提供通用源码转换。

## HTML 动态制作与验收

[共用工作台](http://127.0.0.1:8765/#new) 的 HTML 新稿默认为标准动效、点击演示。表现方式和切页可按页选择。连播时 A 暂停或恢复，方向键接管。系统开启减少动态偏好时暂停自动推进。旧工程保留随稿的运行时。

生图前先规划焦点和观看顺序。完整插画可叠加实时水纹或火光，独立运动的部件才需要拆层。见[分镜和实帧复核](skills/deck-art-director/image-motion.md)。工作台只将 index.html、assets 和 runtime 放进可放映包，分镜和复核记录留在工作目录。

| 检查目的 | verify_deck.py 附加参数 |
|---|---|
| 构图校样 | --motion-policy layout |
| 动态成品 | --motion-policy dynamic --playback manual 或 --playback auto |
| 指定关键段 | --segment 2:1。验证 Canvas 随帧绘制时用 --canvas 2:1 |
| 明确要求静态的成品 | --motion-policy static |

默认检查全部段的定位与复现，再对指定重点段抽 5 帧比较可见变化和回拖一致性。未指定时自动抽一个候选段。首尾相同的循环会比较中间帧。抽帧只证明可见变化，效果是否合宜仍由作者实看。新建接口选择静态时需同时提交 intensity=static 和 static_requested=true。工作台选中静态时自动填写。

## V4.2　从参考到可回放演示

打开 `decks/city-shade/index.html` 看三页《树荫下的一公里》，打开 `decks/quiet-hours/index.html` 看跨题材复用。两套演示使用模拟数据，原图形用内联 SVG 绘制。先点画面揭示信息，再点一下翻页。使用 Chrome 或 Edge，保留同目录的 assets 和 runtime。制作工具只在作者电脑上运行。

### 学习多个参考

在仓库根目录执行。新建分析输出放在 .tmp 内，避免覆盖上轮分析。Python 3.10+ 需要 Pillow 和 PyYAML。本地视频依赖 ffmpeg 和 ffprobe。浏览器抽帧复用 Node 24 和独立的无头 Edge 配置。

```powershell
python scripts/style_ref.py "visual=D:\参考\海报.png" "motion=D:\参考\开场.mp4" "structure=decks/city-shade" --out .tmp/refs/first
python scripts/style_ref.py "D:\参考\节奏.gif" --times 0.15,0.3,0.45,0.6 --out .tmp/refs/detail
python scripts/style_ref.py decks/city-shade --page 2 --step 1 --out .tmp/refs/route
```

- 单一输入可省略角色。多输入分别指定外观、运动和内容组织。静态图不推断动效。视频默认取片内五个时点，长片可用 `--start 3 --duration 2` 选择一段。FFmpeg 时间为请求采样点，若临近片尾无图会回退并记录实际请求。需要更密的采样用 `--count 12` 或一组递增的 `--times`。
- HTML 会运行页面脚本，仅用于可信的本地参考。资源根目录为 HTML 所在目录，抽帧时过滤站外请求。Deck 使用页、段、60 fps 定位。普通 HTML 优先调用全局 prepareFrame(seconds)，纯 CSS 使用浏览器动画时间。其余脚本为实时观察，会记录实际采样时刻，不保证任意跳转。
- 单独抽查指定模板时用 `python scripts/style_ref.py "mh:模板ID或模板链接" --out .tmp/refs/hub`。使用本机 mh 已有会话完成在线预览。未登录、超时或没有权限时保留可用的本地分析，并返回失败状态与原因。不会自动登录或导入源码。
- Agent 先看 reference.png，再读 manifest.json 中的主色、帧差、定时方式和可读取的声明。由 Agent 完成 brief.md，分开记录来源、已观察事实、推测与本稿决策。不把相邻帧差换算成精确曲线。若用户已有明确选择，优先于分析建议。

### 放映转场与局部验收

```html
<deck-stage id="deckStage" width="1920" height="1080" data-transition="crossfade">
  <section class="slide active visible">第一页</section>
  <section class="slide">第二页</section>
  <section class="slide" data-transition="none">第三页</section>
</deck-stage>
```

相邻页之间由页码靠后的 section 指定转场，回退使用同一种。缺省继承舞台，未指定时沿用 shutter 光闸。none 直接切换，关闭跨页 Morph，目标页单独的开场仍然有效。crossfade 让上层逐渐出现，下层保持不透明。两页都应有实色背景。旧页在动画结束前需保留原内容，若自定义脚本切页时立即清空 Canvas、重置视频，请在旧页加 data-no-hold 以降级直切。旧页被 CSS 强制隐藏时也会降级。减少动态偏好下自动直切。

同一元素发生 Morph 时只接管位姿与透明度。逐字、模糊等独立效果继续工作。运行时 `ClickPresenter.transition.seek(1,2,0.5)` 进入指定进度，`ClickPresenter.transition.finish()` 清理并留在目标页。页码从 1 起，进度 0 到 1 对应转场和 Morph 中较长者，单独的开场可能延续更久。直接切换时按开场长度采样。此接口给验收脚本使用，M 面板继续按开场和步进编辑。进入编辑器、重播、连切或导出都会清理临时状态。

```powershell
python scripts/verify_deck.py decks/city-shade --out .tmp/review/city --segment 1:0 --segment 2:1 --transition 1:2 --transition 2:1 --frames 5
python scripts/verify_deck.py decks/quiet-hours --out .tmp/review/reading --segment 1:0 --frames 12 --reference .tmp/refs/route/manifest.json
node tests/transitions.mjs
```

基础验收仍逐页看终态，对开场及各点击段做 DOM 检查。不传采样选项就不额外抽帧。只对本轮要验收的片段重复指定 --segment 页:段 或 --transition 起页:止页。段 0 是开场。报告 samples 字段给出拼图和帧文件，转场另回拖到中间采样点做精确像素比对，失败输出差异图。参考和结果按各自时间显示，需看图判断取舍。任意实时脚本可能导致回拖失败，先排查未接入 dad:frame 的图层。

### 只收藏经过验证的风格

```powershell
python scripts/motion_library.py search "浅色 数据"
python scripts/motion_library.py collect my-style --review .tmp/review/city/verify-report.json --brief .tmp/refs/first/brief.md --segment 1:0 --title "自选案例" --tags "浅色,数据" --palette "#f6f5ec,#182d26,#0c7054,#eb693a" --usage "限本项目参考"
```

先完成分析记录并查看实帧。仅在明确要求收藏后运行 collect。该命令要求成功验收、已采样段、实际配色、使用范围和新 ID。目录 motion-library 下每个案例包括实际声明 style.yaml、分析 analysis.md、整稿缩略图 pages.png 和抽帧预览 preview.webp。预览为采样序列，不代表原片帧率。搜索直接读取这些目录，无需额外数据库。预览含原稿画面，入库前确认可留存。不自动上传，不保存源视频或执行模板代码。

大改既有稿件前将 HTML 另存到仓库 .history 下的同名目录。测试素材和运行时使用副本。这里没有自动版本管理或一键全量回滚。


## 复用的成熟开源上游

| 组件 | 上游项目 | 在本项目中的职责 |
| :--- | :--- | :--- |
| **舞台 + 中文可视化编辑器** | [wengzige/html-deck-editor](https://github.com/wengzige/html-deck-editor)（帆页 Anchor Deck v0.1.8，MIT） | `<deck-stage>` 1920×1080 舞台、按 `E` 键进入浏览器内可视化编辑（改字/改色/吸管/拖拽/12 种动效参数/AI 批注交接/保存干净 HTML/导 PDF & PNG ZIP） |
| **电影级 Web 动效引擎** | [GSAP](https://gsap.com/) v3.15.1（Standard No-Charge License，含 SplitText / Flip / DrawSVG / MorphSVG / ScrambleText / CustomEase） | 离线内置于 `runtime/gsap/`，提供 3D 逐字刀锋入场、工业字符解码、SVG 刀光描边、2.5D 景深视差、斜切光闸转场与物理冲击波 |
| **AI 视觉规范 + 34 套 Bold 模板 + PPTX 解包** | [zarazhangrui/frontend-slides](https://github.com/zarazhangrui/frontend-slides)（MIT） | 反 AI 廉价味规范、34 套精选模板、`scripts/extract-pptx.py` 旧 PPTX 提取 |
| **可选经典 HTML 演播底座** | [hakimel/reveal.js](https://github.com/hakimel/reveal.js) v6.0.2（MIT） | `vendor/reveal.js/` 离线备用，支持需要二维嵌套或 Reveal 插件的专项场景 |

## 本地运行时与制作工具

1. **`runtime/click-presenter.js`**：放映增强层（不改上游源码、按 `E` 进编辑器自动让位），补齐桌面端 **左键点击步进/翻页**、**页内 `data-step` 依次出场**、**跨页 `data-morph` FLIP 平滑过渡**、`G` 缩略图总览、`F` 全屏。
2. **共享美术资产与脚手架（`scripts/list_assets.py` / `scripts/scaffold_deck.py`）**：只读复用 `..\PPT-Art-Director` 的平面风格图集与本地字体库，自动把用到的字体离线打包进每个演示目录的 `assets/fonts/`，双击 `index.html` 断网即可完美放映。
3. **零依赖本机 Edge 无头视觉验收（`scripts/verify_deck.py`）**：用 Node 24 原生 CDP 驱动本机 Edge 逐页截 1920×1080 高清图、拼 `contact-sheet.png` 接触表，自动查断图、文本溢出、越界、字体加载、JS 报错与 `E` 键编辑器拉起。

4. **动效面板** 由 `runtime/motion-engine.js` 统一驱动开场和各个步进，`runtime/motion-studio.js` 与 `runtime/motion-studio.css` 提供时间尺、参数、框选和批注交接。

## 在演示里精调动画

双击演示目录的 `index.html`，按 `M` 或点击右下角“动效”。上方选择页和步进，开场单独成段。点击画面选中当前段的元素，重叠和暂时隐藏的元素可以从右侧列表选择。

- 拖动下方时间尺，或用 `←`、`→` 单帧定位。`空格` 播放或暂停，`P` 重播，`Home` / `End` 跳至首尾，`PageUp` / `PageDown` 换页。编辑数值或文字时先点画面再用快捷键。
- “时长”以秒计，逐字和描边效果还会叠加各字或路径的间隔。蓝条标示所选目标的延迟与基础时长，橙线标示当前帧。按效果调整缓动、延迟、位移和模糊，修改后自动重播。
- `M` / `Esc` 返回放映，保留本次调整。按 `Ctrl+S` 或点“保存 HTML”写入文件，下载的副本请放回原目录。保留原有 `assets/` 和 `runtime/`，正式替换前先备份原稿。`E` 仍可编辑文字与版式。
- 时间尺按每秒 60 帧采样，与设备实际播放帧率无关。每页开场和每次点击分别计时。跨页过渡、鼠标视差和自由点击的交互状态不在时间尺内。

### 给 Agent 留帧批注

1. 停在想修改的帧，单击目标或拖拽框选，在右侧确认目标，填写意见并点“添加批注”。点击批注可回到对应画面。批注按演示路径和标题保存在当前浏览器本地，清理浏览器数据或移动文件之前请导出。批注不写入演示 HTML。
2. 点“复制给 AI”或“导出批注”，把内容给能访问项目的 Agent。文件包含路径、目标、参数、帧号、画布坐标和批注。不会自动发送内容。手动改过参数时，先保存并让 Agent 使用同一份 HTML。
3. Agent 在项目根目录执行以下命令，检查 `motion-cue.png` 与报告的 `cue.matches`。可追加 `--note-id` 选择一条，默认最后一条。如果目标不匹配，先核对文件和参数。

```powershell
python scripts/verify_deck.py decks/itachi-edo-tensei --cue "路径/motion-notes.json" --out ".tmp/cue-review"
```

4. 针对普通动效，Agent 只返回一条参数 JSON。将下例的 ID 换成实际批注 ID，粘贴到“应用 AI 修改”，点击“应用并重播”。参数按绝对值设置。目标或原参数有变化时，重新批注后再应用。

```json
{"id":"批注ID","changes":{"delay":0.38,"duration":0.86,"ease":"sine.out"}}
```

可改 `fx`、`ease`、`duration`、`delay`、`distance`、`blur`，范围和可选项见导出的批注。自定义绘制、文字与布局要由 Agent 在工程中局部修改并重新验收，面板不执行粘贴的代码。

### 文字动效预设

按 **M**，选择开场或某一步里的文字元素，点击右侧 **文字预设**。点选预设即在独立预览区播放。可以拖动时间尺、暂停、重播，按 Esc 放弃。点 **应用预设** 才会替换当前元素的效果并在原页面重播。可以撤销，定稿后按 `Ctrl+S` 保存 HTML。

预览使用目标字体、字重和前 36 个字形，忽略入场前的等待时间。放映使用页面上的完整内容、原来的步进与延迟。切换效果沿用面板已有规则，时长、缓动、位移和模糊换成所选效果的默认值，之后可继续微调。选择图片、含交互控件或含其他动效的容器时，预设入口会隐藏。

| 预设 | `data-fx` | 适合的文字 |
| --- | --- | --- |
| 逐字破出 | `split` | 有纵深的片头主标题 |
| 波浪错峰 | `type-wave` | 节奏轻快的短句 |
| 立体翻牌 | `type-flip` | 编号或章节名 |
| 幕布揭字 | `type-mask` | 克制的副标题 |
| 中心聚焦 | `type-focus` | 需要强调的短标题 |
| 字符解码 | `scramble` | 英文副标 |
| 终端扫描 | `type-terminal` | 命令、状态、索引 |
| 故障切片 | `type-glitch` | 短促闪动的提示文字 |
| 数码刷新 | `type-digits` | 报表数字或技术标签 |
| 翻转解码 | `type-hybrid` | 同时需要空间运动和解码的短标题 |

Agent 可以在 HTML 中直接指定预设。普通静态文字要先标记 `data-fx` 或 `data-step` 才会出现在面板的本段目标列表里。用独立的标题或文本节点，避免拆开含链接、按钮等控件的容器。

```html
<h2 data-fx="type-hybrid" data-fx-delay="0.12">潮汐 Signal 07</h2>
<p data-step="1" data-fx="type-terminal">信号已接入</p>
```

在已有批注上使用 `{"id":"实际批注ID","changes":{"fx":"type-wave"}}`。先查看 `target.allowedEffects`。可在页面中用 `window.DeckMotion.textPresets` 读取预设名称、时长、缓动、位移、模糊和说明。

新解码预设使用 SplitText 拆字，用 ScrambleTextPlugin 的单字符占位序列控制还原进度。未揭开的字符按时间和位置计算，方便回拖。原来的 `scramble` 保留其时间驱动的字符算法。

### 编写可回放的效果

用 `data-fx` 指定效果，`data-fx-duration`、`data-fx-delay`、`data-fx-ease`、`data-fx-distance`、`data-fx-blur` 覆盖默认值。子元素跟随最近的 `data-step`。外部 Canvas 和自写脚本可监听 `dad:duration` 延长段落时长，监听 `dad:frame`，用 `detail.time`（秒）、`frame`、`fps`、`slideIndex`（从 0 开始）、`step`（0 表示开场）重建画面。在舞台有 `data-dad-preview` 时暂停原有实时循环，随机粒子使用固定种子。样例已接入上述事件。普通放映继续使用 `dad:step`。

验收报告的 `motion.checks` 对各段比较起点、40%、终点和返回 40% 时的 DOM 样式与文字。自定义 Canvas 的画面和视觉质量还需看截图。`interaction.morphPlaying` 只记录首个切页瞬间是否观察到迁移，相同位置或单页时可以为假。

旧工程保留自己的运行时。只在副本升级，手工升级时一起复制 `click-presenter.css`、 `click-presenter.js`、`motion-engine.js`、`motion-studio.js` 和 `motion-studio.css`。在原有放映样式之后引入新样式，在 GSAP 之后依次加载引擎、面板和放映脚本。请勿用脚手架的 `--force` 升级已有正文。

## 放映与编辑快捷键

* **`M`**：动效面板、逐帧预览、画面批注与参数修改（`Esc` 退出）
* **左键点击画面 / `Space` / `→` / `PageDown`**：推进页内步进（`data-step`），步进完自动翻下一页（触发 `data-morph` 跨页过渡）
* **点击左边缘 / `←` / `PageUp`**：回退步进或上一页
* **`P`**：重播当前页开场与首段电影级动效
* **`G`**：打开/关闭幻灯片总览网格
* **`F`**：进入/退出全屏放映
* **`E`**：进入/退出 **帆页 Anchor Deck 中文可视化编辑器**（可直接改字、调色、拖拽、调动效、导出 PDF/PNG 或保存 HTML）
* **`R`**：回到第 1 页

## 常用命令

```powershell
# 1. 查看共享风格库与中英文字体
python scripts/list_assets.py styles
python scripts/list_assets.py fonts --cjk --limit 20

# 2. 初始化新演示工程（自动打包离线 runtime 与指定字体）
python scripts/scaffold_deck.py "my-deck" --title "我的演示" --fonts "Source Han Serif CN,Noto Sans SC,Bebas Neue"

# 3. 本机 Edge 无头逐页视觉验收与拼接触表
python scripts/verify_deck.py "decks/my-deck"

# 4. 安装或检查 Antigravity + Codex 双宿主技能
python scripts/install_skill.py install --target all
python scripts/install_skill.py doctor
```
