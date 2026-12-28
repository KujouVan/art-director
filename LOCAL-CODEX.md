# Art Director 交接给本地 Codex

更新于 2026-12-28。这份文件供在 Windows 上继续开发的人和 Agent 阅读。当前交接包的工作起点是 `art-director/`。如用户已经有本地源仓库和个人素材库，先把它们视作对照来源。首次检查不修改现用版，不预先登记插件。

## 先做哪一步

1. 从本文件所在目录运行 `python -B -X utf8 check.py`。首次解压应通过。若这份代码已开始开发，先解释与清单的差异，保留所有本地修改。
2. 核对用户给出的原仓库目录。可运行 `python -B -X utf8 check.py --compare "D:\你的仓库"`。检查程序、设计记录、资源入口三项结果。有 Git 时再看分支、提交、已跟踪文件的本地差异和必要的新增源码。此检查覆盖 60 个已知路径，不能代替完整差异评审。旧版工作台和注册配置保持原状。
3. 阅读下文的决策和 [M3 工作单](M3.md)。先在独立副本用公开样本复测，见 [Windows 复测](WINDOWS.md)。首次检查只需要 Python 标准库。安装依赖可能需要联网。不同目录不要同时写同一数据根。
4. 用户指定了私库时，按其允许的范围盘点。`inventory.py` 仅做汇总，不自动遍历磁盘。不把私人图片、字体、项目、凭证、私库绝对路径或清单原文贴到对话或提交进 Git。未提供路径时可先在公开副本上完成检查，再向用户索取确实缺少的目录位置。无需他重述产品选择。
5. 首次接手先报告三件事。当前代码和已安装版的差异，哪些数据必须保护，M3 的最小改动与复测方法。若本次只要求盘点，到这里交回结果。用户已要求开始实施时，先说明将改哪些文件，继续在独立工作副本推进，保留原库和旧版本作为退路。

## 当前交付点

| 项目 | 已知状态 |
| --- | --- |
| 主仓 | `KujouVan/art-director`，本次开发以 `8169e82f8e303260f9d30b03e37eb0d4084d1609` 为基线。不要用 GitHub 最新版替换此快照 |
| 交接版本 | 云端本地分支 `feat/skill-host-handoff`，头提交 `711137bd1c70274484230a1e00d082c010ca744d`。代码最后一笔 `b680505`，最后一笔提交只更新验收文档。此源码快照另打包在 GitHub 的 handoff-m2 下载分支，main 保持原样 |
| 变更 | 从基线起 11 个提交，54 个文件，其中 43 个程序及随附说明和 11 个设计文件。见 [提交](records/commits.txt)、[逐文件统计](records/changes.txt) |
| 版本辨认 | 工作台 `VERSION` 仍为 `0.4.0`。不能只看版本号。M2 新增 `HANDOFF_PROTOCOL = 1`，以实际文件、插件登记路径和能力返回共同核对 |
| 另一个仓库 | `KujouVan/art-director-dsh` 的参考版本 `d64ff0a`。有独立的安装和路径约定。此次没有修改、打包 DSH 源码或验证其宿主。见 [差异表](art-director/docs/CURRENT_STATE.md) |
| 交接范围 | 源码快照包含公开示例、仓库原有第三方组件及许可。未打包私人美术资源、本机工程、宿主配置、凭证、Python/Node 运行时或 Windows EXE |

`art-director/` 是已含 M1、M2 和完整设计文档的干净快照，未带 `.git`。不要重复打补丁。需要原提交历史时按 [Git 接手办法](GIT.md) 在新目录恢复。用户的主仓库如有额外改动，逐项保留并合入独立分支。不得用本包整目录覆盖，也不要对旧仓库执行清空、强制还原或自动推送。

## 已定的产品决策

