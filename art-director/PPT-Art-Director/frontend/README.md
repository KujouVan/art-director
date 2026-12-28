# Art Director 工作台前端

用原来的 `start.ps1` 启动工作台，打开 [我的项目](http://127.0.0.1:8765/)。页面、图标、字体、组件都随 `web/workbench/` 本地提供。使用工作台时无需安装 Node 或运行 Vite。

## 操作

- 默认打开白黄界面。点右上角的月亮切换黑蓝深色模式，点太阳切回。主题会同步到新建项目、图集、字体库和详情页，不会改动演示内容。
- 拖动「最近更新」里的封面，点标题上方的箭头、预览底部的进度条，或在轮播区内使用左右键。右上角可收起预览，排序旁可重新展开。下方项目库始终保留所有符合筛选的项目。
- 白黄模式用分层装配显示封面，黑蓝模式用扫描和聚焦。系统启用「减少动态效果」时，封面会直接切换，鼠标视差与持续动效暂停。
- 作品有动态预览时，悬停会播放两秒静音抽帧。系统启用减少动态效果时自动停用。点 HTML 封面直接放映，点标题查看详情。
- 搜索框筛选当前列表。按 `Ctrl K` 或 `Cmd K` 可跨格式打开项目或进入新建、导入、资源库。按 `Esc` 返回。
- 明暗模式、星标、列表布局和收起预览的选择保存在当前浏览器的工作台地址下。清理站点数据会重置偏好，项目文件保持不变。
- 点顶栏右侧的状态圆点打开环境菜单，可以回到 [旧版首页](http://127.0.0.1:8765/?classic=1#projects)。新版资源加载失败时会显示原工作台。

## 维护与验证

本机已用 Node 24 和 Edge 验证。从此目录执行以下命令。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run test:ui
python -B -X utf8 tests/edit_workbench.py
python -B -X utf8 tests/handoff_workbench.py
```

- `tests/edit_workbench.py` 另用真实快速排版和浏览器渲染，在临时目录验证 HTML 覆盖、另存、交接、恢复和旧稿保护。需先在仓库根目录运行 `python -X utf8 install.py` 初始化公开字体，保留相邻的 `Deck-Art-Director/`。不调用模型。
- `tests/handoff_workbench.py` 在临时用户目录安装两个宿主的 Skill 脚本，验证工作台重启、CLI 领取、文件交回、校样、两次接收和后续重试。改稿由本地脚本模拟，不启动模型。`web/studio-handoff.js` 由工作台和经典视图共用。
- 修改 `src/` 后执行构建，或用 `npm.cmd run watch` 监听并手动刷新浏览器。发布时一并保留构建文件、字体许可和第三方声明。
- `src/main.tsx` 管理主题和项目页，`Navigation.tsx` 管理顶栏。`Projection.tsx` 使用 Embla 切换封面，Motion 控制入场与切换，`Plot.tsx` 绘制装饰图形。Radix 负责菜单，cmdk 负责快速打开，Lucide 和 Inter 提供图标及西文。
- `web/home-start.js` 启动新版。React 通过 `src/bridge.ts` 订阅 `web/portfolio.js` 的项目摘要。两套视图共用原有按钮处理器、任务接口和删除保护。新增项目动作时在原来的项目渲染处定义即可。
- 新建表单、资源库、项目详情保留现有流程，由 `continuity.css`、`collections.css`、`dialogs.css` 统一界面。演示文件和编辑画布独立运行。
- 浏览器测试会在 `test-artifacts/` 下创建临时项目，启动仅监听本机随机端口的工作台。测试真实的表单写入、删除及回收流程，生成阶段由测试替身接手。不会调用模型或修改日常项目。可用环境变量 `AD_BROWSER` 指定其他已安装的 Chromium 浏览器通道。
