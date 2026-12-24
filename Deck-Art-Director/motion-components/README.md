# 动效图集 · V4.7.4

在本目录打开 [index.html](index.html)。选一张缩略图，可以暂停、重播、拖进度、点选画面位置，或关掉「示意底图」检查透明区域。调整各项参数后按「复制动效代码」。切换效果会保留本次调整，刷新或关闭前请复制需要的配置。右上角的[组合放映](../decks/tide-atlas/index.html)可直接观看《候潮》。

## 在演示稿上使用

在[试验版](../decks/sonar-motion-lab/index.html)或新建的 Anchor 稿中按 M。单击选中文本或图像，选择入场效果。原本静止的对象只在应用后加入播放。按「动效图集」可在当前步进编辑选中对象的震动，或新增一层场景动效。独立层可以点画面定位。试播时仍能回拖，按取消或 Esc 恢复原稿。应用后可用 Ctrl+Z 撤销，Ctrl+Y 或 Ctrl+Shift+Z 重做。新版 E 与 M 共用操作记录和本机草稿，可在[编辑示例](../exports/编辑与恢复/深海声呐/index.html)中体验。保存的 index.html 需要放回原目录，保留 assets 和 runtime。

工作台图集调好参数后点「复制到 M」。在演示稿按 M → 动效图集 → 从工作台图集载入，粘贴并按「载入参数」。只接收已有预设的参数，不接受 HTML 或脚本。固定前景时让选中对象单独受力，取消勾选则整个页面一起运动。进度联动在 M 面板直接编辑。