- **长期保留纯 Skill。** 已有 Web 工作台、浏览器编辑器、排版和视觉流程是产品基础。Windows 桌面窗口可选，两种入口共用创作、存储、资源、验收和导出。不要求安装 EXE 才能用 Skill。
- **继续用现有 Python 本机服务和前端。** 默认回环访问，复用 React 首页、经典处理器和已有 UI。窗口、安装和运行环境管理以后再接。首版不另建公网服务，也不预设 Express、Electron、WebView2 或 SQLite 必须采用。
- **创作以本机 Agent 和现有 Skill 为主。** 沿用分镜、风格、封面确认、验收和局部改稿。没有 Agent 仍可使用本地快速排版、手改和放映。首版不接模型厂商 API，不收模型密钥。MCP 可后置。
- **保存更新当前稿。** 受管 HTML 按 Ctrl+S 写回，Ctrl+Shift+S 另存。下载副本不能清除原稿的未保存状态。默认可编辑，继续支持工作台和 HTML 导出独立放映版。放映版移除作者工具，不能保证防复制。历史作品保留随稿运行时，升级用副本。
- **跨 Agent 串行接力。** 同一工程只允许一位受管领取者，其他工程可并行。支持手动复制和本机领取。Codex CLI 的独立任务需明确确认，可能消耗额度，不能冒充已发到当前聊天。WorkBuddy 等按实际文件和命令权限处理。自动组队、同时写同一份稿与自动合并暂不进入首版。
- **用户掌握接收权。** 受管任务的技术检查、查看校样、接收、视觉复核有独立状态。手动文件交接仍是「检查并应用修改」。不让过期任务覆盖手改。结束任务撤销交回权，不能保证外部进程已停止。
- **素材保留原位。** 只登记外部目录，私库、手工标签、许可和项目归用户。已确认可用的资源才按需装入工程。检查原生 PPTX 回归，保留 DSH 独立适配的可能。

## 哪些已经实现

| 阶段 | 可以依赖的源码行为 | 仍需验证 |
| --- | --- | --- |
| M0 | 保存了两仓基线、测试环境和旧问题的复现记录 | Windows 原始环境 |
| M1 | 实例归属保护、HTML 编辑与覆盖保存、快照恢复、任务副本、旧稿保护。见[使用指南](art-director/PPT-Art-Director/docs/project-saving.md) | Windows 文件锁、目录联接、双击 HTML 的真实文件选择器。恢复点为完整副本，有空间成本 |
| M2 | 两个插件入口共享协议，候选稿隔离，技术检查和接收分开。领取有效期两小时。见[命令和状态](art-director/PPT-Art-Director/docs/agent-handoff.md) | Linux 两个已安装插件脚本双向交接通过。改字用脚本，独立派发用替身。真实模型、登录、宿主权限、Windows 和 Office 尚待验收 |
| M3 | 下一步做多目录资源查询。旧版已有字体、风格、参考与动效能力 | 未实施统一多来源挂载，先核实真实库的组织方式和权限 |
| M4 / M5 | 规划可选桌面工作台，再做安装版和便携版 | 尚未制作 EXE，技术选型需要实机验证 |

## 阅读优先级和代码地图

1. [设计总览](art-director/docs/README.md)、[PRD](art-director/docs/PRD.md)、[架构第 6 节](art-director/docs/ARCHITECTURE.md)、[路线图](art-director/docs/ROADMAP.md)。[验收记录第 6、7 节](art-director/docs/ACCEPTANCE.md)优先于早期基线和旧版 TEST-REPORT。架构中的 `asset.search` 等为设计目标，现有协议以实现为准。
2. [术语](art-director/CONTEXT.md)、[迁移](art-director/docs/MIGRATION.md)、[双发行](art-director/docs/adr/0001-shared-core.md)、[版本](art-director/docs/adr/0002-revisions.md)、[宿主交接](art-director/docs/adr/0003-agent-handoff.md)。[图文阅读版](guides/Design.html)可离线查看。
3. 在 `PPT-Art-Director/` 内，`app.py` 管服务和数据根，`art_studio.py` 管制作与工作台，`scripts/deck_edits.py` 管当前稿、保存和恢复，`scripts/agent_tasks.py` 与 `scripts/handoff.py` 管领取与接收。`skills/ppt-art-director/scripts/pad_cli.py` 是命令入口。
4. `PPT-Art-Director/web/studio-handoff.js` 复用于新旧界面。`frontend/src/bridge.ts` 连到既有工作台。`Deck-Art-Director/runtime/` 下的 `html-deck-editor.js`、`motion-studio.js`、`standalone-export.js` 分别涉及手改、动效和放映版。改动后要复测两种入口以及旧稿。

## 请保留的协作习惯

用中文沟通，先说这一步的目标，按小步完成和验证。已有仓库经过长期打磨，先读实现与测试。首次正式改动之前告知用户。把已实测、模拟、待实测分开。不要把未验证的宿主、未检查的字体授权或未执行的 Windows 用例标为通过。
