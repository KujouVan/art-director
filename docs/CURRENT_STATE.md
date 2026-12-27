# Art Director 现状审计

**基线日期 2026-12-27 · 范围为两个公开仓库的固定提交。** 本文区分源码行为、本次复测结果和历史记录。后续目标见 [PRD](PRD.md)，本次没有更改软件行为。

**结论**　两个版本已经共用大部分制作能力。桌面化前最值得解决的事情，是让编辑器、工作台和下一位 Agent 打开同一份最新稿。其次是让两种发行方式找到同一批资源，同时避免争用服务和任务。现有工作台、运行时和 PPTX 制作链均可保留。

## 1. 审计边界

| 仓库 | 固定提交 | 跟踪文件 | 用途 |
| --- | --- | ---: | --- |
| [art-director](https://github.com/KujouVan/art-director/tree/8169e82f8e303260f9d30b03e37eb0d4084d1609) | `8169e82` | 13,986 | 主线、Codex、Antigravity、工作台和两个制作模块 |
| [art-director-dsh](https://github.com/KujouVan/art-director-dsh/tree/d64ff0a1431987f573f0fc9395f27ceaecad0f64) | `d64ff0a` | 13,992 | DeepSeek Harness 安装、指引、环境判断及兼容差异 |

对两个提交递归枚举 Git 树，比较同路径文件的模式及对象标识。13,889 条完全相同，97 条有差异。把 CRLF 统一为 LF 后，76 条内容相同，余下 21 条内容有差异。DSH 另有 6 个独有文件，主线独有文件为 0。文件数包括示例、构建产物及依赖，仅主线的 `PPT-Art-Director/vendor/` 就占 13,025 个文件。不能由总数推断自研规模。

检查覆盖安装、入口、持久化、两条生成流程、宿主指令、资源发现、编辑和发布、测试及发行声明。第三方依赖按集成点与署名核对，未逐行审计其内部实现。用户的私有字体、参考图、视频、项目档案和宿主配置没有进入样本。历史文档中的本机资产数量、验收和截图不能代替本次复测。

## 2. 现有功能与维护边界

以下源码链接固定到审计提交。路径中的 PPT 目录同时承载两种格式的工作台。

| 领域 | 实际行为与证据 | 迁移时保留 |
| --- | --- | --- |
| 初始化 | [根安装器](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/install.py) 默认只导入公开示例字体、按指纹初始化三份预览。传 `codex`、`antigravity`、`all` 才注册宿主 | 无宿主也能初始化，跳过已有预览与改过的示例，升级前识别本地改动 |
| 工作台 | [React 桥接层](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/frontend/src/bridge.ts) 订阅 [项目数据](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/web/portfolio.js)。新建、图集和详情仍复用原有 DOM 与处理器。[前端说明](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/frontend/README.md) 记载预编译资源和经典视图 | 主题、搜索、星标、动态封面、旧视图和表单。直接搬走 React 目录会漏掉功能 |
| 本地服务 | [app.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/app.py#L972-L1038) 通过回环 HTTP 提供界面、工作台状态和 PPTX 接口，`/api/studio/` 转交 [art_studio.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L979-L1029)。启动时恢复部分中断状态 | 已有接口及 Host、Origin、文件范围、大小检查。无须为桌面化改用 Express |
| 统一新建 | [create](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L486-L606) 接受 `quick/chat/codex`。HTML 默认动态、手动翻页，显式选择才静态。[快速排版](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/scripts/studio_draft.py) 使用已有内容，能提取 DOCX、文本型 PDF 等 | 无 Agent 可排已有内容。只有主题时提示 AI 路径。复杂图表、扫描 PDF 有明确限制 |
| 设计与交接 | [Deck Skill](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/skills/deck-art-director/SKILL.md#L28-L38) 规定分镜、提案、选封面、正式制作、复核和保留局部手调值。工作台持有状态，Agent 在任务目录工作 | 直接聊天与工作台两种方式，真实看图、保留手改、用户选封面 |
| HTML 创作 | [脚手架](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/scripts/scaffold_deck.py#L228-L287) 复制运行时。[深海声呐](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/decks/deep-sonar/index.html) 同时使用通用动效、`assets/hold.js` 与 `assets/sonar.js` | 可编辑 HTML 与独立图片、自定义 CSS、JS、Canvas。保留 Anchor Deck、GSAP、步进、转场及讲解停留行为 |
| 编辑与发布 | [编辑器](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/runtime/html-deck-editor.js#L8500-L8565) 支持文件选择器、句柄复用和下载。[放映版打包](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/runtime/standalone-export.js#L287-L305) 去除编辑控件并内嵌资源 | E 排版、M 动效、共享撤销与重做、草稿、批注、可编辑工程和单文件放映版 |
| 验收 | [verify_deck.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/scripts/verify_deck.py) 调 Node 驱动浏览器，核对交互、画面、回拖、播放与动效。[工作台接收](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L796-L892) 另查分镜样本和非快速稿的复核记录 | 技术检查与美术判断分别记录。截图存在不等于已看图 |
| PPTX | [app.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/app.py#L369-L434) 保存原稿、做摘要与 PPT Master 导入、PowerPoint 渲染。[版本切换](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/app.py#L487-L560) 校验文件和复核记录，另有 [单页编辑](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/scripts/slide_editor.py)、[动态设计](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/motion.py) 和 [质量轮次](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/scripts/quality_rounds.py) | 原稿、原生与静态策略、旧混合稿保护、封面确认、字体修复、未选页保护、保优回退及干净交付包 |
| 资源 | [list_assets.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/scripts/list_assets.py) 从相邻 PPT 目录查风格包、样式、字体目录和上游模板。[字体管理](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/pad_fonts.py) 与 [预览缓存](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/scripts/project_previews.py) 已有实现 | 保留来源、字形覆盖、手工标签、样张和现有目录。补任意多根挂载与跨入口统一查询 |
| 宿主 | [pad_cli.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py) 已控制 PPT 工作台。[后台执行](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L895-L936) 运行独立 Codex CLI 任务。[双宿主契约](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/docs/dual-host-contract-v0.3.md) 规定安装位置与职责 | 继续允许复制任务。`pad_cli.py` 中的 `deck` 整稿阶段不能直接等同于 HTML Deck 模块 |

## 3. 一份稿件今天如何流转

### 工作台 HTML

1. 新建得到 `studio-projects/w-…/`。`record.json` 保存工作台状态，`work/brief.json` 给执行者。`prepare` 建立 `work/deck/`，旁边可有 `task.md`、`style-context.json` 和参考抽帧。
2. 快速排版走 `draft`。聊天或后台 AI 的 HTML 先走 `concept`，交 `plan.md` 和封面，确认后进入 `author`。聊天模式显示 `waiting`，后台模式执行独立任务。
3. 接收时从 `work/deck/` 复制许可范围内的文件到 `verify-…/deck/`，生成校样，验证通过后将该副本改名为 `published/`。工作台的 `ready` 卡片、放映与 ZIP 使用这一份。
4. [预览服务](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L196-L284) 运行在独立端口，只提供指定范围的读取。编辑器保存到浏览器选择的位置或下载文件。当前工作台没有把这些修改登记为新修订的步骤。

**复现结果**　在临时两页工程中，通过 HTTP 预览打开 E 编辑器，使用文本控件将“第一节”改为“接力验收 QA 277”。编辑器标记有未保存修改。先导出放映版，再模拟浏览器没有文件选择器并按 Ctrl+S。

| 检查位置 | 实测结果 |
| --- | --- |
| 放映版和下载的可编辑 HTML | 两者均显示新标题。放映版移除编辑工具，可编辑 HTML 保留编辑器引用 |
| 编辑器的未保存状态 | `editor.hasUnsavedChanges()` 从 `true` 变为 `false` |
| `published/index.html` 和 `work/deck/index.html` | 两处内容摘要均未改变 |
| 全新浏览器会话重新打开放映入口，再取工作台 ZIP | 重开后仍显示“第一节”，重新获取的 ZIP 入口与磁盘旧稿逐字节相同 |

这说明下载副本后，编辑器可能已清除未保存提示，下一位从工程目录接手的人却看不到手改。上述结果仅对应无选择器时的回退分支。浏览器已拿到原文件写权限时可以写入选中的文件，这条路径仍需实机验证。

**清单差异**　同一份样稿的 `work/deck/` 有 `deck.json`，`published/` 与工作台下载的 ZIP 均无此文件。[交付筛选](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L209-L229) 只列举入口、运行时和素材。[示例清单](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/decks/deep-sonar/deck.json) 使用相对入口，脚手架清单还可能包含本机绝对路径和提取记录。新版读取逻辑要兼容这两种写法及无清单工程，不能把内部清单直接放进交付包。

### 直聊工程和 PPTX

- 直聊可直接制作目录工程。`existing()` 按目录名生成 `d-…` 标识并只读发现，改名后标识可能变化。`PAD_DATA` 与程序目录分离时，示例搜索路径也随之变化。
- PPTX 快速稿或聊天初稿在 `work/draft.pptx`，接收后形成 `input.pptx`。进入重设计后关联独立的 `projects/<id>/project.json`，已有 PPTX 原稿直接走该流程。[导入分流](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L996-L1009) 会复用已有重设计项目。
- HTML 的 [大改备份约定](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/skills/deck-art-director/SKILL.md#L68) 仅覆盖入口文件。编辑器的会话撤销、草稿恢复和 PPTX 的持久历史各有不同范围，未发现等价的 HTML 整工程强制回滚机制。

## 4. DSH 差异及复用价值

DSH 独有三份根脚本、Deck 与 PPT 两份 DSH Skill 和 PPT 的宿主集成说明。21 个同路径内容差异涉及配置、README、安装器、路径解析、服务启动、任务文案、前端交接和测试。优先按行为移植并补契约测试，整库覆盖会同时带入换行噪声与不同的默认路径。

| 发现 | 两端差异 | 产品化建议 |
| --- | --- | --- |
| 安装与检测 | [DSH 安装脚本](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/install-dsh.ps1) 检查 Node 22、WebSocket，注册三套技能。主线 [install.py](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/install.py) 的 `all` 仅指 Codex 与 Antigravity | 保留原命令含义。新增 DSH 需显式选中，不能自动重定向已登记宿主 |
| 端口归属 | 主线 [pad_cli.main](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py#L331-L338) 传入 `args.reclaim or True`。[打开工作台](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/skills/ppt-art-director/scripts/open_workbench.py#L52-L74) 在部分目录冲突下会强制结束监听者。DSH [CLI](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py#L332-L341) 尊重显式参数，[打开入口](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/PPT-Art-Director/skills/ppt-art-director/scripts/open_workbench.py#L52-L70) 默认提示冲突 | 任何新版入口默认保留现有进程。区分代码目录与数据目录，不能仅凭端口推断进程所有权。本次未触发终止操作 |
| 路径 | [DSH 资源查询](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/Deck-Art-Director/scripts/list_assets.py) 和脚手架支持 `PAD_ROOT`。[PPT Master 搜索](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/PPT-Art-Director/app.py#L14-L29) 增加了候选目录并调整优先级 | 对已登记宿主保持选择可解释。`PAD_ROOT` 指程序定位，不能直接替代用户数据根 `PAD_DATA` |
| 模型差异 | [DSH 任务](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/PPT-Art-Director/art_studio.py#L610-L677) 区分看图、生图和纯文本会话，要求交出实际校样再记录反馈 | 整理成宿主能力提示。未配置视觉能力时进入待人工复核，保留现有验收要求 |

## 5. 桌面化前需要解决的风险

| 优先顺序 | 证据和影响 | 验证目标 |
| --- | --- | --- |
| 1 | 预览为独立只读源，`published/` 与 `work/deck/` 已分开。保存、接力和通过验收是三个动作 | 编辑器保存后重新打开、命令行读稿和新任务基线一致。禁止把预览页升级为通用文件管理器 |
| 2 | [工作台](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L169-L194) 靠进程内 `ACTIVE` 判断中断，[PPT 锁](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/app.py#L30-L45) 也在进程内。两个进程若处理同一数据目录，可能误判对方任务 | 先解决实例身份和单写入者，再开放多入口。不能把进程内锁当跨进程保护 |
| 3 | [启动检查](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/scripts/check_environment.py) 会把缺 Office 视为启动错误，`start.ps1` 遵守该检查。直接运行 `app.py` 则能独立处理 HTML | 缺 PowerPoint 只限制依赖 Office 的能力。测试 HTML 和 PPTX 快速初稿 |
| 4 | [脚本执行](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/art_studio.py#L474-L485) 用 `sys.executable`，主服务在程序目录写 `.server.pid`。预览及验收另需 Node 和浏览器 | 打包后逐项验证子进程、只读安装目录、PID 与日志位置。不能依赖用户 PATH 恰好装了 Python |
| 5 | 样式、字体、Deck 脚本、安装器读取目录的规则不同。预览缓存主要按入口文件时间判断新旧 | 统一资源解析。只换图片或脚本也应让对应预览失效 |
| 6 | [在线字体声明](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/runtime/FONT-LICENSES.md) 提示主动选用在线字体可能保留远程链接。[打包器](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/Deck-Art-Director/runtime/standalone-export.js) 对外嵌页面和模块脚本有限制 | 断网检查要包含字体、媒体和自写脚本。动态构造的外部依赖无法靠静态扫描完全排除 |
| 7 | 仓库中有 [子目录的工作流](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/.github/workflows/tests.yml)，本次主仓库树没有根级 `.github/workflows/` | 不能把该文件当作已在统一根仓库自动运行的 CI。发布前从正确目录验证真实触发和产物 |

## 6. 本次实测

**测试条件**　从固定提交导出独立副本，使用临时主目录和项目目录。Linux、Python 3.12.14、Node 24.22.3、Chromium 156。未在真实用户目录装插件，未向模型发送任务。历史 [PPT 测试报告](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/PPT-Art-Director/TEST-REPORT.md) 只能作为回归线索。

| 检查项 | 观察结果 |
| --- | --- |
| 主线 Python 单测 | PPT 109 项中通过 106，跳过 3。Deck 在空副本首次运行时字体就绪检查失败，按文档运行默认 `install.py` 后 16 项全部通过 |
| DSH Python 单测 | 默认初始化后 PPT 111 项中通过 108，跳过 3。Deck 17 项通过。两套测试大量重合，不能相加当独立覆盖数 |
| Windows 跳过项 | 两个字库文件占用与替换重试测试、一个 Windows 子进程树退出测试。两个仓库同样跳过 |
| 主线脚本 | 前端 `model.test.mjs` 三项通过，`tempo.mjs` 与 `transitions.mjs` 通过。转场脚本用 HTTP，在内存中替换测试页面，包含 E/M、回拖与减少动态 |
| 主线工作台 UI | `frontend/tests/workbench.py` 通过。运行了双主题无障碍扫描、PPTX 策略控件、删除保护与回收、两种格式立项、轮播键盘操作、窄屏、图集主题、失败重试及经典视图回退。使用临时项目，真实调用立项和回收接口，制作与部分列表、图集响应由测试替身提供 |
| 三个公开示例 | 逐一运行动态手动模式。深海声呐 3 页、树荫下的一公里 3 页、闭馆前的九十分钟 2 页。三者报告均为 `ok=true`，编辑器能开合，控制台错误列表为空。分别抽第 1 页开场和 1→2 转场，均可重复回拖 |
| 临时工作台 | 用相同的两段中文分别生成两页 PPTX 快速初稿和两页 HTML 快速稿，均进入 `ready`。PPTX 以文件解析核对页数。聊天 HTML 在 `concept/waiting` 生成任务资料并等待接力。未启用后台 Agent |
| 预览、保存与交付 | 在上述 HTML 样稿验证工作台、独立预览源、ZIP 内容、已应用标题的单文件导出和 Ctrl+S 下载回退。文件选择器不可用由测试主动模拟。用全新会话和重新下载的 ZIP 复核旧标题 |
| 独立放映复测 | 在断网的全新浏览器上下文中用 `set_content` 直接载入该两页放映版的文件内容。新标题存在，E/M 和外部脚本引用均已移除，按向右方向键可到第二页，未观察到外部请求或脚本异常。此测试不覆盖文件路径和操作系统授权 |
| 未完成 | `history.mjs` 的直接文件导航被本机 Chromium 策略以 `ERR_BLOCKED_BY_ADMINISTRATOR` 拒绝。HTTP 结果不能替代双击、正式 `publish.mjs` 全程和真实文件授权。未运行 Windows 安装卸载、COM、原生动画实机回放、真实 Agent 调用或私库回归 |

### 最小复测步骤

在独立副本、依赖已经就绪的情况下，从每份仓库根目录运行。默认初始化会写入该副本的字体库和预览缓存。复测所需依赖可查 [主仓库说明](https://github.com/KujouVan/art-director/blob/8169e82f8e303260f9d30b03e37eb0d4084d1609/README.md) 与 [DSH 说明](https://github.com/KujouVan/art-director-dsh/blob/d64ff0a1431987f573f0fc9395f27ceaecad0f64/README.md)。

```powershell
python -B -X utf8 install.py
Push-Location PPT-Art-Director
python -B -X utf8 -m unittest discover -s tests -v
Pop-Location
Push-Location Deck-Art-Director
python -B -X utf8 -m unittest discover -s tests -v
Pop-Location
```

主线的附加检查使用 Node 24。工作台的 UI 测试用到锁定版本的 `playwright-core` 和 `axe-core`。本次在隔离目录只安装这两个测试依赖，将 `AD_BROWSER` 设为 `chromium` 并使用系统 Chromium。下列 Windows 命令按仓库默认流程安装依赖，UI 测试默认使用已安装的 Edge。Deck 脚本可另设 `DECK_BROWSER_PATH` 指定浏览器，验收输出写在示例目录以外。

```powershell
Push-Location PPT-Art-Director/frontend
npm.cmd ci
node --experimental-strip-types --test --test-isolation=none tests/model.test.mjs
python -B -X utf8 tests/workbench.py
Pop-Location
Push-Location Deck-Art-Director
node tests/tempo.mjs
node tests/transitions.mjs
foreach ($slug in @('deep-sonar', 'city-shade', 'quiet-hours')) {
    python -B -X utf8 scripts/verify_deck.py "decks/$slug" --out ".tmp/audit/$slug" --motion-policy dynamic --playback manual --segment 1:0 --transition 1:2 --frames 5
}
Pop-Location
```

保存问题的人工复测可使用两段以独立一行 `---` 分隔的正文。快速创建 HTML，记录两份入口摘要，进入 E 修改标题，分别导出放映版和在无文件选择器条件下保存。检查下载内容和未保存标记，再从新会话重开并核对两份摘要与最新 ZIP。浏览器私有草稿可能恢复编辑内容，须用新配置或直接读盘确认。

下一步见 [产品需求](PRD.md) 与 [迁移方案](MIGRATION.md)。
