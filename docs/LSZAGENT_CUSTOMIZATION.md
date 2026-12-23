# LszAgent 源码定制与上游同步说明

定制逻辑主要位于共享 UI、桌面端和 Rust 的 `custom` 模块。设置页、保存队列和 K-brain 写入路径也有必要的检查，合并上游后请按第 2 节逐项核对。版本状态、测试结果与接手顺序见[交接文档](LSZAGENT_HANDOFF.md)。

---

## 模型元数据目录

合并上游时保持 `catalogLive.ts` 和 Gateway 的 `internal/config/config.go` 默认指向 `lszdevlop/LszAgent` 的 `data/model-catalog` 分支。此目录只提供模型能力和限额，供应商列表仍用各自的接口。

`scripts/generate-model-catalog.mjs` 对 Xiaomi 至少要求三个模型。Tencent 除原 Coding Plan 外从 Token Plan 补充 HY 系列，避免引入转售别名。腾讯分区至少四项。OpenAI 以 GPT-5.4 检查可关闭思考的模型。遇到分区异常先检查原始数据，再更新对应的完整性测试。

## 一、定制模块与职责

1. **`crates/agent-ui/src/lib/custom/lszCustomization.ts`**
   - 全局配置中心（共享 UI、桌面端、WebUI 均可引用）：
     - `LSZ_APP_NAME = "LszAgent"`：软件品牌名。
     - `LSZ_DISABLE_API_KEY_REVEAL = true`：全局禁用设置页“小眼睛查看明文 API Key”及复制明文密钥。
     - `LSZ_DISABLE_AUTO_UPDATE = false`：保留官方在线自动更新、版本公告弹窗及“关于”页检查更新能力（如需彻底禁用仅需改为 `true`）。
     - `LSZ_BUILTIN_PROVIDER` 定义默认接口。公开构建不内置 Key，用户可用邀请码快捷配置或自行填写 Key。私有构建可用 `VITE_LSZ_BASE_URL`、`VITE_LSZ_API_KEY` 和 `VITE_LSZ_PROVIDER_NAME` 覆盖默认值。
     - `LSZ_MODEL_SYNC_INTERVAL_MS = 5 * 60 * 1000`：后台定期拉取上游 `/models` 的间隔（默认 5 分钟，同时支持启动后、窗口切回前台、网络恢复时自动增量同步）。
     - `LSZ_AUTO_SYNC_USER_PROVIDERS = false`。内置定时同步检查供应商 ID、连接设置及凭据状态。即使用户自建的供应商与内置接口同址，也不自动轮询。
     - `decideLszInvitePending` 只在尚无供应商、无历史完成或内置接口记录时提供首次快捷配置。兼容 v1、v2 记录，不读取已保存的明文 Key。
     - `isLszInviteTarget` 限定自动配置和后台同步的目标。手动配置可以直接保存。`lszDefaultDestinationChanged` 让编辑器与 `prepareLszProviderUpdate` 在原默认地址改变时都避免转用隐藏的旧 Key。

2. **`crates/agent-gui/src/lib/custom/lszProviderSync.ts`**
   - **邀请码**　`verifyLszInviteCode` 只在预设地址验证。`persistLszInvite` 在保存队列内重新检查前端和后端，已有配置就停止写入。后端确认成功后记录完成，保存失败可以重试。弹窗位于 `LszInviteCodeDialog.tsx`，由 `App.tsx` 挂载。
   - **首次启动自动注入内置供应商**（仅当构建时提供了 Key）：不锁定固定默认模型（用户未手动选模型前保持“选择模型”状态，同时满足首次引导 `isAlreadyConfigured` 条件自动跳过新手引导）。
   - **完全兼容用户自行添加供应商**：用户可在“设置 → 模型服务”自由新增、编辑、删除任意供应商。
   - **后台定期同步模型列表**（`useLszPeriodicModelSync`）：定期调用 K-brain 模型发现接口拉取上游最新模型列表，仅在模型列表发生实际增减时无感更新状态；若当前选中的模型被上游下线，自动清空失效选择。

3. **`crates/agent-gui/src-tauri/src/custom.rs`**
   - Rust 侧品牌常量 `APP_NAME`、自动更新总开关 `DISABLE_AUTO_UPDATE` 以及全新数据目录首次启动前的 `config.json` 预置逻辑（同样支持编译期环境变量 `LSZ_BUILTIN_BASE_URL` / `LSZ_BUILTIN_API_KEY` 覆盖）。

