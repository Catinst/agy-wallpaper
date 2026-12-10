import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  addPresetFromBase64,
  addPresetFromFile,
  applyWallpaperNow,
  deletePreset,
  ensureWatchDaemon,
  getPresetDataUrl,
  getState,
  isWatchRunning,
  logLine,
  updateConfig,
} from '../lib/wallpaper-core.mjs';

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
      size: p.size || 0,
      createdAt: p.createdAt,
      previewUrl: getPresetDataUrl(p),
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
      },
    },
  },
  // 以下为面板 UI 专用工具（对模型隐藏）
  {
    name: 'app_get_state',
    description: '获取壁纸面板完整状态与预览图',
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
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'wallpaper_panel': {
      ensureWatchDaemon();
      const applyRes = await applyWallpaperNow().catch((e) => ({ applied: false, reason: e.message }));
      const st = getState();
      return {
        content: [{ type: 'text', text: `已打开壁纸设置面板（当前状态：${st.config.enabled ? '已开启' : '已关闭'}，共 ${st.presets.length} 张预设）。` }],
        structuredContent: { ok: true, config: st.config, presetCount: st.presets.length, applyRes },
      };
    }
    case 'wallpaper_status': {
      const { config, presets } = getState();
      const watchPid = isWatchRunning() || null;
      const summary = {
        enabled: config.enabled,
        activeId: config.activeId,
        dim: config.dim,
        sidebarBlur: config.sidebarBlur,
        composerBlur: config.composerBlur,
        dialogBlurEnabled: config.dialogBlurEnabled,
        dialogBlur: config.dialogBlur,
        watchPid,
        presets: presets.map((p) => ({ id: p.id, name: p.name, size: p.size || 0 })),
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
    case 'app_get_state': {
      const payload = serializeState();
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
      applyWallpaperNow().catch(() => {});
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
