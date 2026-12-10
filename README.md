<div align="center">
  <img src="assets/logo.svg" width="80" height="80" alt="Agy Wallpaper Logo" />
  <h1>Agy Wallpaper</h1>
  <p><strong>Antigravity 2.0 动态壁纸、Wallpaper Engine 导入与全界面毛玻璃美化插件</strong></p>

  <p>
    <a href="https://github.com/Catinst/agy-wallpaper/releases"><img src="https://img.shields.io/github/v/release/Catinst/agy-wallpaper?style=flat-square&color=38bdf8&label=Release" alt="Release" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.34%2B%20(%E5%B7%B2%E9%80%82%E9%85%8D%202.39.0)-8b5cf6?style=flat-square" alt="Antigravity" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22-22c55e?style=flat-square" alt="Node.js" />
    <img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="License" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-64748b?style=flat-square" alt="Platform" />
  </p>

  <p>
    <a href="#界面美化与毛玻璃">界面美化</a> ·
    <a href="#壁纸与视频能力">壁纸与视频</a> ·
    <a href="#支持哪些壁纸">支持格式</a> ·
    <a href="#快速安装">快速安装</a> ·
    <a href="#使用与性能调优">使用与调优</a> ·
    <a href="#mcp-工具一览">MCP 工具</a> ·
    <a href="#卸载">卸载</a> ·
    <a href="#致谢">致谢</a>
  </p>
</div>

> **零侵入、免改包**：Antigravity 每次更新都会覆盖 `app.asar`。Agy Wallpaper 采用**零侵入 CDP 运行时注入 + 后台自动守护**机制，零外部 npm 依赖、不改动任何官方安装文件，随客户端自动生效、随时一键开关。

---

## 界面美化与毛玻璃

除了壁纸背景本身，本插件对 Antigravity 2.0 做了全套毛玻璃与视觉细节美化：

- **全区域通透毛玻璃**：左侧边栏、右侧插件/MCP 面板（含 `plugin://` iframe 与侧栏容器）、底部对话输入框、设置等模态弹窗（`.agy-dialog`）、模型下拉浮层（`.agy-overlay`）及 Powertools 悬浮卡片统一半透明毛玻璃，并自动设置原生窗口标题栏透明（`setTitleBarOverlay`）。
- **精细化视觉去黑边与细节打磨**：
  - 消除输入框上方硬编码黑色渐变条与外圈实心深色阴影环，输入框底部按钮保持原生通透无叠框；
  - 左侧栏「+ 新建会话」按钮与选中会话行去除生硬边框线与实心黑底，与侧栏自然融为一体；
  - 「插件 / 自定义」等子页面吸顶栏采用 `::before` + `mask-image` 底部羽化毛玻璃，滚屏不叠字、底边无硬切；
  - 对话正文自动增加柔和文字阴影，在亮色壁纸上依然清晰易读。
- **外观参数统一控制**：背景暗度（`0 ~ 0.95`）、侧栏模糊（`0 ~ 80px`）与透明度、输入框模糊（`0 ~ 80px`）与透明度、设置弹窗模糊独立开关与模糊度（`0 ~ 80px`），面板内置**实时仿真输入框预览**。

---

## 壁纸与视频能力

- **开箱自动注入（零阻塞冷启动）**：通过 `SessionStart` 钩子秒退拉起后台守护进程，启动 Antigravity 自动生效；视频壁纸具备 `2.5s` 冷启动避让淡入，不与首屏渲染争抢 GPU。
- **Wallpaper Engine（壁纸引擎）一键导入**：
  - 自动读取 Steam 注册表与 `libraryfolders.vdf`，发现创意工坊（`431960`）、`myprojects` 与 `defaultprojects`；
  - 持久化扫描缓存（`we-cache.json`）+ 大预览图自动压缩 320px 本地缓存（`we-thumbs/`）+ 视口内 3 并发懒加载，快速滚动不卡顿，加载失败自动显示占位提示；
  - 支持关键词搜索与类型筛选（全部 / 视频 / 场景 / 图片 / 网页）。
- **右侧边栏可视化控制台（MCP App UI）**：不占用左侧边栏分组，挂载在右侧面板 `+` 菜单「**壁纸设置**」，支持拖拽上传、粘贴路径导入、缩略图切换/删除，以及一键 **「📂 打开目录」** 和单张壁纸/原视频文件定位。
- **画面构图与调色（图/视频通用）**：背景自身虚化（`0 ~ 30px`）、亮度（`30 ~ 150%`）、饱和度（`0 ~ 200%`）、对比度（`50 ~ 150%`）、水平/垂直位置（`0 ~ 100%`）、画面缩放（`100 ~ 200%`）、填充模式（`cover` / `contain` / `fill`）与水平镜像翻转。
- **动态视频播放与 GPU 优化**：
  - 内置 `127.0.0.1` HTTP Range 流式服务，不拷贝大文件直接流畅循环播放 MP4 / WebM；
  - 支持暂停/恢复（定格当前帧，热重启不黑屏）、倍速（`0.05x ~ 2.0x`）、音量（默认静音）、**切换后台暂停**与**失去焦点暂停**双独立开关；
  - 4 档 GPU 性能策略（省电 / 均衡 / 全特效 / 自定义视频模糊上限）+ **「📸 截帧转静图」**一键将当前视频画面转为高清静态壁纸并彻底卸载解码器；
  - 滑块参数采用原地 `setProperty` 更新 CSS 变量，不重写 `<style>` 节点、不重复触碰 `<video>` 解码管线，零闪烁且不引发解码尖峰。

