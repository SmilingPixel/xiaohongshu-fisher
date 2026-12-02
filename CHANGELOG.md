# Changelog / 更新日志

## [0.2.0]

### 新增

- 侧栏笔记条目展示更丰富的元数据（媒体类型图标、作者、点赞/收藏数与发布时间），悬停可查看完整统计与摘要。
- 侧栏笔记条目新增行内与右键操作：**在浏览器中打开**和**复制笔记链接**。
- 搜索支持最近搜索历史（Quick Pick 选择、单条删除与清空），搜索结果视图标题栏显示当前关键词并新增**刷新搜索结果**命令。
- 内置阅读页支持点击话题标签直接发起搜索，并为视频笔记新增提示与“在浏览器中观看”入口。

### 变更

- 刷新列表、搜索及加载更多时，在对应侧栏视图标题栏显示加载进度。
- 搜索命令支持直接传入关键词并自动聚焦搜索结果视图。

### 修复

- 修复点击侧栏“加载更多”条目时冗余弹出列表选择框的问题。
- 修复列表非空时刷新或分页出错未明显提示的问题，保留已有列表并在顶部展示重试项与警告提示。
- 修复内置阅读页在切换笔记或关闭面板时未主动中止进行中详情请求的问题。

### Added

- Enriched sidebar note items with media type icons, author names, compact like/save counts, publish dates, and detailed plain-text tooltips.
- Added inline and context menu actions on sidebar note items to **Open in Browser** and **Copy Note Link**.
- Added recent search history in a Quick Pick (with individual removal and clear support), active keyword display in the Search Results view title, and a **Refresh Search Results** command.
- Made topic tags clickable in the built-in note reader to trigger searches directly, and added a video note notice with a **Watch in Browser** action.

### Changed

- Added per-view progress indicators when refreshing feeds, searching, or loading more items.
- Allowed the search command to accept an initial query directly and automatically focus the Search Results view.

### Fixed

- Passed the target feed key directly from sidebar **Load More** items to avoid a redundant Quick Pick prompt.
- Surfaced feed refresh and pagination errors on non-empty lists with a top retry item and warning notification while preserving existing items.
- Aborted in-flight note detail requests via `AbortController` when switching notes or closing the reader panel.

## [0.1.1]

### 新增

- GitHub Actions 受信任发布（Trusted Publishing / OIDC）工作流与发布说明。

### 变更

- 移除旧版窗口浏览器模式的代码、扩展设置与相关文案，仅保留无头 Chromium 模式。

### Added

- GitHub Actions workflow and documentation for Visual Studio Marketplace Trusted Publishing (OIDC).

### Changed

- Removed legacy windowed browser mode code, extension settings, and related localization strings, keeping headless Chromium mode only.

## [0.1.0]

### 新增

- 推荐、发现和搜索结果侧栏视图，支持刷新与分页。
- 持久化的无头 Playwright 会话，通过 VS Code 内的官方二维码辅助流程登录。
- VS Code 内笔记阅读页，以及在系统浏览器打开原笔记的入口。
- 用户可控的浏览器会话清理命令。

### 变更

- 浏览器统一使用无头 Chromium，登录入口统一为扫码辅助页。
- 打开笔记使用内置阅读页，保留用户主动打开的外链；外部浏览器操作不共享扩展会话。
- 清理失效的浏览器模式测试、旧接口测试替身和编译产物。
- 登录二维码改为监听页面创建响应并在扩展宿主中生成 PNG，移除页面元素截图和 base64 传输。

### Added

- Home, Explore, and search result sidebar views with refresh and pagination.
- Persistent headless Playwright sessions with an official QR login assistant inside VS Code.
- An in-editor note reader with an option to open the original note in the system browser.
- A command to clear the extension's saved browser session.

### Changed

- Standardized browser sessions on headless Chromium and login entry points on the QR login assistant.
- Open notes in the built-in reader while retaining user-initiated external links; the system browser does not share the extension's session.
- Removed obsolete browser mode tests, legacy API test doubles, and compiled artifacts.
- Generate login QR codes as PNGs in the extension host from the official page's QR creation response, replacing page element screenshots and base64 transfers.
