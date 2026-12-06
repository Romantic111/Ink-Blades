# Ink & Blades 项目协作规则

- **网站名称**：`Ink & Blades`（三国杀 DIY 社区）。
- **GitHub 仓库**：`https://github.com/Romantic111/Ink-Blades`（默认分支 `main`）。
- **架构与设计 Token 规范**：
  - 服务端位于 `Ink & Blades-服务器/`，基于 Node + `node:sqlite` 与 `0000~0021_*.sql` 迁移。
  - 双端客户端位于 `apps/client`（Tauri 2 + Vue 3 + TypeScript），禁止在 `apps/client/src/styles/design-tokens.css` 以外硬编码色值。
  - 注释统一中文、命名统一英文。
- **构建与旧版下线**：
  - 默认运行 `node build-ui.mjs` 编译独立客户端 `apps/client/dist`，禁止把新客户端打进 `Ink & Blades-服务器/site.mjs`。
  - 运维可通过 `TRID_DISABLE_LEGACY_UI=1` 停用旧网页入口，或执行 `node build-ui.mjs --minimal-site` 精简旧版静态资源；切勿提交 `site.mjs.before-ui`。
- **双端打包**：
  - Windows：`powershell -ExecutionPolicy Bypass -File apps/client/scripts/build-win.ps1 -Bundles all`
  - Android：`powershell -ExecutionPolicy Bypass -File apps/client/scripts/build-android.ps1`
- **提交流程**：完成修改并跑通全部测试后，只暂存相关源码与文档改动并推送 `origin/main`（不提交 `.msi` / `.exe` / `.apk` 安装包与备份文件）。