---

## 支持哪些壁纸

| 类型 | 支持方式 | 说明 |
| --- | --- | --- |
| **Video（视频动态）** | 本地 HTTP Range 流式原生 `<video>` 播放 | 支持 MP4 / WebM / MOV，不拷贝大文件；支持倍速、音量、双自动暂停与一键截帧转静图 |
| **Scene（场景）** | 内置零依赖 `scene.pkg` / `.tex` 高清主图提取器 | 自动提取 2K / 4K 原生 JPG/PNG/WebP 或 LZ4+RGBA 转 PNG（静态高清原画，极低 GPU 占用；提取不到时回退至 `preview` 并在状态栏提示） |
| **Image（图片 / GIF）** | 上传、粘贴路径或 WE 导入 | 支持 JPG / PNG / WebP / GIF（保留动图）；Windows 下超过 1.5MB 的静态大图自动缩放压缩 |
| **Web（网页）** | 导入 `preview` 预览图 / GIF | 自动作为静态图或动图导入壁纸库 |

> Application（应用）类壁纸会拉起外部程序，出于安全考虑自动跳过。

---

## 快速安装

### 方式一：一句话让 Antigravity 自动安装（推荐）

直接把下面这段话发给你的 Antigravity：

> 请帮我安装 Agy Wallpaper：https://github.com/Catinst/agy-wallpaper 。先阅读 README.md 和 docs/INSTALL_AGENT.md，克隆到临时目录后使用项目自带的统一安装脚本安装，保留我现有的其他插件、账号与聊天记录，不要强制关闭当前客户端。安装完成后告诉我结果并提醒我如何打开壁纸设置面板。

### 方式二：下载 Release 或源码手动安装

1. 前往 [Releases 页面](https://github.com/Catinst/agy-wallpaper/releases) 下载最新 ZIP 并解压（或 `git clone https://github.com/Catinst/agy-wallpaper.git`）。
2. 运行对应平台的安装脚本（零外部依赖，需要 Node.js 22+；Windows 下自动回退至 Antigravity 内置 `agy-node`）：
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

> **前置条件**：Antigravity 需带本地调试端口启动（`--remote-debugging-port=0`，如已安装 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 则默认已开启）。

---

## 使用与性能调优

### 打开设置面板
- 点击 Antigravity 右侧边栏的 **`+`** 按钮 → 选择 **「壁纸设置」**；
- 或在任意对话中直接发送：**“打开壁纸设置面板”**。

### 老显卡 / 核显降 GPU 建议
- **视频性能档位**：默认选 **「均衡（播视频模糊 ≤ 8px）」** 或 **「省电（播视频免实时模糊）」**，可大幅降低上层毛玻璃导致的 3D GPU 开销；
- **降低倍速**：对于 1080p 60fps 高码率视频，将播放倍速调至 `0.25x ~ 0.50x` 可直接把 `Video Decode` 硬件解码负载大幅压低；
- **一键转静图**：看到喜欢的视频画面，点 **「📸 截帧转静图」** 即可保存为永久高清静态壁纸并彻底释放解码器；
- **独立暂停开关**：双屏用户可关闭「窗口失去焦点暂停」、仅开启「切换后台 / 最小化暂停」。

---

## MCP 工具一览

插件内置零依赖 MCP 服务 `agy_wallpaper`，对话中可直接用自然语言控制：

| 工具名 | 功能说明 |
| --- | --- |
| `wallpaper_panel` | 在右侧边栏打开可视化壁纸设置面板 |
| `wallpaper_status` | 查看当前壁纸配置、守护进程状态与已收藏壁纸列表 |
| `wallpaper_set` | 从本机图片路径导入、压缩并立即应用新壁纸 |
| `wallpaper_style` | 实时调整暗度、模糊度、透明度、画面调色/位置/缩放、视频倍速/音量/性能档位与暂停开关 |
| `wallpaper_scan_we` | 扫描本机 Steam Wallpaper Engine 创意工坊与内置壁纸库 |
| `wallpaper_import_we` | 按 Wallpaper Engine 项目 ID 一键导入并应用（视频动态壁纸 / 场景高清原图） |

> 各版本更新记录请查看 [GitHub Releases](https://github.com/Catinst/agy-wallpaper/releases)。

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

卸载默认保留 `~/.gemini/antigravity/plugin_data/agy-wallpaper/` 中的个人壁纸库与配置；如需彻底删除数据目录，请追加 `--purge` 参数。

---

## 致谢

- Wallpaper Engine 扫描机制、画面/视频播放控制与文档排版参考：[elysia395/dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine)
- Antigravity 插件架构、安装器与 MCP App 交互参考：[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)、[Aster-Sirius-gemigemi/agy-meme](https://github.com/Aster-Sirius-gemigemi/agy-meme)
- 开源协议：[MIT License](LICENSE)
