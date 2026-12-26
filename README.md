# Ink & Blades（三国杀 DIY 社区）

基于 **Node.js + SQLite** 原生服务端内核与 **Tauri 2 + Vue 3 + TypeScript** 双端客户端重构的社区与即时通讯平台。服务端业务模块原样保留，Windows 桌面端与 Android 移动端共用同一套前端界面，通过 `src/adapters/*` 隔离平台差异。

---

## 发布前检查

在仓库根目录运行 `node check-release.mjs`。脚本串行执行根目录所有 `test-*.mjs`，包括 SQLite 空库迁移、服务端回归、移动导航和原生安装资源清单检查，再独立构建客户端并校验已有热更新包。任一阶段失败时返回非零退出码，跳过可选打包。脚本不会刷新热更新包、上传文件或部署服务器。

先安装 `apps/client` 依赖。移动导航测试默认使用 Edge，也可通过 `INK_BROWSER` 指定浏览器通道。若缺少 Playwright，在根目录运行 `npm install --prefix desktop/dist/test-tools --no-save --ignore-scripts playwright-core@1.66.1`。

| 命令 | 范围 |
| --- | --- |
| `node check-release.mjs --tests-only` | 仅运行回归测试 |
| `node check-release.mjs --native` | 默认检查并构建 C# 原生 MSI 和 EXE |
| `node check-release.mjs --windows` | 默认检查并构建 Tauri Windows MSI 和 EXE |
| `node check-release.mjs --android` | 默认检查并构建、验签 Android 正式 APK |

打包参数可以组合使用，例如 `node check-release.mjs --windows --android`。请在 Windows 上配置对应工具链。原生打包默认使用本机 Tauri 缓存中的 WiX 3.14.1 和 NSIS 3.13，可设置 `INK_WIX_DIR` 和 `INK_MAKENSIS` 指定 WiX 目录和 makensis.exe 路径。Android 使用已有发布签名配置，不自动切换测试证书。

## 双端发布与升级验证

在 Windows 发布机的仓库根目录运行。网页、Windows、Android、Rust 工程和 C# 原生版分别维护版本。双端发布取 Windows、Android 和 Rust 三者最高版本，递增一次补丁号并同步两端、Cargo.toml、Cargo.lock 和兼容字段。已发布的不同版本保留原编号。旧接口的 `nativeVersion` 跟随 Android，客户端优先读取 `platformVersions`。网页更新先按原流程制作并提交热更新包。

| 命令 | 操作 |
| --- | --- |
| `node release.mjs --versions` | 汇总七处版本并检查清单与锁文件 |
| `node release.mjs` | 检查清单并预览版本，不改文件 |
| `node release.mjs --publish` | 串行构建双端、验签、生成清单、运行测试、提交版本、推送标签、发布三个 GitHub 附件并推送 main |
| `node release.mjs --resume` | 在发布提交上复用原包，重新验证后继续推送和上传 |
| `node release.mjs --verify-local desktop/dist/release-110-108` | 示例，检查本地目录内当前版本的三份安装包及 APK 证书、包名、架构、版本码 |
| `node release.mjs --verify-online` | 服务器执行 `sudo ink-admin update` 后，按官网接口返回的路径逐一下载并核对 SHA-256 |

发布前确认 main 已同步，已跟踪文件无改动，GitHub 已登录。可设置 `INK_RELEASE_NOTES`。未配置 Git 身份时发布提交使用自动署名 Ink & Blades Release。安装包保存在 `desktop/dist/<发布标签>/`，请保留到发布成功。构建和检查失败时恢复版本及清单，网络中断后使用续发命令。服务器部署仍由运维执行。

Android 旧版沿用本机 `apps/client/src-tauri/gen/android/debug.keystore`。仅在未配置外部签名且该密钥已存在时，发布脚本才使用它。无论何种来源都需要匹配已上线证书。请单独安全备份密钥，切勿提交。独立的 `check-release.mjs --android` 仍要求显式签名配置。

