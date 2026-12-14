# Triad Console · 三方对话台

在已有的 DSH Web 会话中打开「三方对话台」。窄屏可以从「更多会话视图」进入。宽屏并排显示 Codex、DSH 和 Gemini（agy），空间不足时切换渠道，各自保留草稿。手机用发送按钮提交，电脑用 Enter 发送、Shift + Enter 换行。点「额度」才会查询账户信息。

1.1.1 在额度卡上标明剩余比例、重置时间和上次查询时间。展开面板时会检查一分钟的缓存。切换模型后重新展开可刷新计费来源。公开插件仅通过 DSH 的 DeepSeek 登录钱包服务查询余额。API 或其他渠道会显示查询指引，插件不会读取 API 密钥。

![手机渠道切换](preview/triad-mobile.jpg)

![三栏对话台](preview/triad-desktop.jpg)

截图使用可选的像素霓虹主题，桌面示例启用了 Codex 工作区写入和历史浏览。公开版默认关闭这两个选项。

## 安装

```sh
dsh plugin --profile web add https://github.com/RizenHNT/dsh-triad-console
```

重启原 Web 服务并刷新页面。使用现有 DSH 身份验证，需要支持 conversation.view、webServer、connection.authorizeIndex 和会话查询的 Web 版本。面向 0.2.2-rc.5 开发，使用 Node 22 或更高版本。没有构建步骤。若使用旧的本地三方对话台，请避免同时加载两个版本。

## 权限与数据

- 只在受信任的个人实例启用。通过同源 DSH 登录的用户可以调用本机命令行，使用服务进程的权限和已配置的账户，可能产生模型费用。请勿将此实例对公众开放。
- 各栏只单独发送。Codex 和 agy 由服务器直接启动，需要预先安装和登录。会话目录无法确认时停止发送。DSH 栏调用默认模型，使用独立上下文，不自动读取本地文件。命令行的输出和权限取决于本机配置。agy 使用其自己的非交互权限，提示词作为进程参数传递，可能对本机其他进程可见。
- 默认 Codex 只读。管理员可在插件配置中显式设置 codexWrite 为 true 以允许工作区写入。allowHistory 默认为 false，启用后允许查看本机 Codex 账户近期跨工作区的对话，请谨慎授权。命令路径由管理员通过 codexCommand 和 agyCommand 指定。没有密钥输入框或额外的远程脚本。
- 主机内存保存上下文，浏览器仅在当前页面的内存中缓存最近 20 个会话的草稿和每栏最近 100 条消息。离开对话台可中断进行中的请求，刷新会清空页面缓存，主机重启会清空插件上下文。CLI 可能自行保存记录。「新建对话」在成功确认后重置当前栏，保留原 DSH 会话与 CLI 历史。
- 可选用 Digital Arcade 外观。浅色及深色模式不依赖主题插件。运行 `node --test test.mjs` 可离线执行模拟回归。测试不连接真实模型。

## English

Open Triad Console from a session's view menu. Switch between independent drafts on phones or compare three columns on wide screens. Install using the command above and restart DSH Web. Node 22+ is recommended. Sign in to each CLI locally. The DSH column uses the selected model with its own in-memory context.

Only use this on a trusted single-user server. Authenticated users can run the host CLIs in session workspaces and incur model costs. Codex starts read-only. Setting codexWrite enables workspace writes. Setting allowHistory exposes recent Codex account history across workspaces. Both flags default to false. agy uses its own policies and receives prompts as process arguments. CLI tools can retain independent logs. Quota reads run on demand. Codex shows the remaining allowance and reset time. Only DeepSeek sign-in wallets are queried. API users see a billing hint and no API keys are read. Drafts are kept in page memory. Switching away can cancel an active request, refresh drops browser state, and restarting the host clears conversation references.
