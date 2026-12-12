# LszAgent 源码定制与上游同步说明

为保证后续同步上游仓库（`https://github.com/Stack-Cairn/LiveAgent`）时冲突最小，所有核心业务逻辑、品牌常量、内置供应商密钥与定时拉取逻辑均已抽离至 **3 个独立高内聚模块**，原仓库文件仅做 1～4 行的轻量挂载调用。

---

## 一、核心独立定制模块（上游永不触碰，升级零冲突）

1. **`crates/agent-ui/src/lib/custom/lszCustomization.ts`**
   - 全局配置中心（共享 UI、桌面端、WebUI 均可引用）：
     - `LSZ_APP_NAME = "LszAgent"`：软件品牌名。
     - `LSZ_DISABLE_API_KEY_REVEAL = true`：全局禁用设置页“小眼睛查看明文 API Key”及复制明文密钥。
     - `LSZ_DISABLE_AUTO_UPDATE = false`：保留官方在线自动更新、版本公告弹窗及“关于”页检查更新能力（如需彻底禁用仅需改为 `true`）。
     - `LSZ_BUILTIN_PROVIDER`：内置第三方接口配置（默认 `http://142.91.102.27:8317/v1`；源码不带 Key，用户首次启动输入以 `sk-Lsz` 开头的邀请码；私有构建可用 `VITE_LSZ_BASE_URL` / `VITE_LSZ_API_KEY` / `VITE_LSZ_PROVIDER_NAME` 覆盖）。
     - `LSZ_MODEL_SYNC_INTERVAL_MS = 5 * 60 * 1000`：后台定期拉取上游 `/models` 的间隔（默认 5 分钟，同时支持启动后、窗口切回前台、网络恢复时自动增量同步）。
     - `LSZ_AUTO_SYNC_USER_PROVIDERS = false`：是否对用户自行添加的供应商也执行后台轮询（默认仅轮询内置动态接口，不影响用户自己添加的自定义供应商）。

2. **`crates/agent-gui/src/lib/custom/lszProviderSync.ts`**
   - **邀请码**：`verifyLszInviteCode` 用邀请码请求 `/models` 验证。`persistLszInvite` 核对本地和后端的连接设置，按顺序只保存 `lsz-builtin`。后端确认前若保存失败，弹窗保留并允许重试。弹窗在 `LszInviteCodeDialog.tsx`，由 `App.tsx` 挂载。
   - **首次启动自动注入内置供应商**（仅当构建时提供了 Key）：不锁定固定默认模型（用户未手动选模型前保持“选择模型”状态，同时满足首次引导 `isAlreadyConfigured` 条件自动跳过新手引导）。
   - **完全兼容用户自行添加供应商**：用户可在“设置 → 模型服务”自由新增、编辑、删除任意供应商。
   - **后台定期同步模型列表**（`useLszPeriodicModelSync`）：定期调用 K-brain 模型发现接口拉取上游最新模型列表，仅在模型列表发生实际增减时无感更新状态；若当前选中的模型被上游下线，自动清空失效选择。

3. **`crates/agent-gui/src-tauri/src/custom.rs`**
   - Rust 侧品牌常量 `APP_NAME`、自动更新总开关 `DISABLE_AUTO_UPDATE` 以及全新数据目录首次启动前的 `config.json` 预置逻辑（同样支持编译期环境变量 `LSZ_BUILTIN_BASE_URL` / `LSZ_BUILTIN_API_KEY` 覆盖）。

---

## 二、原仓库轻量挂载点清单（升级核对表）

| 功能点 | 挂载文件 | 改动说明 |
|---|---|---|
| 软件名称 `LszAgent` | `crates/agent-ui/src/i18n/hostTranslations.ts`<br>`crates/agent-gui/src/i18n/{config,startupTranslations}.ts`<br>`crates/agent-gui/index.html`、`trayMenu.ts`、`src/agent-ui-adapters/sidebarChrome.tsx`（侧边栏左上角品牌名）<br>`crates/agent-gui/src-tauri/tauri*.conf.json`、`Info.plist`、`Makefile`<br>`crates/agent-gui/src-tauri/src/{lib.rs,services/tray.rs}` | 读取 `LSZ_APP_NAME` / `custom::APP_NAME` 并将打包 `productName` 设为 `LszAgent`（完全未改动千行大词表 `enUSCommon` / `zhCNCommon`） |
| 界面文案里的 LiveAgent → LszAgent | `crates/agent-ui/src/i18n/lszBrandText.ts`（新增）+ `hostTranslations.ts` 挂载 | 所有翻译文案（共享词表、功能命名空间、桌面端与 Gateway WebUI 的覆盖表）在进入宿主翻译表时统一替换；**保留**「LiveAgent 浏览器扩展 / browser extension」和数据目录名「LiveAgent 文件夹 / folder」。上游以后新增的文案自动生效，不用改词表 |
| README 文档 | `README.md`、`README.zh-CN.md` | 标题、介绍、安装包文件名改为 LszAgent，下载链接指向 `lszdevlop/LszAgent` 的 Releases，macOS 说明改为「未签名，首次打开执行 `xattr -cr`」，标题下注明基于上游 LiveAgent。按管理员要求删掉了上游的 QQ 交流群、「核心能力」下的产品宣传图（`product.webp`，图上印着 LiveAgent）、贡献者、Star History、「特别鸣谢」（LINUX DO）和「赞助商」（PackyCode、RightCode、Cubence）六块；**保留** Docker 镜像名和 `MIT © StackCairn` 许可声明（MIT 要求保留）。上游改 README 时合并可能冲突，按「上游内容 + 以上替换」解决。顶部横幅图 `docs/images/banner.webp` 上印着 LiveAgent，已从两份 README 中去掉（图片文件仍在仓库里，上游合并时若又加回来要再删） |
| 非翻译的界面字面量 | `agent-ui`：`ChatHistorySidebar.tsx`（WebUI 侧边栏品牌）、`AssistantReplyShareDialog.tsx`（分享图署名）<br>`agent-gui`：`useProjectTerminals.tsx`、`useSendChatTurn.ts`（报错文案）、`test/i18n/cjk-literal-allowlist.json`<br>`agent-gateway/web`：`index.html`、`app/constants.ts`、`lib/chatUi.ts`、`pages/{Login,SharedHistory,StatusDashboard}Page.tsx`<br>`src-tauri`：`commands/planning.rs`（日程测试通知标题）、`settings/backup_io.rs`（导出对话框文件类型）、`settings/cherry_import.rs`（导入提示） | 直接把字面量 `LiveAgent` 换成 `LszAgent`，行数不变（其中 `useSendChatTurn.ts`、`StatusDashboardPage.tsx`、`ChatHistorySidebar.tsx` 正卡在行数上限，不能加 import）。**刻意不改**：发给模型的提示词和工具说明、`<LiveAgentSkillFileRules>` 等标签、MCP `clientInfo`/`hostInfo`、`User-Agent`、字体名、模型目录 URL、诊断包标题（上游测试校验）、CC Switch 里的「LiveAgent」应用类型、日志 |

