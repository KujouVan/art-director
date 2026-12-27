# Deck Art Director（Antigravity Plugin 版）

本插件是 `Deck Art Director`（V4.7.4）的 **Antigravity（Gemini）专属正式插件版**，连接本机唯一主仓库 `{{SUITE_ROOT}}\Deck-Art-Director`，并只读复用 `{{SUITE_ROOT}}\PPT-Art-Director` 的平面美术风格与本地字体库。

在「我的项目」中点 HTML 封面放映，点标题查看详情。对可信的本地演示，打开项目菜单选「生成动态预览」或「更新动态预览」。预览缓存在工作台内，导出时不会随稿打包。

## 核心特点

- **单文件放映版导出与 E/M 互通编辑**：在 `E`（排版）或 `M`（动效）面板均共用 `Ctrl+Z` 撤销、`Ctrl+Shift+Z`/`Ctrl+Y` 重做、本机草稿恢复与 `Ctrl+S` 原地保存；点顶部「导出成品」可直接生成内嵌字体/图片/音视频的单文件 `标题-放映版.html`（不含编辑面板与草稿，直接发给观众）。
- **本地离线动效组件与图集（V4.5–V4.7.4）**：新建 Anchor 工程自带 7 个 Canvas 场景组件（`dad-components.js`）与 2 个 DOM 动效组件（`dad-cues.js`：含 `charge` 蓄力震动、曲线图调参、进度联动），支持在工作台「动效图集（`#motion`）」或 `motion-components/index.html` 实时试播调参、通过 `M` 面板「本页动效」原位编辑或从图集插入，命令行用 `node scripts/components.mjs --brief` 检索。
- **讲解停留持续运动与声明冲突门禁**：支持为讲解停顿阶段配置持续运行场景（`hold.js` 模式），配套 `node scripts/check_hold.mjs` 在真实放映时钟下三帧验收；`verify_deck.py` 新增 `motion.declarationIssues` 自动拦截无效声明及数字联动/逐字冲突。
- **统一共享工作台接入（`http://127.0.0.1:8765/#new` & `#motion`）**：在 `PPT-Art-Director` 启动的统一工作台可新建动态/静态 HTML、直接「打开已有 HTML」、在「动效图集」预览场景组件与 10 款文字动效 12 帧样张，或在「在线灵感 / 学习记录」独立学习外部视频与 MotionHarness（制作流程不调用 MotionHarness）。
- **Antigravity 原生协作链路**：看图复核走 `read_file`，定制主视觉与配图直接调用内置 `image-generator`（Nano Banana）并落盘到演示目录 `assets/images/`，双击 `index.html` 或单文件放映版均可断网播放。

## 升级、体检与卸载

在主仓库 `{{SUITE_ROOT}}\Deck-Art-Director` 执行：

```powershell
# 同时安装或升级 Codex Skill 版与 Antigravity Plugin 版
python -X utf8 scripts/install_skill.py upgrade --target all

# 仅升级 Antigravity Plugin 版（自动清理旧散装 ~/.gemini/config/skills/deck-art-director）
python -X utf8 scripts/install_skill.py upgrade --target antigravity

# 运行双端同步、plugin.json 合规与环境依赖体检
python -X utf8 scripts/install_skill.py doctor --target all

# 仅卸载插件壳（不删除主仓库中的演示工程、动效库与运行时）
python -X utf8 scripts/install_skill.py uninstall --target antigravity
```
