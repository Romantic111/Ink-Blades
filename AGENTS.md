# Ink & Blades 项目协作规则

- **网站名称**：`Ink & Blades`（三国杀 DIY 社区）。
- **GitHub 仓库**：`https://github.com/Romantic111/Ink-Blades`（默认分支 `main`）。
- **本地主仓库**：`d:\三国杀设计\Ink-Blades`。后续所有代码修改均在 `Ink-Blades` 仓库内进行。
- **前端构建同步**：修改 `Ink & Blades-前端源码/public` 下的文件后，运行 `node build-ui.mjs` 将资源同步写入 `Ink & Blades-服务器/site.mjs`；切勿提交备份文件 `Ink & Blades-服务器/site.mjs.before-ui`。
- **自动提交并推送 GitHub**：完成修改并验证通过后，直接只暂存本次相关改动，提交并推送到 `origin/main`（不要误提交无关未跟踪文件或备份文件）。
