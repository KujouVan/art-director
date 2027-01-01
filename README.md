# Art Director

在同一个 Windows 工作台制作可编辑的 PowerPoint 和离线 HTML 演示。可以只用本地排版，也可以选择 Codex 或 Antigravity 协助创作。两个宿主可以独立安装。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/workbench-dark.png">
  <img alt="Art Director 工作台，展示最近项目、放映入口与项目库" src="docs/workbench-light.png">
</picture>

[白黄浅色](docs/workbench-light.png) · [黑蓝深色](docs/workbench-dark.png) · [《深海声呐》三页预览](docs/sonar.png)

**先看演示**　[下载仓库 ZIP](https://github.com/KujouVan/art-director/archive/refs/heads/main.zip)，解压后双击 [深海声呐](Deck-Art-Director/decks/deep-sonar/index.html) 的 `index.html`。第一页校准达到 100% 后，雷达仍会继续扫描。按方向键翻页，按 `P` 重播，按 `E` 改排版，按 `M` 调动画。

| 输出 | 能做什么 | 交付 |
| --- | --- | --- |
| [PPT Art Director](PPT-Art-Director/README.md) | 导入 PPTX、设计封面、排版、配置原生动画、在 PowerPoint 实际渲染并审稿 | 可继续编辑的 PPTX |
| [Deck Art Director](Deck-Art-Director/README.md) | 分步揭示、跨页转场、文字动效、镜头曲线、多对象联动、浏览器编辑和撤销重做 | 可编辑工程，或移除编辑器的单文件 HTML |

## M5 便携试用版

如果拿到的是 `ArtDirector-Portable-win-x64.zip`，完整解压到可写的普通目录后，双击 `Art Director/ArtDirector.exe`。便携版自带 Python、Node 和已编译的桌面窗口。安装在系统中的 Codex 和 Antigravity 插件保留原有绑定。工作台内的「宿主与交接」会生成指向当前目录的领取命令。

升级前结束交接并关闭窗口。把整个 `Data` 复制到尚未启动的新版本，保留旧目录以便回退。详细步骤见[便携版使用说明](desktop/portable-guide.txt)和[构建与验收](desktop/PORTABLE.md)。

## 源码版启动

在 Windows 10 或 11 安装 Python 3.10 以上版本、Node.js 22 以上版本和 Edge 或 Chrome。PowerPoint 渲染、重设计和原生动画验收需要桌面版 Microsoft PowerPoint。视频抽帧另需 FFmpeg。只放映仓库里的 HTML 示例时，用浏览器即可。

用 PowerShell 在仓库根目录运行。若已下载 ZIP，跳过前两行。

```powershell
git clone https://github.com/KujouVan/art-director.git
cd art-director
python -m pip install -r PPT-Art-Director/requirements.txt
python -X utf8 install.py
python -X utf8 PPT-Art-Director/app.py
```

打开[新建演示](http://127.0.0.1:8765/#new)，选择 PPTX 或 HTML。可以从主题、正文、大纲、文档或现有 PPTX 开始。要直接体验，先选本地快速排版。命令行窗口关闭后本地服务停止。

## 使用工作台

- 到[我的项目](http://127.0.0.1:8765/)查看最近作品。点右上角月亮切换黑蓝深色模式，按 `Ctrl+K` 快速打开项目或图集。
- 点 HTML 封面直接放映，点标题查看详情。对可信的本地 HTML，打开项目菜单并选择「生成动态预览」。已有预览时选择「更新动态预览」。
- 在 PPTX 项目菜单打开「动态设计」。默认使用 PowerPoint 原生动画，也可选静态设计。旧混合项目按原生动画打开，遇到需要重选的页面，核对后点「保存策略」。原有成品保留。
- 工作台已附带[编译好的前端](PPT-Art-Director/web/workbench/)。只在修改界面时才需要[前端构建说明](PPT-Art-Director/frontend/README.md)。

## 选择 AI 宿主

默认的 `install.py` 初始化工作台字体和三个内置示例的预览。它会跳过已有预览和改过的示例。需要 AI 创作时，在仓库根目录按需运行下列命令中的一条。

| 使用方式 | 命令 |
| --- | --- |
| 只装 Codex | `python -X utf8 install.py codex` |
| 只装 Antigravity | `python -X utf8 install.py antigravity` |
| 两者都用 | `python -X utf8 install.py all` |

安装后重新加载对应客户端。选择「AI 创作 · 当前聊天」时，将工作台生成的任务复制到相应宿主。按提示确认封面，再在「我的项目」检查并接收。

### 更新已安装的插件

先备份你自行修改的插件文件。在原仓库更新代码后，从仓库根目录运行相应命令。使用 Antigravity 时，以下命令同时更新 PPT 和 HTML 插件。只用 Codex 时改为 `codex`，需要同时更新两端时改为 `all`。

```powershell
python -X utf8 install.py antigravity --upgrade
```

重启工作台，刷新网页并重新加载对应客户端。插件会记录仓库路径，移动仓库后也可用此命令重新登记。

### 检查安装

以下示例检查 Codex。只装 Antigravity 时，将两个命令的 `codex` 改为 `antigravity`。PPT 检查包括桌面 PowerPoint 环境。

```powershell
python -X utf8 PPT-Art-Director/scripts/install_skill.py doctor --target codex
python -X utf8 Deck-Art-Director/scripts/install_skill.py doctor --target codex
```

## 编辑和交付

- 打开 HTML 项目菜单或详情，选择「编辑并保存」。确认工程来源可信后进入编辑器，`Ctrl+S` 写回当前稿，`Ctrl+Shift+S` 另存完整 ZIP。「版本历史」可以恢复以前的内容、素材和运行时。
- 点封面进入普通放映时，保存只下载副本。通过 `decks/` 发现的旧稿，先选「复制到工作台」，原目录保持不变。直接双击 HTML 时仍由浏览器管理文件写入权限。
- [保存或恢复原稿](PPT-Art-Director/docs/project-saving.md)后，选「交给 Agent 修改」。可以复制文件任务，也可让支持本机命令的宿主领取，交回后先看校样再接收。详见[跨宿主交接指南](PPT-Art-Director/docs/agent-handoff.md)。
- 在 E 或 M 面板点「导出成品」，生成单个离线放映文件。从本地打开时，选择当前 HTML 所在的文件夹。放映版移除编辑功能，源码仍可手工修改。
- [动效图集](http://127.0.0.1:8765/#motion) 可调节文字、场景和镜头动作。在线模板学习按需启用。需要持续运动的页面，参考[讲解停留检查](Deck-Art-Director/skills/deck-art-director/image-motion.md#讲解停留)。
- 另外两个示例为[树荫下的一公里](Deck-Art-Director/decks/city-shade/index.html)和[闭馆前的九十分钟](Deck-Art-Director/decks/quiet-hours/index.html)。

## 发行范围

公开版保留工作台、插件规则、放映与编辑代码、动效组件、示例及测试。个人项目、私有参考图库、商用字库、学习原片、账号与机器配置不随包发布。子项目文档中标为本地扩展的案例及依赖这些素材的专项测试需自行准备相应资源。

[PowerPoint 构建工具 PPT Master](PPT-Art-Director/vendor/ppt-master/LICENSE)、[Noto Sans SC](Deck-Art-Director/decks/city-shade/assets/fonts/OFL.txt)、[动效组件署名](Deck-Art-Director/runtime/dad-components.NOTICE.md)、[GSAP](https://gsap.com/standard-license/) 和其他第三方依赖保留各自许可及署名。详见各项目的 `upstream`、`runtime` 和 `vendor` 目录。

需要 DeepSeek Harness 适配时，另见 [art-director-dsh](https://github.com/KujouVan/art-director-dsh)。