### 覆盖安装验证

发布流程在临时数据库和无头 Edge 中运行 `test-mobile-navigation.mjs --upgrade`，从 1.0.83 登录并加载当前网页，检查用户、登录令牌与浏览器存储。需要完整 Git 历史，可通过 `INK_PREVIOUS_COMMIT` 指定旧版提交哈希。

原生安装单独验证。仅在干净的一次性 Windows 虚拟机中，以管理员权限从完整仓库运行以下示例。把相邻两版官方原包放入工作目录，文件名保持不变。EXE 和 MSI 分别从干净快照开始。APK 使用全新、兼容 ARM 的 Android 模拟器。

```powershell
$script = 'apps/client/scripts/test-upgrade.ps1'
& $script -Isolated -Format exe -Old .\InkBlades_1.0.9_x64-setup.exe -New .\InkBlades_1.0.10_x64-setup.exe
& $script -Isolated -Format msi -Old .\InkBlades_1.0.9_x64_zh-CN.msi -New .\InkBlades_1.0.10_x64_zh-CN.msi
& $script -Isolated -Format apk -Emulator emulator-5554 -Old .\InkBlades_1.0.7_android.apk -New .\InkBlades_1.0.8_android.apk
```

脚本先验证新旧包哈希，再安装旧版。按提示使用测试账号、创建草稿并彻底退出，脚本覆盖安装并检查版本。Windows 还比对安装前后本地存储文件。最后人工确认登录状态、UID 和草稿。测试完成后还原虚拟机快照。

## 目录结构

```text
Ink-Blades/
├── Ink & Blades-服务器/        # Node HTTP + node:sqlite 服务端与 SQL 迁移 (0000~0021)
│   ├── server.mjs              # 入口服务（CORS、限流、Bearer 双通道兼容、/health、旧前端下线开关）
│   ├── client-updater.mjs      # 客户端热更新清单（/api/client/update）与热更静态包分发（/client-hot/*）
│   ├── site.mjs                # 服务端静态资源与接口内核（默认不打包新客户端）
│   ├── chat-enhancements.mjs   # 阶段 2/6：撤回、已读回执、@提醒、私聊偏好、聊天图片与文件附件
│   ├── plaza-enhancements.mjs  # 阶段 3：广场话题、引用转发、举报、元信息聚合
│   └── moments-api.mjs         # 阶段 4：独立好友朋友圈时间线与摘要（scope='friends'）
├── apps/client/                # Tauri 2 + Vue 3 + Vite + Pinia + Tailwind v4 + shadcn-vue
│   ├── src/styles/design-tokens.css  # 全局唯一设计 Token（强调色、中性灰、圆角、8pt 栅格、阴影）
│   ├── src/adapters/           # http / storage / media / runtime / desktop 平台适配层
│   ├── src-tauri/              # Rust 桌面托盘、任务栏角标、系统通知、开机自启、多窗口 + Android/iOS 配置
│   └── scripts/                # build-win.ps1（msi + exe）与 build-android.ps1（签名 apk）
├── Ink & Blades-前端源码/      # 旧版静态 HTML 页面源码（迁移期兼容）
├── docs/                       # 阶段 0 接口盘点、页面映射、Tauri 阻塞项排查文档
├── build-ui.mjs                # 构建解耦脚本（默认仅编译 apps/client）
└── test-*.mjs                  # 7 套端到端接口与回归测试脚本
```

---

## 核心功能

1. **消息（QQ 式即时通讯）**
   - 公共聊天室、群聊、双向好友私聊，列表置顶 / 免打扰 / 未读与 `@` 提醒。
   - `@tanstack/vue-virtual` 虚拟滚动、2 分钟消息撤回（群主可撤成员消息）、已读回执、群详情与右侧群公告/成员栏。
   - `Ctrl+V` 截图自动压缩（长边 `<= 1920px`，JPEG `0.85`）、拖拽发送 `<= 2 MB` 文件卡片、独立会话弹出窗口。
