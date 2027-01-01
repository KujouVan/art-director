# Windows x64 便携版

给使用者的步骤见[随包说明](portable-guide.txt)。公开 ZIP 里只有启动器、App 和 Runtime。App 里的 WebView2 加载器依赖本机桌面运行时。HTML 的动态预览和播放验收另需 Edge 或 Chrome。桌面与浏览器复用同一组本地服务与访问检查。

## 开发机构建

1. 使用 Windows x64、Python 3.11 x64、Pillow、Git 和 .NET Framework 4.x 的 64 位 C# 编译器。当前打包清单固定使用 Node 24.21.0 x64 及同目录的 LICENSE。依赖变更时先核对二进制来源、许可和散列。
2. 在仓库根目录执行 `python -B -X utf8 desktop/package_portable.py`。脚本从当前 Git 工作树的受版本管理文件中筛选程序、静态页面和三个样例，另取清单列出的桌面文件。首次构建会下载固定的 Python 嵌入包、WebView2 SDK 和带哈希的 Python wheel。缓存齐备后可离线重建。
3. 检查 `dist/ArtDirector-Portable-win-x64.zip` 和同名 `.sha256`。内部 `App/portable.json` 登记程序与依赖文件的 SHA-256。校验和用于检测文件变化，不能作为签名。请勿直接压缩正在使用的工作目录。

## 状态与回退

程序从 EXE 所在位置定位内置解释器，子进程继承本进程的运行环境。PowerShell 领取说明指定当前目录中的解释器、脚本和 Data。领取记录由原领取用户保留，迁移前需结束正在进行的任务。桌面退出后，带工作区限定的命令会明确失败。

沿用原工作区的 `studio-projects/`、`projects/`、`library/`、`styles/` 和 `.resources/`，全部在 Data 下。桌面偏好保存到 `Data/Settings/view.json`，可读取旧版的 `.m4-view.json`。WebView 缓存和诊断位于 Cache，用户安装的字体、宿主登录和外部素材目录仍在原处。新建空库只会加入自带样例字体，不会自动改动系统或宿主。

升级时将 ZIP 解压到新的空目录。停止编辑和交接并关闭旧版，复制完整 Data 到尚未启动的新版，核对文件数量和哈希后再使用。复制中断或预检失败时，保留旧版原件，重新复制到另一个空目录。回退时直接重开旧副本。新版里新增的内容要另存，不能把两套历史直接合并。

## 隔离验收

使用可丢弃的普通目录，路径不能通过目录联接。开发机需备有 Edge、PowerShell 和前端测试依赖。关闭 Python 的优化模式，测试使用断言。以下命令每次新建独立目录，不访问本机工作稿。

```powershell
npm.cmd ci --prefix PPT-Art-Director/frontend --ignore-scripts --no-audit --no-fund
$case = Join-Path (Get-Location) ('QA/便携 测试 ' + [guid]::NewGuid().ToString('N').Substring(0, 6))
Expand-Archive -LiteralPath 'dist/ArtDirector-Portable-win-x64.zip' -DestinationPath $case
$root = Join-Path $case 'Art Director'
foreach ($mode in '--check', '--test') {
    $run = Start-Process -FilePath (Join-Path $root 'ArtDirector.exe') -ArgumentList $mode -PassThru -Wait -WindowStyle Hidden
    if ($run.ExitCode -ne 0) { throw "检查失败，请查看 $root/Cache" }
}
python -B -X utf8 desktop/check_portable.py $root
```

最后一步会在 QA 下对故障副本进行测试，重命名测试文件夹并复核同项目的两个宿主记录。也可单独使用 `python -B -X utf8 desktop/check_portable.py --launcher <入口绝对路径>` 测试启动失败、目录联接和日志写入。

测试通过实际 WebView2 窗口和 Edge 页面检查编辑、放映与导出。双宿主测试执行界面生成的真实 PowerShell 命令，使用测试剪贴板、自动修改标题和测试接收，且不调用模型。这组用例只验证工作台、CLI 和持久化。外部宿主会话、干净机器和正式发行版升级要分别验收。
