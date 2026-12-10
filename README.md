<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Agy Wallpaper Logo" />
  <h1>Agy Wallpaper</h1>
  <p><strong>Antigravity 2.0 自定义壁纸与毛玻璃主题插件</strong></p>
  <p>零侵入 CDP 运行时注入 · 自定义壁纸库 · 右侧边栏可视化控制台 · 暗度/侧栏/输入框/设置弹窗独立毛玻璃调参</p>
  <p>v1.3.3 | MIT License | Antigravity 2.34+ (已适配 2.39.0) | Node.js &gt;= 22 | Windows / macOS / Linux</p>
  <p>
    <a href="#主要特性">主要特性</a> |
    <a href="#快速安装">快速安装</a> |
    <a href="#使用方式">使用方式</a> |
    <a href="#mcp-工具一览">MCP 工具</a> |
    <a href="#工作原理">工作原理</a> |
    <a href="#卸载">卸载</a>
  </p>
</div>

> **为什么不改 `app.asar`？**
> Antigravity 客户端每次自动更新都会覆盖 `app.asar`。Agy Wallpaper 采用**零侵入 CDP 运行时注入 + 后台自动守护**机制，不修改任何官方安装文件，随客户端自动生效、随时一键开关。

---

## 主要特性

- **开箱自动注入**：通过插件 `SessionStart` 钩子与 MCP 服务自动拉起轻量后台守护进程，启动 Antigravity 即可自动注入，告别每次手动双击脚本。
- **右侧边栏可视化控制台（MCP App UI）**：不占用左侧边栏多余空间，直接挂载在右侧面板 `+` 菜单中的「**壁纸设置**」，与聊天窗口同屏对照，实时预览。
- **Wallpaper Engine（壁纸引擎）一键导入**：
  - 自动读取 Steam 注册表与 `libraryfolders.vdf`，扫描 `431960` 创意工坊、`myprojects` 及 `defaultprojects`；
  - 支持在右侧面板中按标题/ID 搜索、按类型筛选（视频 / 场景 / 图片 / 网页）并懒加载预览图；
  - **MP4 / WebM 视频壁纸**：内置本地 HTTP Range 流式服务，直接在背景流畅循环播放动态视频壁纸（不拷贝大文件），同时完整支持暗度与毛玻璃模糊；
  - **Scene（场景）高清主图提取**：内置零依赖 `scene.pkg` / `.tex` 解析器（支持原生内嵌 2K/4K JPG/PNG/WebP 直出及 LZ4+RGBA 解码转 PNG），自动提取高分辨率主背景原图，不再模糊（提取不到时自动回退至 `preview`）。
- **自定义壁纸库**：
  - 支持在面板中**点击选图 / 拖拽上传**，或直接**粘贴本机路径导入**；
  - Windows 下超过 1.5MB 的大图会自动无损比例缩放压缩（避免 Chromium 丢弃超大 CSS data URL）；
  - 多张壁纸自动收藏至本地壁纸库，点击缩略图秒切、支持一键删除。
- **全区域独立毛玻璃调参（零闪烁热更新）**：
  - **背景暗度**（`0 ~ 0.95`）：压暗背景遮罩，保证亮色壁纸下文字依然清晰；
  - **侧栏模糊**（`0 ~ 80px`）：左侧边栏与右侧插件面板统一毛玻璃；
  - **输入框模糊**（`0 ~ 80px`）：内附实时仿真输入框预览，底部按钮保持原生通透无叠框；
  - **设置弹窗背景模糊**：独立开关 + 模糊度滑条（`0 ~ 80px`），控制设置等模态框的毛玻璃效果；
  - **画面调色与布局**（图/视频通用）：背景自身虚化（`0~30px`）、亮度（`30~150%`）、饱和度（`0~200%`）、对比度（`50~150%`）、填充模式（`cover` / `contain` / `fill`）与水平镜像翻转；
  - **视频播放控制**：一键暂停/播放、倍速（`0.25x~2.0x`）、音量调节（默认静音）及**窗口失焦/隐藏自动暂停**以节省 GPU；
  - **插件页吸顶栏羽化过渡**：采用 `::before` 伪元素与 `mask-image` 渐变羽化，滚屏不叠字、底边无硬切。
- **零外部依赖**：纯 Node.js 22+ 原生 `fetch` 与 `WebSocket` 实现，无需 `npm install`。

---

## 快速安装

### 方式一：一句话让 Antigravity 自动安装（推荐）

直接把下面这段话发给你的 Antigravity：