2. **公开广场（贴吧式双栏）**
   - 全站动态、关注流、收藏、作者专栏、`#话题#` 标签、引用转发、举报、热门话题榜与精选专栏榜。
3. **私人空间（微信式朋友圈）**
   - 严格按 `scope='friends'` 与双向好友关系鉴权隔离，不可转发至公开广场；无等级与 UID 噪音，支持图集、点赞与楼中楼图文评论。
4. **通讯录与个人中心（含我的队伍与热更新）**
   - 微信式 `A–Z / #` 首字母通讯录与右侧索引栏、好友分组、朋友资料与朋友圈照片预览条；就地红点提醒（无多余通知中心）。
   - **我的队伍**：与网页版完全互通，支持队长**转让队长**、移出队友、队员**退出队伍**、最后成员**解散队伍**、切换参赛干员与队伍邀请应答。
   - **双端热更新**：Windows / Android 启动自动向 `https://8.137.193.142/api/client/update` 检查界面热更新，可免重装一键应用 `/client-hot/` 最新界面。
5. **桌面端原生能力（Windows 10/11）**
   - `440×520` 紧凑登录小窗（记住头像切换）与 `1280×840` 主窗口动态切换。
   - 最小化到系统托盘、Windows 任务栏未读角标、桌面通知点击跳转、`Enter` / `Ctrl+Enter` 发送切换、开机自启。

---

## 快速启动

### 1. 环境要求
- **服务端**：Node.js 22+（内置 `node:sqlite`，`TRID_DATA` 存储数据库）
- **客户端开发**：Node.js 22+、`pnpm`、Rust 工具链
- **Windows 安装包**：WiX Tools / NSIS（以及 MSVC 或 `D:\toolchains\xwin` + `llvm`）
- **Android APK**：JDK 17、Android SDK + NDK、Rust targets `aarch64-linux-android` 与 `armv7-linux-androideabi`
- **iOS（仅 macOS 可用）**：已预留 `tauri.conf.json` 与 `capabilities` 跨平台配置，可在 macOS 上执行 `pnpm --dir apps/client tauri ios init && pnpm --dir apps/client tauri ios build`

### 2. 启动服务端与客户端开发模式

```powershell
# 启动服务端（默认监听 127.0.0.1:8765）
node "Ink & Blades-服务器/server.mjs"

# 启动客户端开发预览（默认 http://127.0.0.1:1420）
pnpm --dir apps/client dev

# 启动桌面 Tauri 开发窗口
pnpm --dir apps/client tauri dev
```

#### 服务端环境变量

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `TRID_DATA` | `./data` | SQLite 数据文件目录 |
| `TRID_HOST` | `127.0.0.1` | 监听地址（真机联调可设为 `0.0.0.0`） |
| `TRID_PORT` | `8765` | HTTP 监听端口 |
| `TRID_RATE_LIMIT` | `600` | 单 IP 每分钟 `/api/` 请求上限 |
| `TRID_LOG` | `0` | 设为 `1` 开启访问日志 |
| `TRID_DISABLE_LEGACY_UI` | `0` | **旧前端下线开关**：设为 `1` 后所有旧版 HTML 页面返回 `410`，仅保留 `/api/*` 与 `/health` |

### 3. 旧版网页前端下线

确认全部用户已切换至桌面 / 移动客户端后，可通过以下两步彻底下线旧前端：

1. **运行期开关**（推荐先开启灰度观察）：设置 `TRID_DISABLE_LEGACY_UI=1` 重启服务端；访问 `GET /health` 将返回 `legacyUiEnabled: false`，访问旧网页返回 `410`。
2. **静态资源精简**（不可逆清理 `site.mjs` 内的旧网页静态资源，保留全部后端接口）：
   ```powershell
   node build-ui.mjs --minimal-site
   ```

---

## 网页客户端下载

