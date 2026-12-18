# Xiaohongshu Fisher

[English](./README.md) | 简体中文

在 VS Code 中浏览和阅读小红书笔记。当前版本提供推荐、发现、搜索结果视图，以及笔记阅读页和系统浏览器入口。

## 账号风险提醒

**真实账号调试期间已收到小红书风控提醒，具体原因尚未确认。** 使用本扩展可能导致验证、访问限制或封禁，无法保证账号安全。请用户和开发者谨慎使用，避免使用主账号及频繁登录、刷新；收到提醒后立即停止操作，按官方指引处理，不要反复重试或规避限制。

## 使用

1. 在 Activity Bar 打开“小红书”。
2. 首次使用时，点击侧栏欢迎页中的“扫码登录”，也可使用任一视图标题栏的登录图标。登录页打开后会自动获取并显示二维码，直接使用小红书 App 扫码确认，无需另开图片编辑器。扩展在后台启动独立的无头 Chromium。
3. 返回 VS Code，在“推荐”或“发现”视图标题栏选择刷新；在“搜索结果”视图运行“xiaohongshu-fisher: 搜索小红书笔记”（支持从最近搜索历史中快速选择，视图标题栏会显示当前搜索词并提供“刷新当前搜索”按钮）。
4. 选择笔记打开内置阅读页，也可通过侧栏列表项的行内按钮或右键菜单“在浏览器中打开”或“复制笔记链接”。阅读页也提供“在浏览器中打开”入口。

若缺少 Playwright Chromium，运行命令面板中的“安装 Playwright Chromium”。该命令会在 VS Code 终端中通过 `npm exec` 调用扩展自带的 Playwright CLI 安装 Chromium。请先在扩展宿主上安装 Node.js 和 npm，并确保终端可以使用 `node` 和 `npm` 命令；用户无需安装 pnpm。Linux 下同时安装系统依赖，可能需要 sudo 权限。扩展不会在激活时静默下载浏览器。安装完成后重新打开登录页或刷新列表。

二维码过期后，点击登录页中的“刷新二维码”，新二维码会在原位置自动显示。登录成功、过期、出错或关闭页面后会清除二维码；重复点击登录入口会回到当前登录页。列表提示登录失效时，可直接点击列表中的“扫码登录”。已有会话的用户可以从欢迎页直接刷新或搜索。

登录页监听页面创建二维码的响应，在扩展宿主中把经过校验的登录 URL 编码为 PNG，通过受限的内存图片资源在登录页显示。WebView 消息只传递显示状态和临时图片地址，不传递二维码字节、Cookie 或原始登录参数；二维码不会写入工作区。

使用 Remote SSH 或容器时，请检查运行扩展的远程主机或容器所使用的网络；本地电脑的网络可能与其不同。若官方页面提示当前网络存在 IP 风险，扩展会停止本次操作并等待手动重试，不会自动绕过平台限制。

## 数据与隐私

- 登录只在小红书官方网页中由用户自行完成；扩展不收集账号密码或验证码。
- 登录会话保存在 VS Code 扩展全局存储目录下的独立浏览器 profile，不读取系统默认浏览器数据，也不写入工作区设置。
- 使用“xiaohongshu-fisher: 清除小红书会话”关闭浏览器并删除插件保存的 profile。卸载扩展前建议先运行此命令。
- 笔记正文只用于当前阅读页，不保存到工作区或持久缓存。扩展只执行用户触发的只读浏览、搜索和详情读取。
- 页面内容来自小红书网页，网页结构和可读栏目可能变化。遇到登录验证、访问限制或解析失败时，请查看官方提示并稍后手动重试；扩展不会自动处理验证或规避访问限制。

## 运行要求与限制

- 需要桌面版 VS Code 和 Playwright Chromium，支持 VS Code Remote SSH 和容器；不同服务器的 Chromium 系统依赖仍需单独安装和验证。
- 浏览器安装命令需要运行扩展的主机已安装 Node.js 和 npm。使用 Remote SSH 或容器时，请在远程主机或容器内安装。
- 本扩展为社区工具，不代表小红书官方产品。请遵守平台规则并自行判断使用方式。

## 命令

| 命令                                         | 作用                                             |
| -------------------------------------------- | ------------------------------------------------ |
| xiaohongshu-fisher: 刷新推荐                 | 重新读取推荐列表                                 |
| xiaohongshu-fisher: 刷新发现                 | 重新读取发现列表                                 |
| xiaohongshu-fisher: 搜索小红书笔记           | 输入关键词或从最近搜索历史中选择以搜索笔记       |
| xiaohongshu-fisher: 刷新当前搜索             | 重新读取当前搜索词的结果列表                     |
| xiaohongshu-fisher: 加载更多                 | 继续读取当前列表                                 |
| xiaohongshu-fisher: 在浏览器中打开           | 在系统浏览器中打开选中的笔记                     |
| xiaohongshu-fisher: 复制笔记链接             | 将选中的笔记链接复制到剪贴板                     |
| xiaohongshu-fisher: 打开小红书扫码登录       | 在 VS Code 登录辅助页启动无头扫码流程            |
| xiaohongshu-fisher: 刷新小红书登录二维码     | 在登录辅助页请求新的官方二维码                   |
| xiaohongshu-fisher: 安装 Playwright Chromium | 在终端安装浏览器运行时，Linux 下同时安装系统依赖 |
| xiaohongshu-fisher: 清除小红书会话           | 删除插件专属浏览器 profile                       |

