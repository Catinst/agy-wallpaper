# Agent 安装指南

适用于 Antigravity、Codex 和其他可以执行本地命令的 Agent。安装过程零外部 npm 依赖，不修改客户端 `app.asar`。

## 从 GitHub 安装

1. 将仓库 `https://github.com/Catinst/agy-wallpaper` 克隆或下载到临时目录。
2. 确认目录内存在 `plugin.json`（`name` 为 `agy-wallpaper`）与 `package.json`。
3. 执行对应平台的统一安装入口：
   - **Windows**：`powershell -NoProfile -ExecutionPolicy Bypass -File ./install.ps1`
   - **macOS / Linux**：`sh ./install.sh`
4. 安装器会自动优先使用系统 Node.js 22+（Windows 下自动回退至 Antigravity 内置 `agy-node`），将插件安装到 `~/.gemini/config/plugins/agy-wallpaper`，并保留用户数据目录 `~/.gemini/antigravity/plugin_data/agy-wallpaper`。
5. 核对命令退出码为 `0` 后，告知用户安装完成并提示重启 Antigravity（或在「插件 → 已安装」中启用）。**不要强制关闭当前承载会话的客户端。**

## 可以直接复制给 Agent 的安装提示词

> 请帮我安装 Agy Wallpaper：https://github.com/Catinst/agy-wallpaper 。先阅读 README.md 和 docs/INSTALL_AGENT.md，克隆到临时目录后使用项目自带的统一安装脚本安装，保留我现有的其他插件、账号与聊天记录，不要强制关闭当前客户端。安装完成后告诉我结果并提醒我如何打开壁纸设置面板。

## 卸载

- **Windows**：`powershell -NoProfile -ExecutionPolicy Bypass -File ./uninstall.ps1`（或双击 `uninstall.bat`）
- **macOS / Linux**：`sh ./uninstall.sh`

默认保留 `~/.gemini/antigravity/plugin_data/agy-wallpaper` 中的个人壁纸库与配置；如需彻底删除，请追加 `--purge` 参数。
