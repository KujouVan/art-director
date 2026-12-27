# PPT Art Director（Antigravity Plugin 版）

本插件是 `PPT Art Director` 的 **Antigravity（Gemini）专属正式插件版**，连接本机共享底座（通过 `skills/ppt-art-director/workbench.json` 登记目录，即 `<仓库目录>\PPT-Art-Director`），与共享图库、字体库、PowerPoint 渲染器及本地网页对比工作台协同运行。

在「我的项目」中打开 PPTX 的项目菜单，选择「动态设计」。默认使用 PowerPoint 原生动画，可切换为静态设计。旧混合项目按原生动画打开，标记需要重选的页面请核对后再保存。

## 核心特点

- **Antigravity 原生生图**：直接调用 Antigravity 内置 `image-generator`（Nano Banana）生成与编辑封面、破型主标、视觉变体和独立透明素材，无需额外 API Key。
- **内置 PPT Master 依赖**：本插件在 `skills/ppt-master/` 内自带完整原样 `ppt-master`（MIT 许可，保留完整归属与 `attribution_guard` 校验），随插件一键启停与卸载。
- **统一后端质量门禁**：产出的封面与 PPTX 通过 `pad_cli.py` 直驱命令登记回本地工作台，自动走 `+mj/+mn`/GDI 真名与 `<a:ea>` 东亚字槽修复、`native` 策略 `<p:timing>` 原生动画硬门禁、宿主机 PowerPoint 实渲染、`visual-review.json` 逐页核验与白名单交付打包。
- **统一双格式共享工作台与动效图集**：在 `http://127.0.0.1:8765/#new` 可从主题、正文、Markdown、TXT、DOCX、PDF 或已有 PPTX 统一新建 **PowerPoint（`.pptx`）** 或 **离线 HTML（`.zip`）** 任务（HTML 默认标准动效，可选表现方式、点击/连播、本地动效参考或直接「打开已有 HTML」）；顶级导航「动效图集（`#motion`）」提供 7 个场景组件与 2 个 DOM 组件（镜头震动/进度联动）、10 款文字动效 12 帧样张，以及独立隔离的「在线灵感 / 学习记录」（支持导入本地 MP4 或手动浏览 MotionHarness 抽 12 帧并复制学习任务给聊天）。聊天交接任务可直接复制粘贴到 Antigravity 完成后回工作台点击「检查并接收」。
- **共享底库、双端互通**：本机风格图库、用户导入的本地字体与 `projects/` / `studio-projects/` 项目目录仅存一份；网页工作台（`http://127.0.0.1:8765/`）提供高清并排对比、审稿灯箱「编辑本页」单页可视化编辑、圈选局部修订、风格/字体管理和交付下载。

## 更新、体检与卸载

在共享底座根目录执行：

```powershell
# 升级/重装 Antigravity 插件
python -X utf8 scripts/install_skill.py upgrade --target antigravity

# 运行插件完整性与环境体检
python -X utf8 scripts/install_skill.py doctor --target antigravity

# 仅卸载本插件（不会删除底座图库、字体和项目档案）
python -X utf8 scripts/install_skill.py uninstall --target antigravity
```
