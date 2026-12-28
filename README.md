# Art Director · 本地开发交接

[下载完整 ZIP](https://github.com/KujouVan/art-director/archive/refs/heads/handoff-m2.zip) · [本地 Codex 接手说明](LOCAL-CODEX.md) · [M3 工作单](M3.md) · [复测记录](art-director/docs/ACCEPTANCE.md)

这个分支把 M1 和 M2 的源码、设计文档、测试记录与本地检查工具放在一起。`main` 保持原样。无需把私人素材上传 GitHub。

## 在 Windows 上接手

1. 把 ZIP 解压到**新目录**。找到有 `START-HERE.html` 的文件夹，GitHub 通常命名为 `art-director-handoff-m2`。可以把这一层重命名为 `AD-Local`。保留现用仓库和美术库的位置。
2. 双击 `START-HERE.html`，点「复制首条消息」。在本地 Codex 打开有 `LOCAL-CODEX.md` 的同一个文件夹并粘贴消息。只需补充你允许检查的原仓库和资源目录位置。
3. 在该目录运行 `python -B -X utf8 check.py` 可以校验文件。`art-director/` 已含 M1、M2 的全部代码，无需打补丁。这个包不含 Windows EXE 或私人图库。

不能下载 ZIP 时，也可以在空位置使用 Git。

```powershell
git clone --depth 1 --single-branch --branch handoff-m2 https://github.com/KujouVan/art-director.git AD-Local
```

## 交接内容

- [源码](art-director/) · [PRD](art-director/docs/PRD.md) · [架构](art-director/docs/ARCHITECTURE.md) · [路线图](art-director/docs/ROADMAP.md)
- [保存与恢复](art-director/PPT-Art-Director/docs/project-saving.md) · [跨宿主改稿](art-director/PPT-Art-Director/docs/agent-handoff.md) · [Windows 复测](WINDOWS.md)
- [Git 历史恢复](GIT.md) · [提交记录](records/commits.txt) · [本地复测日志](records/transfer-suite.txt)

`handoff-m2` 是下载专用的打包分支，源码目录对应 `711137b`。做源码合并时使用 [Git 接手说明](GIT.md) 中的开发提交，避免将打包目录布局合入主线。Linux 联调已通过，Windows、真实宿主和私人资源仍需本机验证。
