---
name: agy-wallpaper
description: 管理 Antigravity 桌面壁纸与毛玻璃透明主题：打开可视化壁纸设置面板、切换自定义壁纸、调节暗度与模糊度或开关壁纸。
---

# Agy Wallpaper 壁纸管理

当用户需要设置、切换、调节或关闭 Antigravity 背景壁纸时，优先使用 `agy_wallpaper` MCP 工具：

- 打开可视化壁纸面板：调用 `wallpaper_panel`（在右侧边栏打开控制台，支持拖拽/上传图片、切换预设、实时调节暗度与各项模糊度）。
- 从本地路径更换壁纸：调用 `wallpaper_set`，传入 `imagePath`（及可选的 `name`）。
- 调整参数或开关壁纸：调用 `wallpaper_style`，传入 `enabled`、`dim`、`sidebarBlur`、`composerBlur`、`dialogBlurEnabled`、`dialogBlur` 或 `activeId`。
- 查看当前状态与壁纸库：调用 `wallpaper_status`。
