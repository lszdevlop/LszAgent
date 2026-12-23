# LszAgent 项目完整交接文档（Handoff Guide）

> [!IMPORTANT]
> **2026-12-23 · [v2.0.48](https://github.com/lszdevlop/LszAgent/releases/tag/v2.0.48)**　基于 LiveAgent v2.0.46，合并至 [上游主分支 29cc1862](https://github.com/Stack-Cairn/LiveAgent/commit/29cc1862ce1ec385bbbfdf0f1cbc1b4b4cc5f3be)。新增 Android 独立版和连接诊断。见[更新说明](releases/v2.0.48.md)。

## 模型目录维护

桌面端和 Gateway 默认读取本仓库 `data/model-catalog` 分支。客户端保留自定义来源、缓存和内置快照。v2.0.48 内置 13 个分区、202 条模型元数据。小米下限 3 条，腾讯下限 4 条。排查刷新时同时检查 Publish Model Catalog 与 Update Model Catalog 的生成步骤。

## 当前进度与接手顺序

1. 核对当前工作区、`origin/main` 和目标标签。查看 [Desktop Release](https://github.com/lszdevlop/LszAgent/actions/workflows/desktop-release.yml) 和 [在线更新清单](https://github.com/lszdevlop/LszAgent/releases/latest/download/latest.json) 确认发布状态。
2. 保留第 1 节的默认 Base URL。L02 的 HTTPS 切换已撤回，明文传输风险仍在。
3. 合并上游前先看[定制说明](LSZAGENT_CUSTOMIZATION.md)和第 4.1 节。重点检查共享设置页、桌面端保存队列和 K-brain 写入。

### v2.0.48 回归要点

- 桌面端沿用下方 v2.0.47 回归项。连接测试、发现模型和用量查询都要验证新地址不会使用旧的隐藏 Key，撤销地址编辑可以继续使用原设置。
- Android 运行本地 K-brain 和 Gateway，使用 WebUI 的模型服务设置。正式包 `com.lszdevlop.lszagent` 与调试包分开安装。验证中英文启动页、通知、聊天、命令执行、进程恢复和重启。iOS 只测试源码及模拟器构建。
- 发版前检查 Mobile、CI、Desktop E2E。对照 [Android 签名配置](operations/deployment.md) 及 `scripts/release/build-android-release.sh` 校验证书、版本、包名和内置程序。已有用户更新必须沿用原证书。
- v2.0.48 的首个 Android 包 `versionCode=29966872` 仅按 4 KB 对齐。16 KB 兼容包由标签之后的 Android 构建修复生成，沿用版本名和证书，内部版本码更高。用 [Mobile 工作流](operations/deployment.md#android-单独重建)复现。原标签仍对应桌面包与 Gateway。

### v2.0.47 回归要点

| 范围 | 预期行为 |
| --- | --- |
| 启动 | 只在没有供应商、没有旧记录的首次配置中提供邀请码。更换 Key、清空 Key 或修改接口都不会要求重填。 |
| 手动配置 | 可直接保存地址、协议、请求头、代理和用量查询。改到新地址时，用户可以在同一次编辑中填入新 Key，原默认接口的隐藏 Key 不随地址迁移。 |
| 快捷配置 | 验证期间若已添加供应商，保留用户设置并结束弹窗。写入失败可重试，后端确认后才记为已完成。 |
| 本地集成 | 使用锁定版本的 K-brain 和两个本地模拟接口验证首次配置、修改、重启和凭据隔离。使用临时测试数据。 |

### v2.0.46 历史验证

| 范围 | 结果 |
| --- | --- |
| 隔离回归 | GUI 180/180，WebUI 103/103，本地 K-brain 集成 9/9。模型发现用模拟响应，保存失败用模拟 503，成功写入和重启读取使用真实的临时 K-brain。未使用真实邀请码验证 CPA 对话。 |
| [CI #15](https://github.com/lszdevlop/LszAgent/actions/runs/48934650974) | 13 个任务通过，只有面向 PR 的变更检测跳过。GUI 5,176 项通过、14 项跳过，WebUI 1,033 项通过。Tauri 选测 228 项通过、3 项忽略。Linux、macOS 和 Windows 的桌面 Gateway 检查均通过。 |
| [Desktop E2E #26](https://github.com/lszdevlop/LszAgent/actions/runs/48934651007) | Linux WebKitGTK 下 7 个文件、10 个用例全部通过。该记录对应上述代码提交，未生成正式安装包。 |

---

## 1. 项目与环境资产总览

| 资产项 | 详情 |
| --- | --- |
| **软件品牌名称** | `LszAgent`（本版 `v2.0.48`，上游基线 `29cc1862`。版本历史见第 6 节） |
| **GitHub 仓库（`origin`）** | https://github.com/lszdevlop/LszAgent （Public 公开仓库，同时作为在线自动更新源，默认分支：`main`） |
| **上游开源仓库（`upstream`）** | https://github.com/Stack-Cairn/LiveAgent.git |
| **正式 Release 下载页** | [查看最新正式版](https://github.com/lszdevlop/LszAgent/releases/latest) |
| **成功发版 Actions 记录** | https://github.com/lszdevlop/LszAgent/actions/workflows/desktop-release.yml （按标签查看各版本构建） |
| **源码目录** | [仓库根目录](../)，已有工作区可能仍使用 `LiveAgent` 目录名 |
| **历史安装包** | 原工作区的 `dist-release` 只留有 v2.0.39 的 Windows 旧包。交付请以 GitHub Releases 为准。 |
| **早期解包重打包方案** | 与源码目录同级的 `liveagent-custom-installer` 仅作留档。 |

### 内置第三方供应商参数（当前生效值）
- **供应商 ID / 显示名**：`lsz-builtin` / `默认接口`
- **协议类型**：`type: "codex"` + `api: "openai-responses"`（原生支持推理、多模态视觉与联网工具；同时兼容 `/v1/chat/completions`）
- **Base URL**：`http://142.91.102.27:8317/v1`
- **API Key**　公开安装包不带 Key。用户可用邀请码快捷配置默认接口，也可自行添加模型服务。详见第 4.1 节。
- **默认模型策略**：**不指定静态默认模型**（首次安装进入对话页显示“选择模型”，由用户自行从实时列表中挑选；选定后自动记忆）
- **模型列表自动同步**：启动即同步 + 后台每 `5` 分钟轮询 `/v1/models` + 窗口切回前台 / 网络恢复时触发（带 `60` 秒最小防抖间隔）
- **在线自动更新**：已启用官方在线更新程序，默认检测仓库为 `lszdevlop/LszAgent`（支持稳定版 / 预发布通道、`latest.json` 自动签名校验一键升级与版本更新公告）

---

## 2. 安装包清单（v2.0.48）

请以 [GitHub Release](https://github.com/lszdevlop/LszAgent/releases/tag/v2.0.48) 上的实际文件和大小为准。在线更新还会用到 `latest.json` 和 macOS 的 `.app.tar.gz` 更新包。

| 平台 | 产物文件 | 使用备注 |
| --- | --- | --- |
| **Windows x64** | [LszAgent-v2.0.48-Windows-x64-Setup.exe](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Windows-x64-Setup.exe) | 主力安装包（内置在线自动更新）；无 Windows 代码签名，SmartScreen 拦截时点「更多信息 → 仍要运行」 |
| **Windows x64** | [LszAgent-v2.0.48-Windows-x64.msi](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Windows-x64.msi) | 企业部署 MSI 安装包 |
| **Windows x64** | [LszAgent-v2.0.48-Windows-x64-portable.zip](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Windows-x64-portable.zip) | 免安装便携压缩包 |
| **macOS (Apple Silicon)** | [LszAgent-v2.0.48-macOS-aarch64.dmg](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-macOS-aarch64.dmg) | 未配置苹果开发者证书，首次打开若遇拦截请执行：`xattr -cr /Applications/LszAgent.app` |
| **macOS (Intel)** | [LszAgent-v2.0.48-macOS-x64.dmg](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-macOS-x64.dmg) | 同上 |
| **Linux x64** | [LszAgent-v2.0.48-Linux-x86_64.AppImage](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Linux-x86_64.AppImage) | 基于 Ubuntu 22.04 (`GLIBC <= 2.35`) 构建，兼容 Ubuntu 22.04+ / Debian 12+ |
| **Linux x64** | [LszAgent-v2.0.48-Linux-x86_64.deb](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Linux-x86_64.deb) | Debian / Ubuntu 原生包 |
| **Linux x64** | [LszAgent-v2.0.48-Linux-x86_64.rpm](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Linux-x86_64.rpm) | RHEL / Fedora / Rocky 原生包 |
| **Android ARM64** | [LszAgent-v2.0.48-Android-arm64.apk](https://github.com/lszdevlop/LszAgent/releases/download/v2.0.48/LszAgent-v2.0.48-Android-arm64.apk) | Android 8 起，独立签名。后续同包名、同证书覆盖安装。 |

---

## 3. 解耦定制架构与代码地图

```mermaid
flowchart LR
    subgraph Custom["独立定制层 (零上游冲突)"]
        C1["lszCustomization.ts (共享配置与开关)"]
        C2["lszProviderSync.ts (注入与定时同步)"]
        C3["custom.rs (Rust 预置配置与开关)"]
    end

    subgraph Host["客户端宿主 (仅 1-4 行轻量挂载)"]
        UI["agent-ui 设置页与多语言"]
        GUI["agent-gui 状态存储与生命周期"]
        Tauri["src-tauri 托盘 / 更新器 / K-brain 启动器"]
    end

    subgraph Runtime["本地运行与上游接口"]
        KB["K-brain 边车 (~/.liveagent/kbrain/config.json)"]
        API["第三方接口 (142.91.102.27:8317/v1)"]
    end

    C1 --> UI
    C1 --> C2
    C2 --> GUI
    C3 --> Tauri
    Tauri --> KB
    GUI --> KB
    KB --> API
```

### 3.1 三个核心定制文件（后续修改优先只动这里）
1. [lszCustomization.ts](../crates/agent-ui/src/lib/custom/lszCustomization.ts)
   - 定义 `LSZ_APP_NAME`、`LSZ_DISABLE_API_KEY_REVEAL`、`LSZ_DISABLE_AUTO_UPDATE`、`LSZ_BUILTIN_PROVIDER`、`LSZ_MODEL_SYNC_INTERVAL_MS` 以及用户手选模型状态持久化工具函数。
2. [lszProviderSync.ts](../crates/agent-gui/src/lib/custom/lszProviderSync.ts)
   - 负责首次启动兜底注入内置供应商、抑制 K-brain 自动字典序默认模型（`resolveLszEffectiveSelectedModel`）、记录用户主动选模（`recordLszModelSelectionChange`）以及后台定时拉取上游 `/models`（`useLszPeriodicModelSync`）。
3. [custom.rs](../crates/agent-gui/src-tauri/src/custom.rs)
   - 定义 Rust 端 `APP_NAME` 和 `DISABLE_AUTO_UPDATE`。只有构建时提供了初始凭据、目标配置不存在且未禁用预置，才在 K-brain 启动前写入初始配置。该路径不会改写已有用户的接口地址。

### 3.2 配套测试与 CI 工作流
- 邀请码与模型同步单测见 [lsz-customization.test.mjs](../crates/agent-gui/test/custom/lsz-customization.test.mjs) 和 [lsz-invite-dialog.test.mjs](../crates/agent-gui/test/custom/lsz-invite-dialog.test.mjs)。
- 设置页回归见 [provider-modal-api-key-mask.test.mjs](../crates/agent-gui/test/settings/provider-modal-api-key-mask.test.mjs) 和 [provider-modal-stored-key-autofetch.test.mjs](../crates/agent-gui/test/settings/provider-modal-stored-key-autofetch.test.mjs)。
- 全平台打包发布流水线：[desktop-release.yml](../.github/workflows/desktop-release.yml)

---

## 4. 常见运维操作手册

### 4.1 可选的邀请码快捷配置

- **首次使用**　用户可输入管理员提供的邀请码，或点「稍后」前往「设置 → 模型服务」自行配置。选择「稍后」且仍未配置的用户，下次启动还会看到这个选项。
- **不再提示**　只要已有任意模型服务，或保留了 `lszagent.invite-code-set.v1`、`lszagent.invite-code-set.v2`、`lszagent.builtin-provider-seeded.v1` 记录，就跳过邀请码。判断时不读取明文 Key。标记只控制弹窗，接口仍按各自的凭据处理请求。
- **首次保存**　[LszInviteCodeDialog.tsx](../crates/agent-gui/src/lib/custom/LszInviteCodeDialog.tsx) 通过 `verifyLszInviteCode` 在预设地址验证并获取模型。[App.tsx](../crates/agent-gui/src/App.tsx) 将 `persistLszInvite` 排入保存队列。仅在界面和后端都没有供应商时创建默认接口，后端确认已配置凭据后才记录完成。验证或保存失败可以重试。
- **手动修改**　在「设置 → 模型服务」直接修改接口和 Key。编辑原默认接口的地址、模型列表地址或用量查询地址时，原来隐藏的 Key 不自动带往新地址。改回原地址可恢复未提交的草稿。只改协议、请求头或代理可以保留已有 Key。
- **私有构建**　设置 `VITE_LSZ_API_KEY` 和 `LSZ_BUILTIN_API_KEY` 后不弹邀请码。不要公开上传带 Key 的安装包。

### 4.2 同步上游 `Stack-Cairn/LiveAgent` 最新版本
```bash
# 在待同步的 LszAgent 副本中执行
cd "$(git rev-parse --show-toplevel)"

# 1. 拉取上游最新代码（不要带 --tags：本仓库自己的 v2.0.39 标签与上游同名标签指向不同提交，
#    带 --tags 会报 would clobber existing tag；本地已设 remote.upstream.tagOpt=--no-tags）
git fetch upstream
git log --oneline main..upstream/main   # 为空表示上游没有新提交，无需合并

# 2. 合并上游 main 分支
git merge upstream/main

# 3. 执行全套静态门禁与定制单元测试
#    服务器上没装 pnpm，下面的 pnpm 都写成 npx -y pnpm@10.32.1（与 package.json 的 packageManager 一致）
pnpm install --frozen-lockfile
pnpm check:ui-boundaries && pnpm typecheck:ui && pnpm typecheck:gui && pnpm typecheck:webui
pnpm lint && pnpm check:knip && pnpm check:file-size
pnpm test:webui   # Gateway WebUI，约 100 秒，应全部通过
node --test crates/agent-gui/test/custom/lsz-customization.test.mjs \
  crates/agent-gui/test/custom/lsz-invite-dialog.test.mjs \
  crates/agent-gui/test/settings/provider-modal-stored-key-autofetch.test.mjs \
  crates/agent-gui/test/settings/provider-modal-api-key-mask.test.mjs \
  crates/agent-gui/test/i18n/translations.test.mjs \
  crates/agent-gui/test/i18n/no-cjk-ui-literals.test.mjs

# 4. 推送到 origin（lszdevlop/LszAgent，公开仓库）
git push origin main
```

**合并前先看上游改了什么**：`git log --format='%h %ad %s' --date=short main..upstream/main`、`git diff --stat main...upstream/main`；
与我们改过的文件是否重叠：`comm -12 <(git diff --name-only <上游基点> main | sort) <(git diff --name-only <上游基点> upstream/main | sort)`；
不动工作树试合并：`git merge-tree --write-tree --name-only main upstream/main`（只输出一个树哈希即无冲突）。
K-brain 版本变化时，到 Stack-Cairn/K-brain 比较两个 `sourceRevision`，确认没动 `config.json` 结构（见第 5 节第 1 条）。

**GUI 前端测试**　先运行 `pnpm test:gui` 或检查对应提交的两个 CI 分组。近期已完整跑通。若在小内存环境遇到长时间无输出，按文件定位。
可在 `crates/agent-gui` 下对 `test/` 中除 `test/backend/` 外的每个 `*.test.mjs` 运行 `timeout 240 node --test <文件>`。建议并发不超过 2，并避开 Rust 编译。
对比基线时分别记录通过、失败和跳过项。若有失败，在同版本的未改动副本中复跑同一用例，再判断是否由本地改动引入。

### 4.3 触发编译并发布新版本安装包（含在线自动更新）

> 先确认 HEAD 是目标提交，核对新的版本号和上游基线，再将 `VERSION` 和 `UPSTREAM_VERSION` 设为对应的带 `v` 版本号。不要批量推送上游标签。

**版本号规则（2026-11-30 起）**：LszAgent 独立编号，每次发版在上一个 LszAgent 版本上递增补丁号（v2.0.40 → v2.0.41 → v2.0.42…），不再跟上游版本号对齐；在 GitHub Release 说明开头写明「基于上游 LiveAgent vX.Y.Z」。不能用四段号（如 `2.0.40.1`，发版脚本只认 `X.Y.Z` 语义化版本）；不要用带 `-` 的预发布后缀（如 `2.0.40-lsz.1`，比 `2.0.40` 还小且会被稳定通道过滤，客户端收不到更新）；`+N` 构建号未验证（文件名带 `+`），不用。

仓库 Actions Secrets 中已配置专属 Tauri 更新器签名密钥（`TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`、`TAURI_UPDATER_PUBLIC_KEY`），且对应公钥已写入 [tauri.conf.json](../crates/agent-gui/src-tauri/tauri.conf.json)。

```bash
# 版本号需符合语义化版本（vX.Y.Z），Desktop Release 会自动签名更新产物并上传 latest.json
# 已安装旧版 LszAgent 的客户端会自动从 lszdevlop/LszAgent/releases.atom 检测到新版本并提示一键更新
# 提交标签前准备 docs/releases/<版本标签>.md，工作流会同时用于发布页和 latest.json
git tag -a "$VERSION" -m "LszAgent $VERSION (based on upstream LiveAgent $UPSTREAM_VERSION)"
git push origin "refs/tags/$VERSION"    # 只推送本次标签

# 确认在线更新清单已指向新版本
curl -sL https://github.com/lszdevlop/LszAgent/releases/latest/download/latest.json | jq -r .version
```
推一个 `v*` 标签会同时触发 **Desktop Release**（桌面端及 Android ARM64）和 **Gateway Docker** 两个工作流。
服务器上装了 Rust（rustup），可以本地跑 `cargo test --lib`（在 `crates/agent-gui/src-tauri` 下）。主包 `liveagent` 编译时单个 rustc 要近 3 GB 内存，在小内存机器上要关掉调试信息和增量编译、只开一个任务，并用 cgroup 限内存，超了只杀编译不拖垮机器：
`systemd-run --scope -E CARGO_PROFILE_DEV_DEBUG=0 -E CARGO_PROFILE_TEST_DEBUG=0 -E CARGO_INCREMENTAL=0 -p MemoryMax=3300M -p MemorySwapMax=0 cargo test --lib -j 1`。
不要和其他测试同时跑。也可以交给 CI：`ci.yml` 在推送 `main` 和 PR 时会跑 Rust。
也可在 GitHub 仓库页面进入 **Actions → Desktop Release → Run workflow** 手动输入已有 Tag 触发重编。日常若只推送文档或非发布代码且不想消耗私有仓库 Actions 分钟数，可在提交信息末尾加上 `[skip ci]`。

---

## 5. 接手必读：历史踩坑记录与工程红线

> [!WARNING]
> 上游仓库设有极其严格的代码规范、包边界与大文件体积门禁，二次开发时请务必避开以下已验证的坑点：

1. **K-brain `config.json` 字段严格校验（错字段会导致后端无法启动）**
   - `K-brain` Go 后端解析 `~/.liveagent/kbrain/config.json` 开启了严格未知字段拒绝（`DisallowUnknownFields`）。
   - 模型最大输出 Token 字段名在落盘 `config.json` 中**必须写 `maxTokens`**（绝对不能写成前端类型里的 `maxOutputToken`，否则 `k-brain backend -prepare-storage` 会直接报 `json: unknown field "maxOutputToken"` 退出）。
2. **K-brain 空默认模型自动填充机制**
   - 调用 `K-brain` 的 `PUT /v1/settings` 保存供应商时，即使传入 `defaultProvider: ""` / `defaultModel: ""`，`K-brain` 仍会自动按字母序把第一个模型填回 `defaultModel`。
   - 因此前端必须保留 [lszProviderSync.ts](../crates/agent-gui/src/lib/custom/lszProviderSync.ts) 中的 `resolveLszEffectiveSelectedModel`，在 `localStorage` 标记 `lszagent.user-selected-model.v1` 未置位前屏蔽该自动回填，从而真正实现“不指定默认模型”。
3. **超大文件行数门禁（`pnpm check:file-size`）**
   - [file-size-allowlist.json](../scripts/budgets/file-size-allowlist.json) 锁定了 50 个超过 1500 行的历史文件（如 `enUSCommon.ts`、`zhCNCommon.ts`、`ProviderModalView.tsx`、`kbrain_backend.rs`），行数增加会直接报错。
   - 改应用名等文案请继续在 [hostTranslations.ts](../crates/agent-ui/src/i18n/hostTranslations.ts) 中覆写键值，切勿直接增删 `enUSCommon.ts` / `zhCNCommon.ts`。
4. **前端源码禁中文字符串门禁（`no-cjk-ui-literals.test.mjs`）**
   - AST 检查会拦截前端源码（不含 `i18n/`）中的任何中文字符及 `\uXXXX` 中文转义字面量。若需在纯逻辑模块放置中文回退名，请使用 `String.fromCharCode(...)` 或走 i18n 字典。
5. **Rust 托盘菜单与 macOS 无证书签名细节**
   - Tauri `Menu::with_items(app, &menu_items)` 动态拼装菜单切片时，`PredefinedMenuItem::separator(app)?` 必须先绑定具名局部变量（见 [tray.rs](../crates/agent-gui/src-tauri/src/services/tray.rs)），不可在 `vec![...]` 内取临时值引用（会触发 `rustc E0716`）。
   - GitHub Actions 未配置 `APPLE_SIGNING_IDENTITY` 密钥时，构建无签名 `.app` 必须执行 `env -u APPLE_SIGNING_IDENTITY`，否则空字符串环境变量会让 `tauri-bundler` 调用 `codesign -s ""` 导致打包失败（已在 [desktop-release.yml](../.github/workflows/desktop-release.yml) 中处理妥当）。

---

## 6. 版本记录

| 版本 | 日期 | 基于上游 | 主要内容 |
| --- | --- | --- | --- |
| v2.0.39 | 2026-11-26 | LiveAgent v2.0.39（`bc9bd8f8`） | 首个 LszAgent 版本：改名、内置供应商与模型同步、禁止查看明文 Key、在线更新改从本仓库取 |
| v2.0.40 | 2026-11-29 | LiveAgent v2.0.40（`4a6d07e5`） | 合并上游 9 个提交（`@` 引用同工作区其他会话、新会话标题更可读、侧边栏按钮偏移修复、K-brain 0.107.50），合并提交 `8f0ba1b0`，无冲突 |
| v2.0.41 | 2026-11-30 | LiveAgent v2.0.40 | 界面名称统一改为 LszAgent（`f0516acf` 侧边栏品牌、`dd323866` 全部翻译文案与界面字面量，机制见 LSZAGENT_CUSTOMIZATION.md）；保留「LiveAgent 浏览器扩展」和数据目录名「LiveAgent」。从这一版起采用独立编号 |
| v2.0.42 | 2026-11-30 | LiveAgent v2.0.40 | 邀请码代替内置共用 Key（`sk-Lsz` 开头，先验证再保存）；配置备份不再带密钥；迟到的模型列表不覆盖已改的供应商 |
| v2.0.43 | 2026-11-30 | LiveAgent v2.0.40 | 邀请码只问全新安装和还在用内置「默认接口」的用户（v2.0.42 会问所有人，也挡住了桌面 E2E）；修 CI 的 import 顺序；调高桌面启动 JS 体积预算 |
| v2.0.44 | 2026-12-03 | LiveAgent v2.0.41（`596e8274`） | 合并上游 2 个提交，只把 K-brain 升到 0.107.51（`8c75c88b`）：修复带工具调用的回合在回复输出完后被误判 `session history changed in another process`、整轮失败且回复不落盘（K-brain 0.107.45 起引入，v2.0.39～v2.0.43 都受影响）；重新加载后联网搜索来源不再丢失；会话文件新增可选字段 `history_stamp`，旧版本读取时忽略。未动 `config.json` 结构。合并提交 `14de99a9`，无冲突 |
| v2.0.45 | 2026-12-10 | LiveAgent v2.0.44（`c7035eeb`） | 合并上游 41 个提交（合并提交 `471ce47a`，无冲突）：子会话（模型开子会话、回报父会话）、会话职位与职位调度、子会话审批回到发起端、职位头像图标、K-brain 0.107.54（`acdf3ac7`，`config.json` 只多了一个可选的搜索服务值 `tinyfish`，结构没变）。另含两个本地修复：更新公告不再自己弹出（`8deb5f53`）、已存个人 Key 的老用户不再被问邀请码（`24729189`）。2026-12-10 验证：静态门禁 7 项、定制单测 21 项、WebUI 1033 项、GUI 752 个文件 5183 项（0 失败、14 跳过）、Rust `--lib` 1386 项全部通过；7 个与上游都改过的文件里定制都保留了。同时修好 Gateway 的 3 个 Go 测试（`9b749d57`）：11-30 把网页标题改成 LszAgent Gateway 后它们一直在查旧标题，CI 的 Gateway 项从那时起每次都失败，这次起 CI 全绿 |
| v2.0.46 | 2026-12-12 | LiveAgent v2.0.44（`c7035eeb`） | 代码审查第一批修复（`d46f02b6`）：L01 邀请码只发给「默认接口」原地址，地址、请求头、代理或用量查询被改过时拒绝使用并提示恢复；L05 后端确认保存后才标记邀请码已设置，失败可重试；邀请码输入框改密码样式。邀请码标记升到 v2，老用户靠已保存的 Key 自动识别。L02（改 HTTPS）撤回。CI #15、Desktop E2E #26 通过 |
| v2.0.47 | 2026-12-15 | LiveAgent v2.0.44（`c7035eeb`） | 邀请码改为首次快捷配置，允许直接编辑默认接口和 Key。包含模型目录刷新修复（`3147d9b9`）。 |
| v2.0.48 | 2026-12-23 | LiveAgent v2.0.46 后主分支（`29cc1862`） | K-brain v0.107.56、独立签名的 Android ARM64、连接诊断、超时与短摘要修复。保留可选邀请码和混元模型。 |

## 7. 已知问题

1. v2.0.39 交接时曾记录 47 个 GUI 测试失败。本修复分支已经消除后台同步对设置 UI 的依赖，存储套件 24 项及本次所选其他前端回归均通过。2026-11-30 在 Linux 上重跑：前端 4910 项 0 失败（先前 6 项失败是测试期望没跟着定制改，已更新：3 项预置「内置供应商已初始化」标记，3 项改为期望 LszAgent 文字）。Rust `--lib` 1371 项全部通过（编译前要在 `src-tauri/binaries/` 放 `k-brain`、`k-brain-computer`、`liveagent-gateway` 三个空占位文件）。
2. **CUA 自我保护的提示文字仍写「允许操作 LiveAgent 自身」**（`crates/agent-gui/src/lib/tools/cuaSelfGuard.ts`，发给模型的提示），设置页的同一开关已显示为「允许操作 LszAgent 自身」。只是文字不一致：该保护按进程号/窗口编号识别自身，与名称无关。
3. **旧版凭据与传输**　历史版本的共用凭据需在服务端管理。当前客户端仍保留原 HTTP 地址，传输内容可能被读取。L02 已暂缓，后续若重新评估，应先验证真实入口的证书和兼容性，再决定是否迁移。
4. 刻意没改名的地方（改了可能影响功能或上游测试）：发给模型的提示词和工具说明、`<LiveAgentSkillFileRules>` 等标签、MCP `clientInfo`/`hostInfo`、`User-Agent`、字体名、诊断包标题、日志、CC Switch 里叫「LiveAgent」的应用类型。

## 2026-11-30 代码审查修复交接

修复分支 `fix/review-priorities-20261130` 基于 `286e1926`，代码提交 `323c7c78`。此批按独立分支交付；未生成发行版。内置模型服务的 HTTP 地址按运营方决定暂缓处理。

- **配置备份**。快照 schema 升到 v3。普通导出、WebDAV 上传及导入前的本地备份使用同一个采集入口，移除 STT 密钥、旧 SQLite 供应商记录的凭据、自定义请求头和可能携带凭据的用量查询脚本。新设备导入后需自行配置这些项目。还原时，在匹配的本地配置上保留本机凭据；目标改变时不把旧凭据带给新的目标。v1/v2 仍可导入，已有旧备份的内容不受此次更新影响。此改动专门处理模型供应商和 STT，其他备份域沿用现有格式。
- **模型发现**。`lszProviderSync.ts` 将异步结果绑定到发起请求时的供应商对象。编辑、删除或重建供应商后，迟到结果会丢弃，可由下一轮重新同步。`src/lib/kbrain/discoverProviderModels.ts` 是设置 UI 和后台轮询共享的无 UI 依赖入口。
- **合并上游时**。凭据规则与单测集中于 `src-tauri/src/custom/backup_credentials.rs`。核对 `backup_snapshot.rs` 的采集、导入钩子和 schema 版本。如果上游新增凭据字段或导出入口，应核对相应字段的导出与跨设备还原行为。
- **验证记录**。52 项相关前端测试通过，包含存储套件 24 项。Rust 3 项通过，覆盖凭据过滤、端点变更和两个 SQLite 内存数据库之间的完整备份往返。本次用隔离 Rust 测试工程编译实际备份、序列化与 SQLite 读写逻辑；未编译整个 Tauri 图形应用。GUI TypeScript、UI 依赖边界和源文件大小检查均通过。