服务器从程序目录下的 `downloads/` 提供安装包，Linux 默认路径为 `/opt/sjd-action/downloads`，也可用 `TRID_DOWNLOADS_DIR` 指定。执行 `sudo ink-admin update` 即可同步网页、服务端和安装包。首次更新会从 GitHub Releases 拉取以下文件，后续仅下载缺失或校验不符的版本。

- Windows EXE `InkBlades_1.0.8_x64-setup.exe`
- Windows MSI `InkBlades_1.0.8_x64_zh-CN.msi`
- Android APK `InkBlades_1.0.6_android.apk`

发布机在打包并核验版本和签名后，运行 `node apps/client/scripts/publish-installers.mjs <包含三个安装包的目录>`。命令使用 GitHub 登录身份公开发布附件，校验 GitHub 返回的 SHA-256 后更新 `Ink & Blades-服务器/client-releases.json`。随代码提交该清单到 main，不要提交二进制。每次修改安装包都要递增对应平台版本，未更新的平台沿用原文件。安卓沿用原签名，Windows 同时提供 EXE 和 MSI。

服务器需要能访问 GitHub Releases 及附件下载域名。部署时在停服前校验全部安装包，下载或校验失败会停止本次更新。旧版本文件保留供回滚，服务重启后还会检查更新接口报告的三个文件哈希。

从 Windows 1.0.8、Android 1.0.6 起，启动时会检查新版本，也可以在设置里手动检查。点击更新后客户端从 `https://sjd-action.top` 下载、校验，再打开系统安装界面。Windows 会退出客户端，更新前请保存工作。安卓首次更新可能需要授权安装应用。旧客户端需先安装一次带原生更新组件的版本。网页资源仍可独立热更新。

## 管理员重置密码

部署最新版本后，在服务器的交互式终端运行 `sudo ink-admin reset-password 12345`，将 `12345` 替换为账号的 UID。可先用 `sudo ink-admin users` 查询 UID。按提示输入两次新密码，输入不会回显，该账号的现有登录会话将在重置后失效。

## 网页与服务端同步更新

在服务器执行 `sudo ink-admin update`。命令从 main 获取同一版本的网页、接口和数据库迁移。停服前检查网页包与源码是否对应，启动后核对网页入口和热更新标识。检查失败时查看终端提示，启动检查失败会回滚。

发布网页改动时，先递增 apps/client/package.json 的补丁版本，执行下方 1b，再用 `node build-ui.mjs --verify-hot-bundle` 验证。将 client-hot 目录的新增、修改和删除随源码提交。服务器不需要安装 pnpm 或重新编译。原生安装包另行打包。

## 打包命令

```powershell
# 1. 前端独立构建（仅输出 apps/client/dist）
node build-ui.mjs

# 1b. 生成服务端热更新包（同步输出 Ink & Blades-服务器/client-hot + manifest.json）
node build-ui.mjs --hot-bundle --notes="更新说明"

# 2. Windows 桌面安装包（同时产出 .msi 与 .exe 安装程序）
powershell -ExecutionPolicy Bypass -File apps/client/scripts/build-win.ps1 -Bundles all

# 3. Android 通用 APK（aarch64 + armv7，自动对齐并签名）
powershell -ExecutionPolicy Bypass -File apps/client/scripts/build-android.ps1
```

Windows 构建产物位于 `apps/client/src-tauri/target/release/bundle/msi/*.msi` 与 `.../nsis/*.exe`；Android 签名产物位于 `apps/client/src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-signed.apk`。

---

## 自动化验证

```powershell
# 类型检查与色值 Token 审计
pnpm --dir apps/client typecheck

# 运行全套后端回归测试（共 7 套）
node test-platform.mjs
node test-bearer.mjs
node test-chat-stage2.mjs
node test-plaza-stage3.mjs
node test-moments-stage4.mjs
node test-attachments-stage6.mjs
node test-legacy-switch-stage7.mjs
```
