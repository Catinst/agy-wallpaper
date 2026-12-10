<div align="center">
  <p>
    <img src="assets/jiqimao-wave.png" width="112" alt="极其猫 · 你是极其对的喵" />
    &nbsp;&nbsp;&nbsp;
    <img src="assets/logo.svg" width="84" height="84" alt="Agy Wallpaper Logo" />
    &nbsp;&nbsp;&nbsp;
    <img src="assets/jiqimao-amazed.png" width="112" alt="极其猫 · 星星眼" />
  </p>
  <h1>Agy Wallpaper</h1>
  <p><strong>Antigravity 2.0 背景壁纸、Wallpaper Engine 动态壁纸导入与全界面毛玻璃美化插件</strong></p>

  <p>
    <a href="https://github.com/Catinst/agy-wallpaper/releases"><img src="https://img.shields.io/github/v/release/Catinst/agy-wallpaper?style=flat-square&color=38bdf8&label=Release" alt="Release" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.34%2B%20(2.39.0)-8b5cf6?style=flat-square" alt="Antigravity" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22-22c55e?style=flat-square" alt="Node.js" />
    <img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="License" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-64748b?style=flat-square" alt="Platform" />
  </p>

  <p>
    <a href="#界面美化">界面美化</a> ·
    <a href="#壁纸与视频">壁纸与视频</a> ·
    <a href="#支持哪些壁纸">支持格式</a> ·
    <a href="#安装">安装</a> ·
    <a href="#使用说明">使用说明</a> ·
    <a href="#mcp-工具">MCP 工具</a> ·
    <a href="#卸载">卸载</a> ·
    <a href="#致谢">致谢</a>
  </p>
</div>

> 通过本机 CDP 端口运行时注入样式，不修改 `app.asar`，不需要 `npm install`，客户端更新后重开即生效

---

## 界面美化

- **毛玻璃覆盖**：左侧栏、右侧插件/MCP 面板（含 `plugin://` iframe）、对话输入框、设置弹窗（`.agy-dialog`）、下拉浮层（`.agy-overlay`）及窗口标题栏透明化（`setTitleBarOverlay`）
- **细节清理**：
  - 去掉输入框上方黑色渐变条与外圈实心阴影环，底部按钮保留原版通透样式不叠框
  - 侧栏「+ 新建会话」和选中会话行去掉生硬边框线与实心黑底
  - 「插件 / 自定义」页吸顶栏改用 `::before` + `mask-image` 底部羽化过渡，滚屏不叠字、底边无硬切
  - 正文文字加轻阴影，亮色壁纸下也能看清
- **外观参数**：背景暗度（`0 ~ 0.95`）、侧栏模糊（`0 ~ 80px`）与透明度、输入框模糊（`0 ~ 80px`）与透明度、设置弹窗模糊开关与模糊度，面板内带输入框毛玻璃实时预览

---

## 壁纸与视频

- **自动注入**：随 Antigravity 会话启动拉起后台守护进程，不阻塞进会话；视频壁纸冷启动延迟 `2.5s` 淡入，避开首屏加载期
- **Wallpaper Engine 导入**：
  - 自动读 Steam 注册表与 `libraryfolders.vdf`，扫描创意工坊（`431960`）、`myprojects` 与 `defaultprojects`
  - 扫描结果持久化缓存（`we-cache.json`），超过 `450KB` 的预览图自动压成 320px 缩略图缓存（`we-thumbs/`），配合视口内 3 并发懒加载，快速滚动不卡顿
  - 支持标题/ID 搜索、按类型筛选（全部 / 视频 / 场景 / 图片 / 网页），缩略图异常时显示失败占位
- **右侧栏设置面板**：挂在右侧栏 `+` 菜单的「壁纸设置」，不占左栏空间；支持拖拽上传、路径导入、缩略图切换/删除，以及一键打开壁纸目录或定位原视频文件
- **画面调整（图片/视频通用）**：背景虚化（`0 ~ 30px`）、亮度（`30 ~ 150%`）、饱和度（`0 ~ 200%`）、对比度（`50 ~ 150%`）、水平/垂直位置（`0 ~ 100%`）、画面缩放（`100 ~ 200%`）、填充模式（`cover` / `contain` / `fill`）与水平镜像翻转
- **视频播放控制**：
  - 内置 `127.0.0.1` 本地 Range 流式服务，不拷贝大文件直接播放 MP4 / WebM
  - 支持暂停/恢复（定格当前帧，热重启不黑屏）、倍速（`0.05x ~ 2.0x`）、音量（默认静音）
  - **切换后台暂停**与**窗口失去焦点暂停**双独立开关
  - 4 档 GPU 性能策略（省电 / 均衡 / 全特效 / 自定义视频模糊上限），并提供 **「📸 截帧转静图」** 一键存为静态壁纸并卸载视频解码器
  - 滑块调节走 `setProperty` 原地更新 CSS 变量，不重写 `<style>` 节点、不重复触碰 `<video>` 属性

