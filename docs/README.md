# Art Director 软件化设计

**评审稿 0.1 · 2026-12-27**　面向个人长期维护的 Windows 本地演示创作软件。初稿记录了两个公开仓库的基线、产品需求与设计。

**实现进展 · 2026-12-28**　现有 Skill 和网页工作台已支持 [M1 原稿保存与恢复](../PPT-Art-Director/docs/project-saving.md)和 [M2 跨宿主改稿](../PPT-Art-Director/docs/agent-handoff.md)。见 [M1 复测](ACCEPTANCE.md#m1-source)和 [M2 复测](ACCEPTANCE.md#m2-source)。[M3 共享资源库](../PPT-Art-Director/docs/resources.md)已接入网页与 Skill，见 [Windows 源码复测](ACCEPTANCE.md#m3-source)。跨宿主复测使用实际插件脚本。真实模型对话、Office 原生放映和桌面发行仍待验证。

## 先读这一页

**先做可靠保存，再做桌面版。** 在工作台手改标题后，下一位 Agent 应当从最新稿继续。下载一个带新标题的副本并不能保证原稿更新。在原始提交 `8169e82` 无文件选择器的测试里，Ctrl+S 后未保存标记已经消失，新会话重开和工作台 ZIP 仍是旧标题。

桌面版保留现有工作台、编辑器和制作模块，补充窗口、宿主配置和运行环境管理。只安装 Skill 的用户也能得到覆盖保存、多目录资源查询和任务接力。保留独立浏览器编辑与单文件放映。

**复杂度判断**　整体中等偏高。可以沿用现有 Python 服务、React 工作台和浏览器编辑器，采用成熟的模块化单体架构。主要难点集中在旧稿兼容、可靠写回、跨宿主接力和 Windows 分发。优先自己定义工程与任务规则，窗口和安装功能优先选用成熟工具。

| 关心的问题 | 建议阅读 |
| --- | --- |
| 哪些已有能力要保护，哪些经过了实测 | [现状审计与测试结果](CURRENT_STATE.md) |
| 两种发行方式分别交付什么，首版做到哪里 | [PRD · 12 条需求](PRD.md) |
| 当前稿、候选稿、验收稿有什么区别 | [项目术语](../CONTEXT.md) |
| 进程、文件、编辑权限和 Agent 接口怎样设计 | [本地架构设计](ARCHITECTURE.md) |
| 旧工程、PPTX、私有字库及 DSH 如何保留 | [迁移与回退方案](MIGRATION.md) |
| 开发先后与发版条件 | [交付路线图](ROADMAP.md) |
| 如何判断保存、接力和交付真的有效 | [验收用例与记录模板](ACCEPTANCE.md) |

## 三项重要取舍

1. [两种发行方式共享创作核心](adr/0001-shared-core.md)。保留源码版和 Web UI，桌面窗口是可选入口。
2. [保存当前稿与登记验收结果分开处理](adr/0002-revisions.md)。手改后立即能继续工作，上一轮校样只对应上一轮内容。
3. [以工程任务支持跨宿主接力](adr/0003-agent-handoff.md)。不同宿主按实际能力派发或领取，同一工程串行写入。

**待实测决定**　旧客户端与新修订记录共存、受限保存通道、WebView 与分发工具、资源索引性能。Windows、PowerPoint、私有资源和真实 Agent 验收均须单独记录。本文不承诺已经完成这些实现。

主线基准 [8169e82](https://github.com/KujouVan/art-director/commit/8169e82f8e303260f9d30b03e37eb0d4084d1609) · DSH 基准 [d64ff0a](https://github.com/KujouVan/art-director-dsh/commit/d64ff0a1431987f573f0fc9395f27ceaecad0f64)