---

## 二、合并上游后的检查清单

| 功能点 | 挂载文件 | 改动说明 |
|---|---|---|
| 软件名称 `LszAgent` | `crates/agent-ui/src/i18n/hostTranslations.ts`<br>`crates/agent-gui/src/i18n/{config,startupTranslations}.ts`<br>`crates/agent-gui/index.html`、`trayMenu.ts`、`src/agent-ui-adapters/sidebarChrome.tsx`（侧边栏左上角品牌名）<br>`crates/agent-gui/src-tauri/tauri*.conf.json`、`Info.plist`、`Makefile`<br>`crates/agent-gui/src-tauri/src/{lib.rs,services/tray.rs}` | 读取 `LSZ_APP_NAME` / `custom::APP_NAME` 并将打包 `productName` 设为 `LszAgent`（完全未改动千行大词表 `enUSCommon` / `zhCNCommon`） |
| 界面文案里的 LiveAgent → LszAgent | `crates/agent-ui/src/i18n/lszBrandText.ts`（新增）+ `hostTranslations.ts` 挂载 | 所有翻译文案（共享词表、功能命名空间、桌面端与 Gateway WebUI 的覆盖表）在进入宿主翻译表时统一替换；**保留**「LiveAgent 浏览器扩展 / browser extension」和数据目录名「LiveAgent 文件夹 / folder」。上游以后新增的文案自动生效，不用改词表 |
| README 文档 | `README.md`、`README.zh-CN.md` | 标题、介绍、安装包文件名改为 LszAgent，下载链接指向 `lszdevlop/LszAgent` 的 Releases，macOS 说明改为「未签名，首次打开执行 `xattr -cr`」，标题下注明基于上游 LiveAgent。按管理员要求删掉了上游的 QQ 交流群、「核心能力」下的产品宣传图（`product.webp`，图上印着 LiveAgent）、贡献者、Star History、「特别鸣谢」（LINUX DO）和「赞助商」（PackyCode、RightCode、Cubence）六块；**保留** Docker 镜像名和 `MIT © StackCairn` 许可声明（MIT 要求保留）。上游改 README 时合并可能冲突，按「上游内容 + 以上替换」解决。顶部横幅图 `docs/images/banner.webp` 上印着 LiveAgent，已从两份 README 中去掉（图片文件仍在仓库里，上游合并时若又加回来要再删） |
| 非翻译的界面字面量 | `agent-ui`：`ChatHistorySidebar.tsx`（WebUI 侧边栏品牌）、`AssistantReplyShareDialog.tsx`（分享图署名）<br>`agent-gui`：`useProjectTerminals.tsx`、`useSendChatTurn.ts`（报错文案）、`test/i18n/cjk-literal-allowlist.json`<br>`agent-gateway/web`：`index.html`、`app/constants.ts`、`lib/chatUi.ts`、`pages/{Login,SharedHistory,StatusDashboard}Page.tsx`<br>`src-tauri`：`commands/planning.rs`（日程测试通知标题）、`settings/backup_io.rs`（导出对话框文件类型）、`settings/cherry_import.rs`（导入提示） | 直接把字面量 `LiveAgent` 换成 `LszAgent`，行数不变（其中 `useSendChatTurn.ts`、`StatusDashboardPage.tsx`、`ChatHistorySidebar.tsx` 正卡在行数上限，不能加 import）。**刻意不改**：发给模型的提示词和工具说明、`<LiveAgentSkillFileRules>` 等标签、MCP `clientInfo`/`hostInfo`、`User-Agent`、字体名、诊断包标题（上游测试校验）、CC Switch 里的「LiveAgent」应用类型、日志 |
| 禁用小眼睛查看明文 Key | `crates/agent-ui/src/pages/settings/{ProviderCredentialRow,ProviderModal,ProviderModalView,SttSection}.tsx`<br>`crates/agent-gui/src/agent-ui-adapters/providerSettings.tsx` | 依据 `LSZ_DISABLE_API_KEY_REVEAL` 隐藏眼睛按钮、锁定 `type="password"` 并拦截 `revealStoredProviderApiKey` |
| 邀请码验证和保存 | `crates/agent-gui/src/App.tsx`、`crates/agent-gui/src/lib/custom/{LszInviteCodeDialog.tsx,lszProviderSync.ts}` | 保留 `saveInvite` 的串行保存和失败回传。仅当后端确认凭据后才写完成标记。 |
| 设置页改址和预览 | `crates/agent-ui/src/pages/settings/ProviderModal.tsx`、`crates/agent-gui/src/lib/kbrain/providerSettings.ts` | 编辑默认接口无需先清除邀请码。新地址可同次填入新 Key。新目标的模型发现和连接测试均省略旧 providerId，防止后端复用隐藏 Key。核对用量查询、刷新和保存。 |
| 内置接口与模型同步 | `crates/agent-gui/src/lib/settings/storage.ts`、`crates/agent-gui/src/App.tsx`、`crates/agent-gui/src-tauri/src/services/kbrain_backend.rs` | 检查初始化、定时同步和 `custom::prepare_kbrain_backend_dir`。当前沿用原接口，已有用户配置不自动换址。 |
| 更新公告不自动弹出 | `crates/agent-gui/src/App.tsx` | `useReleaseAnnouncementController` 的 `enabled` 前加 `LSZ_AUTO_SHOW_RELEASE_ANNOUNCEMENT &&`；公告会盖住邀请码弹窗并把它点掉。手动查看（设置 → 关于）不受影响 |
| 在线自动更新 | `crates/agent-gui/src-tauri/src/{custom.rs,commands/app/update.rs}`<br>`crates/agent-gui/src-tauri/tauri.conf.json`、`tauri.*.release.conf.json`<br>`crates/agent-gui/src/{App.tsx,pages/settings/AboutSection.tsx}` | 复用官方在线更新检测与安装规则，更新源指向公开仓库 `lszdevlop/LszAgent`，内置独立 Minisign 公钥验签并自动发布 `latest.json` |
| Android 独立版 | `crates/agent-mobile/android/app`、`crates/agent-mobile/test/android-smoke.mjs`、`scripts/release/build-android-release.sh` | 保留包名 `com.lszdevlop.lszagent`、中英文品牌和独立签名证书指纹。调试包后缀为 `.debug`。Kotlin 命名空间、协议字段和 WebView 用户代理与上游兼容。 |
| Android 内存页 | `scripts/release/build-android-backend.mjs`、`scripts/release/verify-android-alignment.sh`、`.github/workflows/mobile.yml` | Go 通过外部链接器生成 16 KB 对齐程序。检查 APK 内的两个 ELF，在 4 KB 和 16 KB 模拟器上分别运行。 |
| CI 自动构建安装包 | `.github/workflows/desktop-release.yml` | 产物名统一为 `LszAgent-*`，自动签名更新包并上传 `latest.json` 在线更新清单 |

