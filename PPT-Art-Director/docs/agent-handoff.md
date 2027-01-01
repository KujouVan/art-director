# 在不同 Agent 之间交接 HTML 工程

先从项目详情选择「编辑并保存」，按 Ctrl+S，确认改动已经写回。打开「交给 Agent 修改」，核对起始版本，写清修改范围。例如「只改第二页，保留第一页标题和手调动效」。建立任务副本后，选择适合当前宿主的方式。

## 先确认当前工作区

新版首页从右上角「环境」打开「宿主与交接」。经典首页直接点顶栏的环境状态。工作区指向本次改稿的数据目录，插件登记指向该宿主平时使用的程序目录。两者可以不同。环境面板只读，不安装、更新或切换插件。

「复制领取说明」会带上当前程序的脚本和工作区绝对路径。请在能访问这两个目录的本机对话中使用，保留完整命令和返回的 `submitArgs`。即使另一个工作台正在运行，也只会联系指定工作区。工作区离线时需要先重开原窗口。切勿把包含本机路径的领取说明贴到公开渠道。

## 选择交接方式

| 条件 | 在工作台操作 | 如何接收 |
| --- | --- | --- |
| 对话能读写本机文件 | 选「手动交接」并复制修改任务，粘贴到对话里。可以先展开查看将要复制的内容 | 核对副本后点「检查并应用修改」，通过后直接写回 |
| 对话能执行本机 Python 命令 | 选「Skill 领取或派发」，选择实际宿主，复制领取说明到对话 | Agent 交回后，先检查候选稿，查看校样，再决定是否接收 |
| 本机有可用的 Codex CLI | 选择 Codex，确认启动独立任务。模型调用可能消耗额度，登录与权限由宿主管理 | 任务运行结束后自动交回候选，创作者检查和接收 |

复制说明不会占用任务，也不会自动给聊天窗口发消息。WorkBuddy、DSH 和其他宿主提供通用交接，能否执行取决于对话的本机文件与命令权限。无需安装桌面版或添加模型密钥。

手动交接和领取共用同一个任务编号。**选择一种方式交给一位执行者**。文件副本已有改动时无法切换到领取。领取成功后工作台只接受该次领取交回的候选。先前 M1 创建的文件任务仍按手动方式完成。

## 从领取到接收

1. **待领取**　可复制说明。人在不同设备时，任务路径可能无法访问。此功能适用于同一台电脑上能访问同一数据目录的宿主。
2. **已领取**　宿主取得独立工作副本。一个工程同时只允许一个受管领取者。其他工程可继续工作。外部手改仍可保存，保存后旧任务会显示版本冲突。
3. **已交回**　工作台固定本次候选稿，原稿保持原样。可以下载候选 ZIP。只有在信任内容时才打开或运行检查，HTML 可能包含自定义脚本。
4. **检查通过**　工作台在临时副本上运行播放与编辑器检查，生成校样。点击校样可看大图。请核对修改范围、事实、视觉层次和实际动效。技术检查不会给出视觉评分。
5. **接收修改**　工作台核对原稿和候选内容，创建恢复点并写入新版本。可以交给下一个宿主继续。项目保留「待复核」标记，用户接收不会沿用旧稿的评分。重复接收同一候选只返回原接收记录。

## 出现中断时

| 现象 | 处理方法 |
| --- | --- |
| 原稿已变化 | 保留任务副本，已交回时可下载候选 ZIP。结束旧任务，从最新稿另建任务，有选择地迁入旧改动 |
| 领取已超时 | 有效期为两小时。先确认原执行者停止，核对并保留已有改动，再结束任务并重新建立。不能自动抢占 |
| 工作台重启 | 外部宿主可在有效期内从原领取环境继续。独立后台任务若未交回会提示中断，工作台不会自动重发 |
| 技术检查失败 | 查看错误、下载候选，检查素材和本机浏览器。环境问题修复后可重新检查。需要改文件时结束任务并另建，保留已有工作 |
| 已结束或撤销 | 该任务失去交回权限，副本保留在本机。结束任务不保证外部程序同时退出，请到原宿主核实 |
| 不能领取或无法访问本机凭证 | 先核对应用与插件是否已升级并重启。没有命令权限时，使用手动文件交接。已领取的任务先确认原执行者停止并结束旧任务 |

每次领取、交回和检查都需要额外磁盘空间。工作目录和候选在 `studio-projects/<工程编号>/tasks/<任务编号>/` 内，不会打入正式交付 ZIP。请备份整个工程。应用层授权无法阻止其他具备本机文件权限的软件直接修改磁盘文件。

## Skill 与命令行

在仓库根目录的 PowerShell 中，可以先查能力和项目。老命令 `html-projects`、`html-checkout` 和 PPTX 命令的输出格式沿用原约定。