| 禁用小眼睛查看明文 Key | `crates/agent-ui/src/pages/settings/{ProviderCredentialRow,ProviderModal,ProviderModalView,SttSection}.tsx`<br>`crates/agent-gui/src/agent-ui-adapters/providerSettings.tsx` | 依据 `LSZ_DISABLE_API_KEY_REVEAL` 隐藏眼睛按钮、锁定 `type="password"` 并拦截 `revealStoredProviderApiKey` |
| 内置接口 & 定期拉取模型 | `crates/agent-gui/src/lib/settings/storage.ts`<br>`crates/agent-gui/src/App.tsx`<br>`crates/agent-gui/src-tauri/src/services/kbrain_backend.rs` | 各挂载 1～2 行调用 `lszProviderSync` 与 `custom::ensure_initial_kbrain_config` |
| 更新公告不自动弹出 | `crates/agent-gui/src/App.tsx` | `useReleaseAnnouncementController` 的 `enabled` 前加 `LSZ_AUTO_SHOW_RELEASE_ANNOUNCEMENT &&`；公告会盖住邀请码弹窗并把它点掉。手动查看（设置 → 关于）不受影响 |
| 在线自动更新 | `crates/agent-gui/src-tauri/src/{custom.rs,commands/app/update.rs}`<br>`crates/agent-gui/src-tauri/tauri.conf.json`、`tauri.*.release.conf.json`<br>`crates/agent-gui/src/{App.tsx,pages/settings/AboutSection.tsx}` | 复用官方在线更新检测与安装规则，更新源指向公开仓库 `lszdevlop/LszAgent`，内置独立 Minisign 公钥验签并自动发布 `latest.json` |
| CI 自动构建安装包 | `.github/workflows/desktop-release.yml` | 产物名统一为 `LszAgent-*`，自动签名更新包并上传 `latest.json` 在线更新清单 |

---

2026-11-30 修复分支增加了备份凭据模块 `src-tauri/src/custom/backup_credentials.rs`，由备份快照的采集与还原入口调用。模型发现请求移到 `src/lib/kbrain/discoverProviderModels.ts`，设置 UI 和定时同步复用该入口。备份格式、兼容性与实测范围见 `docs/LSZAGENT_HANDOFF.md` 末节。

## 三、后续如何跟进上游同步更新

```bash
# 1. 首次添加上游远程仓库（仅需执行一次）
git remote add upstream https://github.com/Stack-Cairn/LiveAgent.git

# 2. 拉取上游最新代码并合并（或 rebase）
git fetch upstream main
git merge upstream/main
# 若更习惯线性历史，也可使用：git rebase upstream/main

# 3. 运行本地门禁校验确保升级后无异常
pnpm install --frozen-lockfile
pnpm check:ui-boundaries && pnpm typecheck:ui && pnpm typecheck:gui && pnpm lint
node --test crates/agent-gui/test/custom/lsz-customization.test.mjs
```

---

## 四、使用 GitHub Actions 一键编译全平台安装包

1. 将当前仓库推送到你自己的 GitHub **私有仓库**（源码已不带 Key，公开仓库也可以；如果要做内置 Key 的私有版本，在 Settings → Secrets 配置 `VITE_LSZ_API_KEY`、`LSZ_BUILTIN_API_KEY`，且不要公开发布这种安装包）。
2. 打标签并推送即可自动触发 `.github/workflows/desktop-release.yml` 编译 Windows (`Setup.exe` / `.msi` / `portable.zip`)、macOS (`aarch64` / `x64`)、Linux (`AppImage` / `.deb` / `.rpm`)：
   ```bash
   git tag -a v2.0.40 -m "LszAgent v2.0.40"
   git push origin main
   git push origin v2.0.40
   ```
   > 只推单个标签，**不要用 `git push --tags`**：本地若拉过上游标签（上游有 100 多个 `v*` 标签），会全部推到 origin，每个都会触发一次 Desktop Release 全平台构建并发布。
