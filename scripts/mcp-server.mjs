import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  addPresetFromBase64,
  addPresetFromFile,
  addPresetFromWallpaperEngine,
  applyWallpaperNow,
  captureCurrentVideoFrame,
  deletePreset,
  ensureWatchDaemon,
  getPresetDataUrl,
  getState,
  isWatchRunning,
  logLine,
  openPresetLocation,
  updateConfig,
} from '../lib/wallpaper-core.mjs';
import {
  findWeItemById,
  readWePreviewDataUrl,
  scanWallpaperEngine,
} from '../lib/wallpaper-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_URI = 'ui://agy-wallpaper/panel.html';

function readPanelHtml() {
  return readFileSync(join(__dirname, 'panel.html'), 'utf8');
}

function serializeState(extra = {}) {
  const { config, presets } = getState();
  return {
    config,
    watchPid: isWatchRunning() || null,
    presets: presets.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind || 'image',
      weId: p.weId || '',
      size: p.size || 0,
      createdAt: p.createdAt,
      hasPreview: Boolean(p.file),
    })),
    ...extra,
  };
}

const TOOLS = [
  {
    name: 'wallpaper_panel',
    description: '打开交互式壁纸设置面板，支持上传自定义图片、切换壁纸预设和实时调节暗度与模糊度。',
    inputSchema: { type: 'object', properties: {} },
    _meta: {
      ui: { resourceUri: UI_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '壁纸设置' },
        ],
      },
    },
  },
  {
    name: 'wallpaper_status',
    description: '查看当前壁纸开关、暗度、模糊度配置、守护进程状态及已收藏的壁纸列表。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'wallpaper_set',
    description: '从本机图片路径设置新壁纸（自动压缩大图并收藏到壁纸库，立即注入生效）。',
    inputSchema: {
      type: 'object',
      properties: {
        imagePath: { type: 'string', description: '本机图片文件的绝对路径' },
        name: { type: 'string', description: '可选：壁纸预设名称' },
      },
      required: ['imagePath'],
    },
  },
  {
    name: 'wallpaper_style',
    description: '调节壁纸开关、暗度、侧栏模糊度、输入框模糊度、设置弹窗模糊开关与模糊度，或切换已收藏的壁纸预设，并立即生效。',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: '是否开启壁纸' },
        activeId: { type: 'string', description: '要切换的壁纸预设 ID' },
        dim: { type: 'number', description: '背景暗度遮罩（0 到 0.95，推荐 0.35~0.55）' },
        sidebarBlur: { type: 'number', description: '侧边栏模糊像素（0 到 100，推荐 16~48）' },
        composerBlur: { type: 'number', description: '输入框模糊像素（0 到 100，推荐 16~48）' },
        dialogBlurEnabled: { type: 'boolean', description: '是否启用设置弹窗背景模糊' },
        dialogBlur: { type: 'number', description: '设置弹窗模糊像素（0 到 100，推荐 16~48）' },
        wallpaperBlur: { type: 'number', description: '背景壁纸自身虚化像素（0 到 40）' },
        brightness: { type: 'number', description: '背景亮度百分比（30 到 150，默认 100）' },
        saturate: { type: 'number', description: '背景饱和度百分比（0 到 200，默认 100）' },
        contrast: { type: 'number', description: '背景对比度百分比（50 到 150，默认 100）' },
        objectFit: { type: 'string', description: '填充模式（cover / contain / fill）' },
        flip: { type: 'boolean', description: '是否水平镜像翻转背景' },
        posX: { type: 'number', description: '背景水平位置百分比（0 到 100，默认 50 居中）' },
        posY: { type: 'number', description: '背景垂直位置百分比（0 到 100，默认 50 居中）' },
        zoom: { type: 'number', description: '背景缩放比例百分比（100 到 200，默认 100）' },
        videoPaused: { type: 'boolean', description: '视频壁纸是否暂停' },
        playbackRate: { type: 'number', description: '视频播放倍速（0.25 到 2.0，默认 1）' },
        videoVolume: { type: 'number', description: '视频音量（0 到 100，默认 0 静音）' },
        pauseOnHidden: { type: 'boolean', description: '切到后台或最小化时是否自动暂停视频' },
        pauseOnBlur: { type: 'boolean', description: '窗口失去焦点时是否自动暂停视频' },
        videoQuality: { type: 'string', description: '视频性能与实时模糊档位（low 省电 / medium 均衡 / high 全特效 / custom 自定义）' },
        customVideoSidebarBlur: { type: 'number', description: '自定义档位：视频播放时侧栏模糊像素（0~100）' },
        customVideoComposerBlur: { type: 'number', description: '自定义档位：视频播放时输入框模糊像素（0~100）' },
        customVideoDialogBlur: { type: 'number', description: '自定义档位：视频播放时设置弹窗模糊像素（0~100）' },
        sidebarAlpha: { type: 'number', description: '侧栏底色不透明度（0.05~0.9，默认 0.42）' },
        composerAlpha: { type: 'number', description: '输入框底色不透明度（0.05~0.9，默认 0.28）' },
      },
    },
  },
  {
    name: 'wallpaper_scan_we',
    description: '扫描本机 Steam Wallpaper Engine 创意工坊与内置壁纸库，返回可导入壁纸列表（支持视频动态壁纸与图片/场景预览）。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '可选：按标题或工坊 ID 关键词过滤' },
        type: { type: 'string', description: '可选：类型过滤（all / video / image / scene / web）' },
        limit: { type: 'number', description: '最多返回条数，默认 50' },
      },
    },
  },
  {
    name: 'wallpaper_import_we',
    description: '按 Wallpaper Engine 项目 ID 一键导入壁纸并立即应用（视频壁纸直接流式动态播放，场景/图片自动导入高清图或 GIF 动图）。',
    inputSchema: {
      type: 'object',
      properties: {
        weId: { type: 'string', description: 'Wallpaper Engine 的创意工坊或项目目录 ID' },
      },
      required: ['weId'],
    },
  },
  // 以下为面板 UI 专用工具（对模型隐藏）
  {
    name: 'app_get_state',
    description: '获取壁纸面板轻量状态（不含原图 base64）',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_preset_preview',
    description: '按需获取单张已收藏壁纸的预览图',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_update_style',
    description: '从面板更新样式参数或切换预设',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_upload_preset',
    description: '从面板上传图片并收藏应用',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_import_path',
    description: '从面板导入本机路径图片',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_delete_preset',
    description: '从面板删除壁纸预设',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_scan_we',
    description: '从面板扫描 Wallpaper Engine 壁纸库',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_we_preview',
    description: '从面板按需读取单个 Wallpaper Engine 壁纸缩略图',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_import_we',
    description: '从面板一键导入并应用 Wallpaper Engine 壁纸',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_open_dir',
    description: '在系统文件管理器中打开壁纸目录或定位具体壁纸/视频文件',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_capture_frame',
    description: '将当前正在显示的视频帧截取并保存为静态高清壁纸以释放 GPU',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'wallpaper_panel': {
      ensureWatchDaemon();
      applyWallpaperNow().catch(() => {});
      const st = getState();
      return {
        content: [{ type: 'text', text: `已打开壁纸设置面板（当前状态：${st.config.enabled ? '已开启' : '已关闭'}，共 ${st.presets.length} 张预设）。` }],
        structuredContent: { ok: true, config: st.config, presetCount: st.presets.length },
      };
    }
    case 'wallpaper_status': {
      const { config, presets } = getState();
      const watchPid = isWatchRunning() || null;
      const summary = {
        ...config,
        watchPid,
        presets: presets.map((p) => ({ id: p.id, name: p.name, kind: p.kind || 'image', size: p.size || 0 })),
      };
      return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }], structuredContent: summary };
    }
    case 'wallpaper_set': {
      const { item, config } = addPresetFromFile(args.imagePath, args.name);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      return {
        content: [{ type: 'text', text: `已添加并应用壁纸「${item.name}」(id: ${item.id})，注入结果：${JSON.stringify(applyRes)}` }],
        structuredContent: { item, config, applyRes },
      };
    }
    case 'wallpaper_style': {
      const { config } = updateConfig(args);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      return {
        content: [{ type: 'text', text: `壁纸样式已更新并注入：${JSON.stringify({ config, applyRes })}` }],
        structuredContent: { config, applyRes },
      };
    }
    case 'wallpaper_scan_we': {
      const res = scanWallpaperEngine({
        query: args.query,
        type: args.type,
        limit: args.limit || 50,
      });
      const brief = {
        roots: res.roots,
        total: res.total,
        items: res.items.map((x) => ({
          id: x.id,
          title: x.title,
          type: x.type,
          importKind: x.importKind,
          source: x.source,
        })),
      };
      return { content: [{ type: 'text', text: JSON.stringify(brief, null, 2) }], structuredContent: brief };
    }
    case 'wallpaper_import_we': {
      const weItem = findWeItemById(args.weId);
      if (!weItem) throw new Error(`未找到 Wallpaper Engine 项目 ID: ${args.weId}`);
      const { item, config } = addPresetFromWallpaperEngine(weItem);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      return {
        content: [{ type: 'text', text: `已从 Wallpaper Engine 导入并应用「${item.name}」(${item.kind === 'video' ? '视频动态壁纸' : '图片壁纸'})，注入结果：${JSON.stringify(applyRes)}` }],
        structuredContent: { item, config, applyRes },
      };
    }
    case 'app_get_state': {
      const payload = serializeState();
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_preset_preview': {
      const { presets } = getState();
      const p = presets.find((x) => x.id === args.id);
      const payload = { id: args.id, url: p ? getPresetDataUrl(p) : '' };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_update_style': {
      const { config } = updateConfig(args);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const payload = { config, applyRes };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_upload_preset': {
      addPresetFromBase64(args.dataUrl, args.fileName, args.name);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const payload = serializeState({ applyRes });
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_import_path': {
      addPresetFromFile(args.imagePath, args.name);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const payload = serializeState({ applyRes });
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_delete_preset': {
      deletePreset(args.id);
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const payload = serializeState({ applyRes });
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_scan_we': {
      const res = scanWallpaperEngine({
        query: args.query || '',
        type: args.type || '',
        limit: args.limit || 60,
        force: Boolean(args.force),
      });
      const payload = {
        roots: res.roots,
        total: res.total,
        fromCache: res.fromCache,
        cachedAt: res.cachedAt,
        items: res.items.map((x) => ({
          id: x.id,
          title: x.title,
          type: x.type,
          importKind: x.importKind,
          hasPreview: Boolean(x.previewPath),
        })),
      };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_we_preview': {
      const weItem = findWeItemById(args.id);
      const url = weItem ? readWePreviewDataUrl(weItem.previewPath) : '';
      const payload = { id: args.id, url };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_import_we': {
      const weItem = findWeItemById(args.id);
      if (!weItem) throw new Error('未找到对应的 Wallpaper Engine 项目');
      const added = addPresetFromWallpaperEngine(weItem);
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const imported = {
        name: added.item.name,
        kind: added.item.kind || 'image',
        type: weItem.type,
        hdExtracted: Boolean(added.item.hdExtracted),
        resolution: added.item.resolution || '',
        isSceneFallback: weItem.type === 'scene' && !added.item.hdExtracted,
      };
      const payload = serializeState({ applyRes, imported });
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'app_open_dir': {
      const res = openPresetLocation(args.id || '');
      return { content: [{ type: 'text', text: JSON.stringify(res) }], structuredContent: res };
    }
    case 'app_capture_frame': {
      const added = await captureCurrentVideoFrame();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const payload = serializeState({ applyRes, capturedName: added.item.name });
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    default:
      throw new Error(`未知工具: ${name}`);
  }
}

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;

  try {
    let result;
    if (method === 'initialize') {
      ensureWatchDaemon();
      result = {
        protocolVersion: params?.protocolVersion || '2025-03-26',
        capabilities: {
          tools: {},
          resources: {},
        },
        serverInfo: { name: 'agy-wallpaper', version: '1.0.0' },
      };
    } else if (method === 'ping') {
      result = {};
    } else if (method === 'tools/list') {
      result = { tools: TOOLS };
    } else if (method === 'tools/call') {
      result = await handleToolCall(params?.name, params?.arguments || {});
    } else if (method === 'resources/list') {
      result = {
        resources: [
          {
            uri: UI_URI,
            name: '壁纸设置面板',
            mimeType: 'text/html;profile=mcp-app',
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    } else if (method === 'resources/read') {
      if (params?.uri !== UI_URI) throw new Error(`未知资源: ${params?.uri}`);
      result = {
        contents: [
          {
            uri: UI_URI,
            mimeType: 'text/html;profile=mcp-app',
            text: readPanelHtml(),
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    } else {
      if (id !== undefined) {
        send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
      }
      return;
    }

    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, result });
    }
  } catch (err) {
    logLine(`mcp error (${method}): ${err?.message || err}`);
    if (id !== undefined) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err?.message || String(err) }],
        },
      });
    }
  }
}

try {
  ensureWatchDaemon();
} catch {}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    handleMessage(parsed);
  } catch (err) {
    logLine(`parse error: ${err?.message || err}`);
  }
});