```powershell
$cli = 'PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py'
python -X utf8 $cli capabilities
python -X utf8 $cli html-projects
```

下面的最小示例从已有的 HTML 工程建立任务。把工作台的编号填到提示里。领取者只修改 `result.path` 所指说明文件旁的 `deck/`。不要直接改 `published/` 或首轮制作目录。

```powershell
$project = Read-Host '请输入工程编号'
$open = python -X utf8 $cli project-open $project | ConvertFrom-Json
if (!$open.ok -or !$open.result.base) { throw '请检查是否为已完成的 HTML 工程' }
$base = $open.result.base
$job = python -X utf8 $cli task-create $project --base $base --scope '只调整第二页' | ConvertFrom-Json
if (!$job.ok) { throw $job.error.message }
$task = $job.result.id
python -X utf8 $cli task-status $project $task
```

如需在另一个对话领取，在工作台打开「查看修改任务」，复制领取说明即可。下方示例适合在同一个 PowerShell 窗口调试。按实际宿主替换 `other`。

```powershell
$claim = python -X utf8 $cli task-claim $project $task --base $base --host other | ConvertFrom-Json
if (!$claim.ok) { throw $claim.error.message }
Get-Content -Encoding UTF8 -LiteralPath $claim.result.path
```

完成修改并保存副本后再交回。交回不会写入当前稿。

```powershell
$send = $claim.result.submitArgs
python -X utf8 $cli @send --summary '已调整第二页，请复核'
```

要连接已打开的桌面工作台，在仓库根目录运行下列命令。使用同一程序附带的脚本，避免旧插件不认识新参数。

```powershell
$cli = 'PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py'
$workspace = (Resolve-Path -LiteralPath 'M4-Workspace').Path
python -X utf8 $cli capabilities --workspace $workspace
```

下表命令可选 `--workspace <数据目录绝对路径>`。指定后只连接该目录已登记且仍在运行的实例，不使用终端继承的 `PAD_DATA`、`PAD_PORT` 或默认端口启动服务。每次调用都核对程序目录、数据目录和实例。连接期间切换实例返回 `WORKSPACE_CHANGED`，原任务仍需重新核对。未带该参数时保留原有启动行为。

## 接口约定

新命令与工作台使用本机 `POST /api/studio/handoff`。请求带 `protocol=1`、`operationId` 和 `op`。操作编号为 1 至 80 位英文字母、数字、下划线或连字符。成功和业务失败均返回一份 JSON，读取 `ok`、`result` 或 `error.code` 与 `error.message`。命令行的业务失败退出码为 2。启动诊断走标准错误。

| 命令 | 对应操作 | 说明 |
| --- | --- | --- |
| `capabilities` | `capabilities` | 检查 CLI、宿主登记和可用交接方式。`null` 表示未验证。看图、生图与登录状态需要实际宿主确认 |
| `project-create` | `project.create` | 传 `--title` 和 `--text` 或 `--text-file`，默认本机快速排版。`--method chat` 沿用原提案和选封面流程。返回编号后查询进度 |
| `project-open` | `project.open` | 传工作台工程编号。已完成的 HTML 返回 `revision` 和完整 `base`，后者用于核对文件与素材 |
| `task-create` | `task.create` | 传工程编号、`--base`、`--scope` |
| `task-status` | `task.status` | 传工程编号与任务编号，下列命令也使用这两个位置参数 |
| `task-claim` | `task.claim` | 传 `--base` 及 `--host`，可选 `codex`、`antigravity`、`workbuddy`、`dsh`、`other` |
| `task-submit` | `task.submit` | 使用领取结果的 `submitArgs`，或传 `--claim` 加领取操作编号。`--summary` 可附改动与待复核项 |
| `task-dispatch` | `task.dispatch` | 传 `--base` 和 `--confirm`，仅适用于独立 Codex 任务 |
| `review-check`、`review-accept` | `review.check`、`review.accept` | 传 `--candidate` 加交回结果的候选编号，以及 `--confirm`。运行检查与接收各自需要创作者确认 |
| `task-cancel` | `task.cancel` | 传 `--confirm` 终止接收，不删除任务资料 |

同一创建、领取或派发操作重试时，使用同一个 `--request-id`，不确定是否成功时先查状态。领取时 CLI 在当前用户的 `~/.art-director/claims/` 下保存本机凭证，工程记录只存凭证摘要。**不要复制凭证文件给 Agent 或其他人**。交回须使用同一系统用户、数据目录和领取编号。遇到 `TASK_BUSY`、`LEASE_EXPIRED`、`TASK_CLOSED` 或 `REVISION_CONFLICT` 应核对现有任务，不能循环重试。`PROTOCOL_MISMATCH` 表示需要更新并重启工作台。