---

2026-11-30 修复分支增加了备份凭据模块 `src-tauri/src/custom/backup_credentials.rs`，由备份快照的采集与还原入口调用。模型发现请求移到 `src/lib/kbrain/discoverProviderModels.ts`，设置 UI 和定时同步复用该入口。备份格式、兼容性与实测范围见 `docs/LSZAGENT_HANDOFF.md` 末节。

## 三、后续如何跟进上游同步更新

```bash
# 1. 首次添加上游远程仓库（仅需执行一次）
git remote add upstream https://github.com/Stack-Cairn/LiveAgent.git

# 2. 拉取上游最新代码并合并（或 rebase）
git fetch --no-tags upstream main
git merge upstream/main
# 若更习惯线性历史，也可使用：git rebase upstream/main

# 3. 运行本地门禁校验确保升级后无异常
pnpm install --frozen-lockfile
pnpm check:ui-boundaries && pnpm typecheck:ui && pnpm typecheck:gui && pnpm lint
node --test crates/agent-gui/test/custom/lsz-customization.test.mjs \
  crates/agent-gui/test/custom/lsz-invite-dialog.test.mjs \
  crates/agent-gui/test/settings/provider-modal-stored-key-autofetch.test.mjs
```

---

## 四、发版状态与发布入口

[v2.0.48](https://github.com/lszdevlop/LszAgent/releases/tag/v2.0.48) 合并上游 LiveAgent 至 `29cc1862`。常规 CI 和 [Mobile](../.github/workflows/mobile.yml) 用于验证。正式发布使用 [Desktop Release](../.github/workflows/desktop-release.yml)，同一标签还会触发 [Gateway Docker](../.github/workflows/gateway-docker.yml)。[版本说明](releases/v2.0.48.md)同时用于发布页和桌面更新。

获准发版后，按[交接文档第 4.3 节](LSZAGENT_HANDOFF.md)核对新版本号和目标提交，只推送本次版本标签。私有构建如内置凭据，不得公开上传相关安装包。