---

## 支持哪些壁纸

| 类型 | 处理方式 | 说明 |
| --- | --- | --- |
| **Video（视频）** | 本地 HTTP Range 流式 `<video>` 播放 | 支持 MP4 / WebM / MOV，支持倍速、音量、自动暂停与截帧转静图 |
| **Scene（场景）** | 内置 `scene.pkg` / `.tex` 高清主图提取 | 自动提取 2K / 4K 原生 JPG/PNG/WebP 或 LZ4+RGBA 转 PNG，提取不到时回退至 `preview` 并在状态栏提示 |
| **Image（图片 / GIF）** | 上传、路径导入或 WE 导入 | 支持 JPG / PNG / WebP / GIF（保留动图），Windows 下超 1.5MB 静态大图自动压缩 |
| **Web（网页）** | 导入 `preview` 预览图 / GIF | 自动作为静态图或动图导入 |

> Application（应用）类壁纸会拉起外部程序，默认跳过

---

## 安装

### 方式一：发给 Antigravity 自动安装

把下面这段话发给 Antigravity：

> 请帮我安装 Agy Wallpaper：https://github.com/Catinst/agy-wallpaper 。先阅读 README.md 和 docs/INSTALL_AGENT.md，克隆到临时目录后使用项目自带的统一安装脚本安装，保留我现有的其他插件、账号与聊天记录，不要强制关闭当前客户端。安装完成后告诉我结果并提醒我如何打开壁纸设置面板。

### 方式二：下载 Release 或源码手动安装

1. 前往 [Releases](https://github.com/Catinst/agy-wallpaper/releases) 下载最新 ZIP 解压（或 `git clone https://github.com/Catinst/agy-wallpaper.git`）
2. 运行对应平台的安装脚本（需要 Node.js 22+，Windows 下会自动回退使用 Antigravity 内置 `agy-node`）：
   - **Windows**：双击 `install.bat`，或在 PowerShell 运行：
     ```powershell
     powershell -NoProfile -ExecutionPolicy Bypass -File ./install.ps1
     ```
   - **macOS / Linux**：
     ```sh
     sh ./install.sh
     ```
3. 插件会安装到 `~/.gemini/config/plugins/agy-wallpaper`
4. 重启一次 Antigravity，或在「插件 → 已安装」中确认启用 **Agy Wallpaper**

> 需要 Antigravity 开启调试端口（`--remote-debugging-port=0`，已装 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 的默认已开）

---

## 使用说明

- 点右侧边栏的 **`+`** → 选择 **「壁纸设置」**，或者在聊天里说“打开壁纸设置面板”
- **老显卡 / 核显省 GPU 建议**：
  - 视频性能档位选 **「均衡（模糊 ≤ 8px）」** 或 **「省电（免实时模糊）」**，能把上层毛玻璃引起的 3D GPU 占用压下来
  - 遇到 1080p 60fps 高码率视频，把倍速降到 `0.25x ~ 0.50x` 可以明显降低 `Video Decode` 占用
  - 喜欢某一帧画面可以直接点 **「📸 截帧转静图」**，切回纯静态壁纸释放解码器
  - 双屏用户可以关掉「窗口失去焦点暂停」，只保留「切换后台暂停」

---

## MCP 工具

| 工具名 | 说明 |
| --- | --- |
| `wallpaper_panel` | 打开右侧边栏壁纸设置面板 |
| `wallpaper_status` | 查看当前壁纸配置、守护进程状态与壁纸列表 |
| `wallpaper_set` | 从本机图片路径导入并立即应用 |
| `wallpaper_style` | 调整暗度、模糊度、透明度、画面位置/缩放/调色、视频倍速/音量/档位与暂停开关 |
| `wallpaper_scan_we` | 扫描本机 Steam Wallpaper Engine 壁纸库 |
| `wallpaper_import_we` | 按 Wallpaper Engine 项目 ID 导入并应用 |

各版本更新记录见 [GitHub Releases](https://github.com/Catinst/agy-wallpaper/releases)

---

## 卸载

- **Windows**：双击 `uninstall.bat`，或运行 `powershell -NoProfile -ExecutionPolicy Bypass -File ./uninstall.ps1`
- **macOS / Linux**：运行 `sh ./uninstall.sh`

卸载默认保留 `~/.gemini/antigravity/plugin_data/agy-wallpaper/` 里的壁纸库与配置，想彻底清空加 `--purge` 参数

---

## 致谢

- Wallpaper Engine 扫描、播放调节与文档参考：[elysia395/dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine)
- Antigravity 插件结构、安装脚本与 MCP App 参考：[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)、[Aster-Sirius-gemigemi/agy-meme](https://github.com/Aster-Sirius-gemigemi/agy-meme)
- 开源协议：[MIT License](LICENSE)