[蓄力震动](index.html#charge)使用 charge，默认倍率为 1。动作从反向预备进入短停，默认在半程开始冲击，随后横移、纵移和旋转错峰收稳。点「套用《深海声呐》参数」会同时带回原镜头的 1 秒延迟、1.29 倍推近和浅青闪光。全幅镜头仍会按需留防露边余量。只有镜头预设随参数复用，鲸鱼、声波和标题属于示例内容。

## 震动曲线与数值拖动

在动效图集选「镜头震动」，或在成稿按 M → 本页动效 → 选择震动。曲线的横轴是动作内部时间，延迟单独计时。默认主线是从播放引擎采样的相对震幅。将位移与旋转分别按设定幅度归一化，每个时刻取两者中的较大值，原预设峰值为 100%。橙色标记代表冲击起点，震幅峰值可能稍后出现。「查看倍率」显示对原预设的调节量，未调节时为 100% 水平线。拖点后相应时刻的力度可在原来的 0 至 2 倍之间变化，零震幅处保持静止。曲线不改变焦距倍率或闪光强度。全幅受力层仍有防露边补偿。

- **横拖曲线或圆点调节奏**。向右拖，同一姿势更晚到达，接下来会加速赶上冲击。向左拖则提前到达。横拖线条会带动冲击点同一侧最近的可调圆点，虚线显示原曲线。位移、旋转、已有的缩放和闪光一起变速，强度参数和总时长保留。冲击前后可分开调。要让整个蓄力阶段更长，向右拖橙标。要让回弹时间也充足，可再增加总时长。
- **竖拖圆点调力度**。拖动圆点时按起手方向锁定横向或纵向。单击不加点，增删只用「加点」「删点」。首尾时间固定。可在「点时间」或「震幅」精确输入。「重置」恢复原节奏、力度和冲击时刻，保留其余参数。切换曲线预设会替换手调节奏和力度。
- 蓄力震动、爆发震荡和镜头回撤支持橙色冲击点，范围为动作时长的 5% 到 95%。瞬间冲击从首帧发力，持续震颤没有单一冲击点。冲击时间标明动作内秒数与段内秒数。前轻后重、突出冲击、柔和收尾三种快捷曲线会按冲击点生成。手动编辑或重开后按自定义曲线保留各点位置。
- 直接左右拖数字或参数名，按住 Shift 以十分之一速度调整。Esc 取消本次拖动，单击输入精确值。数量、种子和步数等整数参数保持整数。图集的原滑条也可用。成稿内松手可试播，确认后点「保存修改」或「应用震动」，最后点右上角「保存 HTML」。
- 现有 `data-dad-shake` 可省略所有曲线参数。可选 `timing` 记录已移动的点，每项为 [原动作进度, 新到达时间占比]，两列在 0 到 1 之间严格递增，不能跨过或落在冲击点。比如 `[[0.305,0.4]]` 将 1.7 秒动作中约 0.52 秒的姿势推迟至 0.68 秒。省略时原样播放。可选 `curve` 是 2 到 32 个 [原动作进度, 力度倍率] 点，时间从 0 严格递增至 1，力度为 0 到 2。可选 `curveEase` 支持 smooth、linear、in、out。可选 `hit` 为冲击时刻占动作时长的比例。例子中动作从 1 秒开始，经过 1.02 秒蓄力，在段内 2.02 秒冲击。

```json
{"type":"charge","delay":1,"duration":1.7,"hit":0.6,"curve":[[0,0.5],[0.5,0.8],[0.6,1.6],[1,0.3]],"curveEase":"smooth"}
```

## 调整已有动作

按 M，在「本页动效」选择要改的动作。画布内每个动作独立列出。以《候潮》第 2 页为例，选择「江上花火 02」，调整颜色、位置、大小或数量，试播后保存修改。复制的动作初始位置相同，可重新定位。删除需要点两次，撤销可以恢复原来的顺序。震动可复制到本段另一个未设置震动的对象。自定义画布支持定位与批注，画布外层的震动可以单独修改。

## 多对象联动

1. 按 M → 进度联动，选已有容器，或在「本页动效」里点击原来的进度组。选择连续播放或点击推进，填写进度节点。推进百分比代表每段用于推进的时间占比，余下时间停在该节点。
2. 单击演示画面或从对象列表选择子对象。设置数字、条形、SVG 路径、遮罩、位移、缩放、透明度或脉冲。重复选择可绑定多个对象。按进度同步的场景画布使用同一进度。各层保持原位置和层级，嵌套的独立进度组分开编辑。
3. 阈值震动按进度首次越过指定值的时刻触发。面板给出开始和冲击时刻，蓄力需占用准备时间。要调整已有震动的位移、频率等细节，先应用联动，再从「本页动效」选该震动。
4. 试播后可拖底部时间轴，点击推进还可选择「试播段」。应用后整组可以一次撤销。解除联动会保留对象，移除本组绑定和阈值动作，原有独立定时震动保留。先应用或取消试播，再按 Ctrl+S 或点右上角「保存 HTML」导出。

新稿自动带齐运行时。要在旧稿上使用，先保留原稿，在副本上更新 runtime，并在 motion-engine.js 和 motion-studio.js 中间加载 runtime/motion-links.js。旧稿还应在 motion-engine.js 之前加载 dad-cues.js，放映器之后加载 dad-components.js。

## V4.6.1　两个由时间轴驱动的动作

[镜头震动](index.html#shake) · [进度联动](index.html#progress) · [三幕示例](../decks/deep-sonar/index.html)

新建 Anchor 工程已加载 runtime/dad-cues.js。旧稿请在副本里更新工程运行时，在 motion-engine.js 前加载 dad-cues.js。两张卡均支持回拖、重播、慢放、调参和复制代码。复制的是声明和必要的容器，替换为自己的主体即可。M 可逐帧定位和批注。动作参数可在卡片或 HTML 内调整。

### 镜头震动

```html
<div style="position:absolute;inset:0" data-dad-cover
     data-dad-shake='{"type":"cinematic","delay":1,"duration":1.7,"zoom":1.29,"strength":32,"hz":6.6,"rotation":1.08,"seed":91,"flash":0.27,"color":"#aaefe6"}'>
  <!-- 背景和主体 -->
</div>
<h2>固定读数</h2>
```

- data-dad-shake 放在 section.slide 上带动整页。只动特定对象时用定位容器包住目标，保留中心变换原点。全幅容器加 data-dad-cover，自动补足平移和旋转所需的缩放。固定前景放在外面。需要闪光的层使用能包含子元素的定位容器。不和其他写入 translate、rotate、scale 的效果共用同一个节点。
- cinematic 先向冲击的反方向推近，最后停一下，在时长的 50% 处快速拉远。shock 在时长的 22% 处发力，适合更短的预备。横移最先反向，纵移和旋转稍晚，余震逐次衰减。impact 从第一帧直接受力。rumble 持续震颤，逐渐起落。
- 做揭晓时先定命中帧。以 60 帧/秒为例，上方参数从第 60 帧开始蓄力，第 105 帧左右停住，第 111 帧让声波和闪光同时起动，第 117 帧已经完成主要回撤。若感觉发僵，先检查冲击前的停顿与前六帧的位移，再调 strength。
- type 取 impact、rumble、shock、charge、cinematic。strength 为设计像素，hz 为频率，rotation 为角度，zoom 为峰值放大倍数，decay 为衰减指数，seed 让轨迹可复现。direction 取 multi、horizontal、vertical、diagonal。duration、delay 单位为秒。flash 为 0–1 的闪光强度，color 为六位色值。关闭震动时同时将 strength 和 rotation 置零。
- step 默认 0，指开场。也可绑定已有的页内步骤。嵌套在进度容器内时可改用 at 指定阈值，delay 相对越过阈值的时刻。一个段内只取首次越过，从起点离开不会重触发。按当前时间重新计算，回拖没有事件累积。

### 进度联动

```html
<div data-dad-progress='{"mode":"steps","values":[38,52,68,84,100],"duration":0.9}'>
  <b data-dad-bind='{"type":"number","to":1250}'>1250</b>
  <div data-dad-bind="bar" style="height:14px;background:#116c61"></div>
  <svg viewBox="0 0 240 120"><path d="M10 100L80 66L160 87L228 12" fill="none" stroke="currentColor" data-dad-bind="path"/></svg>
  <div data-dad-bind='{"type":"mask","axis":"radial"}'>揭示内容</div>
  <div data-dad-bind='{"type":"opacity","start":50,"end":88}'>第二阶段</div>
  <div data-dad-shake='{"type":"impact","at":84,"strength":9}'>关键节点</div>
</div>
```

- values 为百分比节点，默认 [0,100]。continuous 的 duration 是整段时长，steps 是单步时长。steps 默认开场保留初值，从第 1 次点击开始，每次前进一档。可与原有步进共用，缺少的末尾步骤会自动补足。step 可更改起始步骤。ramp 决定每档前多少比例用于变化，余下停留，linear 设为 true 改为匀速。
- data-dad-bind 支持 number（from、to、decimals、prefix、suffix，独立文本节点）、bar 和 mask（axis 取 x、y 或 radial）、path（SVG 几何路径）、属性 x / y / scale / opacity（from、to）及 pulse（at、amount、duration）。start 和 end 以百分比指定局部映射区间。每个绑定元素只声明一个动作，组合变换时使用嵌套容器。
- 进度根元素发布 CSS 变量 --dad-progress（0–1）和事件 dad:progress（detail.value 为百分比，time、duration 为本段秒数，step 为本段序号）。监听器应在 DOMContentLoaded 前注册。用时间直接绘制，勿在回调内另起定时器。带 data-dad-scene 的 Canvas 再加 data-dad-sync 即可按百分比定位组件开场，不再单独播放。
- 为导出、编辑和减弱动态模式保留可读终态。内容页优先留静，需要震动时只给关键动作。连续稿可参考深海声呐，点击稿见 exports/V4.6.1/履约进度。


## 七个 Canvas 动作

| 组件 | 来源及作用 | 主要调整项 |
| --- | --- | --- |
| `crow-flight` 惊鸦散羽 | 《秽土鼬》的爆发方向，结合《夏日鼬》的折翼与羽片。适合从前景散开 | x、y 是起飞点。angle 按顺时针度数计算，负值向上。count 控制飞鸟数 |
| `black-flame` 玄焰浮烬 | 《秽土鼬》的暗焰与上升余烬。焰根连在一条基线上 | x、y 是底边中点。width 控制火带宽度。count 同时影响火舌和余烬数量 |
| `title-portal` 穿字入景 | 《夏日鼬》首尾版。透过字形看下层，镜头向笔画深处推进 | text 最多 12 个 UTF-16 码元，推荐两到四字。font 使用可用字体族。镜头按实际字形寻找落点 |
| `sparkler` 掌心花火 | 《夏日鼬》的局部光源、碎屑与下坠火星 | x、y 对准原图发光点。wind 负值向左，正值向右。count 控制密度 |
| `river-fireworks` 江上花火 | 《夏日鼬》的升空轨迹、分层星尾与水面闪光 | x、y 对准爆点。radius 控制半径。horizon 是水面上沿，设为 1080 可关掉倒影。水光是程序生成的近似反射 |
| `tide-ring` 金环收潮 | 《夏日鼬》首尾版。潮线合拢、四道金线与尾光依次绕窗 | x、y 为圆心。radius 为终态半径。底图放在下方，文字放在上方并避开圆窗 |
| `ink-trace` 墨线圈注 | 《离岛电台》已移植的圆角描边和下划线 | x、y 为框中心。width、height、radius 调整外框和圆角，强调线跟随框的大小 |

## 在新演示中使用

从主仓库执行以下命令。默认 Anchor 脚手架会复制本地运行时，工作台新建 HTML 使用同一脚手架。查询和播放均可离线完成。

```powershell
node scripts/components.mjs
node scripts/components.mjs 花火
node scripts/components.mjs tide-ring
node scripts/components.mjs --html crow-flight
python scripts/scaffold_deck.py river --title 江上
```

将复制的 canvas 放在目标 `section.slide` 里。它默认铺满 1920 × 1080 舞台，不拦截点击。只复制透明特效或遮罩，图片、图表、标题、字体由目标稿自行提供。始终保留可编辑的正文。普通 HTML 可单独引用 `runtime/dad-components.js`，通过下文的 JS 接口传入时间。

下面这张画布在同一页错峰放两朵烟花。数组从前向后绘制，后一项在上层。需要分隔图文层时使用多张画布。

```html
<canvas width="1920" height="1080" aria-hidden="true"
  style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"
  data-dad-scene='[
    {"id":"river-fireworks","x":1230,"y":425,"horizon":789},
    {"id":"river-fireworks","x":870,"y":307,"radius":170,"accent":"#3eaffc","delay":0.92,"seed":259}
  ]'></canvas>
```

- 共用参数有位置 x、y，比例 scale，倍速 speed，不透明度 opacity，色值 color、accent（六位十六进制），延迟 delay（秒）与步进 step。seed 为固定随机种子，圈注没有随机变化。控制台 `DadComponents.options("sparkler")` 可查完整默认值，`DadComponents.ranges` 可查取值范围。
- step 默认为开场 0。指定其他步时应与原有的点击步进对应，组件不会自行创建页内点击。当前步的动画按该步本地时间运行，早先各步的单次动作停在结束状态，循环效果停在代表帧。自动连播请使用 step 0，并给动作留够 data-hold 时长。
- 玄焰、手持花火、江上花火为持续场景。其余动作只播放一遍。图集里的「循环」用于反复试看。穿字遮罩在静态校样、编辑和降动态模式下让出底图。
- 放映时 P 重播，E 编辑页面文字和位置，M 查看分段及逐帧回拖。组件专属参数在图集或 HTML 中改。在浏览器编辑后需要另存页面。请保留运行时中的许可及署名文件。
- 旧工程继续使用随稿运行时。需要移植时请先复制旧工程，将组件放入新版本脚手架验证。脚手架为无步进页的 P 重播提供了 dad:replay 事件，旧运行时可能缺少该事件。

## 独立渲染和验证

```js
const effect = DadComponents.create(canvas, { id: "sparkler", x: 890, y: 412 });
effect.render(1.32); // 时间单位为秒
effect.render(0.6);  // 可往回定位
```

在既有 Deck 内用声明式接入即可，无需另写定时器。渲染逻辑与参数清单都在 `runtime/dad-components.js`，仅图集使用 `plates.js` 画示意底图。本地风格案例留在 `motion-library`，两者分别检索。

```powershell
node tests/components.mjs
python scripts/verify_deck.py decks/tide-atlas --out .tmp/review-tide --motion-policy dynamic --playback auto --canvas 1:0 --canvas 2:0 --canvas 3:0 --transition 2:3
```

墨线圈注保留 [Apache 2.0 许可](../runtime/dad-components.LICENSE.txt)和[移植说明](../runtime/dad-components.NOTICE.md)。
