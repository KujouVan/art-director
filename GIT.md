# 可选 · 在本机保留 11 个 Git 提交

**直接使用本包的 `art-director/` 即可继续开发。** 它包含 `711137b` 的完整文件树。以下操作只给希望保留原提交历史的人使用。两种方法选一种，操作对象均为新的独立目录。不要在交接包自带的源码上重复应用补丁。

## 先判断本地版本

在 `AD-Local` 目录打开 PowerShell。将下面的本机路径改成自己的仓库根目录。

```powershell
$old = 'D:\Projects\art-director'
python -B -X utf8 .\check.py --compare $old
```

脚本只读 43 个更新路径、11 个设计文件和 6 个旧资源入口的内容，另查仓库标识。不读用户图库。它不检查 Git 上游、未列明文件或全部本地差异。返回 0 表示分组各自匹配已知版本，2 表示有差异，3 表示检测到 DSH，4 表示路径或清单无法核对。行尾转换也会造成字节差异。

| 结果 | 建议 |
| --- | --- |
| 原版或 M1 | 在新目录使用本包快照或下方 Git 方案。原有私库保持原位 |
| M2，文档未加入 | 先前 43 文件更新包只含程序及其使用说明，这是正常情况。设计和验收文件可直接在交接包查看 |
| 本地有差异 | 保留修改。先识别个人补丁和未跟踪的自定义源码，再逐项评审。独立副本不会自动包含未提交内容 |
| DSH | 暂停应用本包的 Git 变更。参考主仓的 [DSH 差异](art-director/docs/CURRENT_STATE.md)，单独移植 |

## 方案 A · 离线恢复提交

需本机 Git、原仓库的 `main` 分支和已存在的 `8169e82` 基线。`M1-M2.bundle` 是增量 Git 包，不包含基线之前的历史，不能单独克隆。原仓库若不是 Git、没有该基线或分支名不符，直接用自带源码即可。

检查 `$old` 及新目录 `$dst`。新目录应在原仓库和私库之外。下列命令只向新仓库取回提交，不会改原仓库的分支、工作区或宿主登记。

```powershell
$old = 'D:\Projects\art-director'
$dst = 'D:\AD-M3'
$bundle = (Resolve-Path -LiteralPath '.\git\M1-M2.bundle' -ErrorAction Stop).Path
$base = '8169e82f8e303260f9d30b03e37eb0d4084d1609'
$head = '711137bd1c70274484230a1e00d082c010ca744d'
if (Test-Path -LiteralPath $dst) { throw '请选择一个尚不存在的新目录' }
git -C $old rev-parse --verify refs/heads/main
if ($LASTEXITCODE -ne 0) { throw '没有本地 main，请用随包源码' }
git -C $old merge-base --is-ancestor $base refs/heads/main
if ($LASTEXITCODE -ne 0) { throw '未在 main 找到交接基线，请用随包源码' }
git clone --no-hardlinks --no-checkout --single-branch --branch main -- $old $dst
if ($LASTEXITCODE -ne 0) { throw '创建独立克隆失败' }
git -C $dst bundle verify $bundle
if ($LASTEXITCODE -ne 0) { throw '增量包所需的基线不完整' }
git -C $dst fetch --no-tags $bundle refs/heads/feat/skill-host-handoff:refs/heads/transfer-m2
if ($LASTEXITCODE -ne 0) { throw '取回分支失败' }
$actual = git -C $dst rev-parse refs/heads/transfer-m2
if ($LASTEXITCODE -ne 0 -or $actual -ne $head) { throw '交接提交不符' }
git -C $dst switch -c local-m3 transfer-m2
if ($LASTEXITCODE -ne 0) { throw '未能新建开发分支' }
git -C $dst status --short --branch
git -C $dst log --oneline "$base..HEAD"
python -B -X utf8 .\check.py --compare $dst
```

应看到 `local-m3`、`711137b` 和 11 条提交。`transfer-m2` 保留作对照。新克隆的 `origin` 指向本机旧仓库。不要把推送当作交接步骤。本地 main 如有基线之后的新提交，它们仍在 main 上，未自动并入 `local-m3`。先在本地对照 `git -C $dst diff --stat $base main`，只合入确认需要的变化。

## 方案 B · 只核对代码差异

`git/8169e82-to-711137b.patch` 含全部 54 个变更文件，含设计文档，不保留原提交颗粒度。只适用于独立、干净、未应用过任何升级的 `8169e82` 测试副本。无需使用前面的 bundle。以下示例只检查能否应用，不修改文件。

```powershell
$clean = 'D:\AD-copy'
$patch = (Resolve-Path -LiteralPath '.\git\8169e82-to-711137b.patch' -ErrorAction Stop).Path
git -C $clean rev-parse HEAD
git -C $clean status --short
git -C $clean apply --check $patch
```

只有在测试副本确认为原始基线且工作区干净、检查成功后，才在该副本执行 `git -C $clean apply --index $patch`。`git -C $clean write-tree` 应等于 `1ba1406a4a7e6a9524aaf6a184a5a5955d084224`。遇到冲突保留现场，切换到包内完整源码对比。不要强制覆盖或自动清理原目录。

## 回退

新目录未登记插件时，关闭新工作台，回原目录即可。若后续另行升级了宿主，先保留旧安装路径和手改文件备份，再按原仓库的安装说明恢复指定宿主。真实工程如已写入新修订，先备份完整工程，在隔离副本核对兼容性。保持工作台版本和数据副本配对。
