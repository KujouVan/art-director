# Windows 首轮复测与验收

本页是本机操作清单。随包的 [M1 日志](records/M1-suite.txt)、[M2 日志](records/M2-suite.txt) 和 [验收记录](art-director/docs/ACCEPTANCE.md) 来自 Linux。PowerShell 命令按 Windows 撰写，尚未在 Windows 上执行。首次接手不需要先安装插件或连接模型。

## 1. 只读检查

解压到短路径，如 `D:\AD-Local`，保留目录结构。先在 `AD-Local` 打开 PowerShell。

```powershell
python --version
python -B -X utf8 .\check.py
node --version
git --version
```

校验使用 Python 标准库，不调用项目代码。它核对 `SHA256.json` 记录的文件，忽略额外文件，不负责验证发布者身份。对自己的仓库运行 `check.py --compare` 可参考 [Git 说明](GIT.md)。Git 仅在恢复历史时需要。运行工作台建议使用 Windows 10 或 11、Python 3.10 以上、Node.js 22 以上、Edge 或 Chrome。复现前端测试优先用 Node 24。桌面版 PowerPoint 用于原生渲染，视频抽帧另需 FFmpeg。

## 2. 独立副本与依赖

用新 PowerShell 窗口。以下步骤只在新解压的副本或另一份全新的测试克隆执行。不要在原仓库或原数据目录执行。便于复原时可保留未解压的 ZIP。解压即有源码、预编译界面和公开样本，不包含预装依赖。下载依赖通常需要网络。

在 `AD-Local` 目录执行。下列环境变量只影响当前窗口，退出该窗口即可恢复。先让本次进程使用测试副本，不读取旧工作台的数据目录。

```powershell
Set-Location -LiteralPath .\art-director
$root = (Get-Location).Path
$env:PAD_DATA = Join-Path $root 'PPT-Art-Director'
$env:DAD_ROOT = Join-Path $root 'Deck-Art-Director'
$env:PAD_PPT_MASTER_DIR = Join-Path $root 'PPT-Art-Director\vendor\ppt-master'
$env:PAD_PORT = '18765'
python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw '创建测试环境失败' }
$py = Join-Path $root '.venv\Scripts\python.exe'
& $py -m pip install -r .\PPT-Art-Director\requirements.txt
if ($LASTEXITCODE -ne 0) { throw '依赖未就绪' }
& $py -B -X utf8 .\install.py
if ($LASTEXITCODE -ne 0) { throw '测试副本初始化失败' }
& $py -B -X utf8 .\PPT-Art-Director\scripts\check_environment.py --json
```

无参数的 `install.py` 会在这份副本初始化公开示例字体和预览，不注册宿主。若端口已占用，给本次窗口另选空闲端口。不要结束另一份工作台。先看错误和警告，`ready` 只说明环境检查结果，不证明登录、视觉能力或 Office 可用。

## 3. 从同一窗口复测

以下命令以 `art-director` 为当前目录，沿用上面的 `$py`。Windows 会执行 Linux 跳过的系统相关测试，按本机结果记录，不追求与 Linux 相同的跳过数。

```powershell
Push-Location .\PPT-Art-Director
try {
    & $py -B -X utf8 -m unittest discover -s tests -v
    if ($LASTEXITCODE -ne 0) { throw 'PPT 工作台测试失败' }
} finally { Pop-Location }
Push-Location .\Deck-Art-Director
try {
    & $py -B -X utf8 -m unittest discover -s tests -v
    if ($LASTEXITCODE -ne 0) { throw 'Deck 测试失败' }
} finally { Pop-Location }
```

前端测试需要额外安装锁文件中的依赖。`npm.cmd ci` 会重建当前副本的 `node_modules`。浏览器测试默认找本机 Edge。使用 Chrome 时，将 `AD_BROWSER` 设置为 `chrome`，必要时按本机实际路径设置 `DECK_BROWSER_PATH`。命令在临时目录运行，测试宿主由脚本模拟。