## 开发

开发调试请遵守[账号风险提醒](#账号风险提醒)，优先使用模拟数据，不将真实登录会话用于自动化测试或 CI。

```sh
pnpm install
pnpm run compile
pnpm run lint
pnpm run test:unit
```

完整 `pnpm test` 还需要可启动 VS Code Electron 的图形环境。

项目使用 **ESLint** 检查代码质量和可读性，使用 **Prettier** 统一格式。`pnpm run lint` 会执行两项检查，出现警告也会失败。

使用 `pnpm run format` 格式化源码及工具、编辑器配置；使用 `pnpm run lint:fix` 自动修复可处理的问题并格式化。`pnpm run format:check` 只检查格式，不修改文件。

工作区推荐安装 ESLint 和 Prettier 扩展，并已为 TypeScript、JavaScript 和 JSON 启用保存时格式化。代码风格及注释要求见 [AGENTS.md](./AGENTS.md#code-style-and-readability)。

## 打包与安装 VSIX

通过 pnpm 使用仓库中已锁定版本的 `vsce` 工具打包。更新仓库后，即使之前已经安装过依赖，也请重新运行 `pnpm install`，使本地依赖布局与仓库配置保持一致。

```sh
pnpm install
pnpm run compile
pnpm run lint
pnpm run test:unit
pnpm run package
```

打包时会自动编译扩展并运行 `test:package`，在仓库外的临时目录中验证待打包的 Playwright 文件能否独立加载。由于 `vsce` 收集依赖时无法保留 pnpm 默认布局中的符号链接关系，仓库通过 `pnpm-workspace.yaml` 的 `nodeLinker: hoisted` 配置使用平铺依赖布局。VSIX 解压后必须能够正常找到 `playwright` 和 `playwright-core`，因此不要使用 `--no-dependencies` 打包。

打包成功后，仓库根目录会生成 `xiaohongshu-fisher-{version}.vsix`。可以在 VS Code 扩展视图中选择“从 VSIX 安装…”，或使用以下命令覆盖安装旧版本：

```sh
code --install-extension xiaohongshu-fisher-{version}.vsix --force
```

覆盖安装后，请重新加载 VS Code 窗口。发布相关命令和完整要求请参考[扩展发布文档](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)。

## 使用 GitHub Actions 发布

仓库包含 `.github/workflows/publish.yml`，可通过[受信任发布（Trusted Publishing / OIDC）](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#github-actions)将扩展发布到 Visual Studio Marketplace，无需在仓库密钥中保存个人访问令牌（PAT）。

1. 登录 [Visual Studio Marketplace 发布者管理页面](https://marketplace.visualstudio.com/manage)，打开 `smiling-pixel` 发布者并选择 **Trusted Publishing**。
2. 创建策略，填写仓库所有者（`SmilingPixel`）、仓库名称（`xiaohongshu-fisher`）和工作流文件名（`publish.yml`）；若未为任务配置 GitHub 环境，环境字段留空。
3. 推送匹配 `v*` 的版本标签、发布 GitHub Release，或在 GitHub Actions 页面手动运行 **Publish** 工作流即可触发发布。工作流会使用 `pnpm` 安装依赖，依次运行 `compile`、`lint`、`test:unit` 和 `test:package`，最后通过 `vsce publish --oidc` 完成发布。

## 扩展激活故障排查

若安装 VSIX 后出现 `command 'xiaohongshu-fisher.refreshHomeFeed' not found`，请在“输出 → Log (Extension Host)”查看激活错误，并按上面的步骤重新安装依赖、打包、覆盖安装 VSIX 并重新加载窗口。

`playwright` 和 `playwright-core` 会在启动浏览器时按需加载，不会阻塞扩展激活和命令注册；若 VSIX 缺少这些依赖，启动浏览器时会提示缺少内置 Playwright 依赖，需重新安装扩展包（仅安装 Chromium 不能修复这个问题）。

## 浏览器故障排查

若出现“无法启动无头 Chromium”，可在“输出”面板选择 **Xiaohongshu Fisher**，查看平台、错误类别和缺少的动态库名称。

- **缺少系统依赖**（如 `libatk-1.0.so.0`）：运行命令面板中的“安装 Playwright Chromium”。在本仓库开发时，也可在仓库目录执行 `pnpm exec playwright install-deps chromium`，只安装系统依赖。
- **缺少浏览器运行时**：运行“安装 Playwright Chromium”，安装扩展使用的 Chromium headless shell。
- **沙箱、目录权限或会话占用**：根据具体错误检查主机或容器权限，或关闭占用同一会话的浏览器/VS Code 窗口后重试。

Remote SSH、Dev Container 等场景需要在**运行扩展的远程主机或容器内**安装依赖；在本地电脑安装不会修复远程启动失败。Linux 系统依赖通过系统包管理器安装；没有 sudo 权限时，请让管理员安装或将依赖加入容器镜像。

## 界面语言

扩展支持简体中文和英文，自动跟随 VS Code 的显示语言。使用 VS Code 的“配置显示语言 / Configure Display Language”命令切换语言，并按提示重启。其他未支持的语言及缺失翻译回退到英文；扩展不提供独立语言设置。

命令、侧栏、扫码登录和阅读页的操作界面参与翻译，小红书笔记、昵称及官方页面内容保留原文。输出通道 `Xiaohongshu Fisher` 的诊断日志始终使用英文。

## 许可证

本项目采用 [Apache License 2.0](./LICENSE) 许可证。