> 请帮我安装 Agy Wallpaper：https://github.com/Catinst/agy-wallpaper 。先阅读 README.md 和 docs/INSTALL_AGENT.md，克隆到临时目录后使用项目自带的统一安装脚本安装，保留我现有的其他插件、账号与聊天记录，不要强制关闭当前客户端。安装完成后告诉我结果并提醒我如何打开壁纸设置面板。

### 方式二：手动下载安装

1. 下载本仓库 ZIP 并解压（或 `git clone https://github.com/Catinst/agy-wallpaper.git`）。
2. 运行对应平台的安装脚本：
   - **Windows**：双击 `install.bat`，或在 PowerShell 中运行：
     ```powershell
     powershell -NoProfile -ExecutionPolicy Bypass -File ./install.ps1
     ```
   - **macOS / Linux**：
     ```sh
     sh ./install.sh
     ```
3. 插件将安装至 `~/.gemini/config/plugins/agy-wallpaper`。
4. **重启一次 Antigravity**（或在「插件 → 已安装」中确认启用 **Agy Wallpaper**）。

> **前置条件**：Antigravity 需开启本地调试端口（`--remote-debugging-port=0`，如已安装 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 则默认已开启）。

---

## 使用方式

### 1. 右侧边栏可视化面板
点击 Antigravity 右侧边栏的 **`+`** 按钮 → 选择 **「壁纸设置」**，或在聊天中直接说 **“打开壁纸设置面板”**：
- 顶部按钮可一键开启 / 关闭壁纸；
- 拖动滑块实时调节暗度、侧栏模糊、输入框模糊及设置弹窗模糊；
- 拖拽/选择本地图片或粘贴本机路径导入，点击缩略图即可切换壁纸。

### 2. 对话自然语言控制
在任意会话中直接吩咐 Agent 即可：
- “帮我把壁纸换成 `E:\Pictures\bg.jpg`”
- “把壁纸暗度调到 0.45，侧栏模糊调到 16px”
- “把设置弹窗的背景模糊关掉”
- “关闭壁纸 / 开启壁纸”

---

## MCP 工具一览

插件内置零依赖 MCP 服务 `agy_wallpaper`，向 Agent 暴露以下工具：

| 工具名 | 功能说明 |
| --- | --- |
| `wallpaper_panel` | 在右侧边栏打开可视化壁纸设置面板 |
| `wallpaper_status` | 查看当前壁纸配置、守护进程状态与已收藏壁纸列表 |
| `wallpaper_set` | 从本机图片路径导入、压缩并立即应用新壁纸 |
| `wallpaper_style` | 实时调整 `enabled`、`dim`、`sidebarBlur`、`composerBlur`、`dialogBlurEnabled`、`dialogBlur` 或切换 `activeId` |
| `wallpaper_scan_we` | 扫描本机 Steam Wallpaper Engine 创意工坊与内置壁纸库 |
| `wallpaper_import_we` | 按 Wallpaper Engine 项目 ID 一键导入并应用（视频动态壁纸 / 场景预览图） |

---

## 工作原理

1. **双层 `<style>` 零闪烁注入**：将壁纸图片变量（`#agy-wallpaper-src-style`）与布局/毛玻璃参数（`#agy-wallpaper-injected`）拆分为两个独立样式节点。调节滑块或开关设置模糊时不会重新解析大图 base64，避免 Chromium 卸载重建合成层导致闪黑。
2. **数据持久化**：配置与壁纸库保存在 `~/.gemini/antigravity/plugin_data/agy-wallpaper/`，升级插件或重装客户端均不会丢失个人壁纸与参数。
3. **动态端口读取**：自动读取系统对应目录下的 `Antigravity/DevToolsActivePort`，兼容客户端随机 CDP 端口与 `plugin://` 插件 iframe。

---

## 卸载

- **Windows**：双击 `uninstall.bat`，或运行：
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File ./uninstall.ps1
  ```
- **macOS / Linux**：
  ```sh
  sh ./uninstall.sh
  ```

卸载默认保留 `~/.gemini/antigravity/plugin_data/agy-wallpaper/` 中的个人壁纸库与配置；如需连同壁纸数据一起彻底清除，请追加 `--purge` 参数。

---

## 致谢与参考

- 插件架构、安装器与文档规范参考：[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)、[Aster-Sirius-gemigemi/agy-meme](https://github.com/Aster-Sirius-gemigemi/agy-meme)
- Wallpaper Engine 扫描与画面/视频播放调节设计参考：[elysia395/dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine)
- 开源协议：[MIT License](LICENSE)