```powershell
Push-Location .\PPT-Art-Director\frontend
try {
    npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw '前端测试依赖安装失败' }
    node --experimental-strip-types --test --test-isolation=none tests/model.test.mjs
    if ($LASTEXITCODE -ne 0) { throw '前端模型测试失败' }
    foreach ($file in @('workbench.py','edit_workbench.py','handoff_workbench.py')) {
        & $py -B -X utf8 "tests/$file"
        if ($LASTEXITCODE -ne 0) { throw "浏览器检查未通过 $file" }
    }
} finally { Pop-Location }
Push-Location .\Deck-Art-Director
try {
    node tests/history.mjs --http
    if ($LASTEXITCODE -ne 0) { throw 'HTTP 编辑历史测试失败' }
    node tests/transitions.mjs
    if ($LASTEXITCODE -ne 0) { throw '转场测试失败' }
    node tests/tempo.mjs
    if ($LASTEXITCODE -ne 0) { throw '节奏测试失败' }
} finally { Pop-Location }
```

手工打开工作台时，从同一窗口的 `art-director` 目录运行 `& $py -B -X utf8 .\PPT-Art-Director\app.py`。使用启动日志显示的回环地址，示例为 `http://127.0.0.1:18765/`。结束本次测试用 Ctrl+C 关闭自己启动的进程。

## 4. 真机还要做什么

| 用例 | 操作 | 应记录的结果 |
| --- | --- | --- |
| M1 写回 | 在副本快速排两页，E 改首页，M 调延迟，各自应用后 Ctrl+S。关掉窗口再打开，下载工程 ZIP，并试 Ctrl+Shift+S | 管理稿、重开和任务都保留手改。另存不改变原稿身份，历史可恢复 |
| M1 Windows | 使用公开旧稿副本双击 HTML，分别同意、取消和改选另一个保存位置。模拟文件被占用和越界目录联接 | 拒绝授权或写入失败不误报成功。未知链接不扩大权限。完整恢复后变更前版本仍可查 |
| 可编辑与放映 | 在工作台和 HTML 分别导出，用全新浏览器配置断网重放 | 工程保留 E/M。放映版可翻页、重放，不夹带编辑界面、本机路径、未用素材、任务或凭证 |
| M2 真实接力 | 确认用户指定的测试宿主、目录和额度后，使用公开两页测试稿。让 A 领取只改第二页，查看校样并接收，再让 B 查当前稿。重试旧提交 | 列出真实宿主版本、命令与图片权限、接收前后修订。复制不等于成功派发，重试不产生额外版本。独立 Codex 任务需另行确认 |
| M3 资源 | 按 [M3 工作单](M3.md) 先做两个临时来源，后按授权核实本地目录 | 列出规模、首次扫描与增量时间、查询耗时、标签保留和失联恢复。无私库路径进入交付 |
| PPTX | 在装与未装桌面 PowerPoint 的环境分别核对。用匿名样稿检查原生渲染、动画、局部修改和交付 | 缺 Office 时 HTML 仍可用。需真实 PowerPoint 才能认定原生播放通过 |

## 5. 已有记录和补测模板

M1 通过 146 项 Python 测试，M2 通过 164 项，均另有 3 项依赖 Windows 跳过。M2 是升级后的累计复测，两组数字不相加。详见 [M1 空间测量](records/M1-storage.txt)、[M2 安装与升级](records/M2-upgrade.txt)、[双入口接力](records/M2-hostflow.txt) 和 [命令行冷启动与派发替身](records/M2-start.txt)。在中文路径重新解压后的[交接复测日志](records/transfer-suite.txt)也已附上。Linux 上的测试未启用真实模型。

| 日期与版本 | 系统、浏览器、宿主 | 用例 | 真实 / 模拟 | 通过、失败或未测 | 匿名证据、失败原因与下一步 |
| --- | --- | --- | --- | --- | --- |
| 待填 | 待填 | T01–T12 中的编号 | 待填 | 待填 | 待填 |

将包含本机路径的原始日志保存在仅本机可读的位置。分享时先脱敏。交接包内的测试日志来自独立的临时样本。
