import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSceneHdImage } from './scene-pkg-extract.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = resolve(__dirname, '..');
export const DATA_DIR = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-wallpaper');
export const PRESETS_DIR = join(DATA_DIR, 'presets');
export const CONFIG_PATH = join(DATA_DIR, 'config.json');
export const PRESETS_INDEX_PATH = join(DATA_DIR, 'presets.json');
export const PID_PATH = join(DATA_DIR, 'watch.pid');
export const LOG_PATH = join(DATA_DIR, 'watch.log');
export const MEDIA_SERVER_PATH = join(DATA_DIR, 'media-server.json');

const STYLE_ID = 'agy-wallpaper-injected';
const SRC_STYLE_ID = 'agy-wallpaper-src-style';
const IFRAME_STYLE_ID = 'agy-wallpaper-iframe-style';

const DEFAULT_CONFIG = {
  enabled: true,
  activeId: '',
  dim: 0.5,
  sidebarBlur: 16,
  composerBlur: 20,
  dialogBlurEnabled: true,
  dialogBlur: 16,
  // 画面调色与布局（借鉴 dsh-wallpaper-engine）
  wallpaperBlur: 0,
  brightness: 100,
  saturate: 100,
  contrast: 100,
  objectFit: 'cover',
  flip: false,
  posX: 50,
  posY: 50,
  zoom: 100,
  // 视频动态壁纸播放控制
  videoPaused: false,
  playbackRate: 1,
  videoVolume: 0,
  pauseOnHidden: true,
  pauseOnBlur: true,
  videoQuality: 'medium',
};

const IFRAME_CSS = `
html {
  background: linear-gradient(160deg,
    rgba(38, 26, 60, 0.92) 0%,
    rgba(22, 18, 34, 0.93) 45%,
    rgba(11, 11, 18, 0.95) 100%) !important;
  background-attachment: fixed !important;
  min-height: 100% !important;
}
body {
  background: transparent !important;
  min-height: 100vh !important;
}
#root, #app, .app, main {
  min-height: 100vh !important;
}
.sidebar-nav { background-color: transparent !important; }
body, body * { text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45); }
`;

function ensureDirs() {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(PRESETS_DIR, { recursive: true });
}

function atomicWriteJson(filePath, data) {
  ensureDirs();
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  renameSync(tmp, filePath);
}

export function logLine(msg) {
  try {
    ensureDirs();
    if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > 256 * 1024) {
      writeFileSync(LOG_PATH, '', 'utf8');
    }
    writeFileSync(LOG_PATH, `${new Date().toISOString()} ${msg}\n`, { flag: 'a', encoding: 'utf8' });
  } catch {}
}

function clamp(num, min, max, fallback) {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function mimeFromExt(ext) {
  const clean = String(ext || '').replace(/^\./, '').toLowerCase();
  if (clean === 'jpg' || clean === 'jpeg') return 'image/jpeg';
  if (clean === 'webp') return 'image/webp';
  if (clean === 'gif') return 'image/gif';
  return 'image/png';
}

function extFromMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('webp')) return '.webp';
  if (m.includes('gif')) return '.gif';
  return '.png';
}

function readPresetsRaw() {
  try {
    if (!existsSync(PRESETS_INDEX_PATH)) return [];
    const arr = JSON.parse(readFileSync(PRESETS_INDEX_PATH, 'utf8'));
    return Array.isArray(arr)
      ? arr.filter((p) => {
          if (!p || !p.id) return false;
          if (p.kind === 'video') return Boolean(p.mediaPath && existsSync(p.mediaPath));
          return Boolean(p.file && existsSync(join(PRESETS_DIR, p.file)));
        })
      : [];
  } catch {
    return [];
  }
}

function savePresetsRaw(list) {
  atomicWriteJson(PRESETS_INDEX_PATH, list);
}

function ensureInitialFiles() {
  ensureDirs();
  if (!existsSync(PRESETS_INDEX_PATH)) {
    savePresetsRaw([]);
  }
  if (!existsSync(CONFIG_PATH)) {
    atomicWriteJson(CONFIG_PATH, { ...DEFAULT_CONFIG });
  }
}

export function getState() {
  ensureInitialFiles();
  let config = { ...DEFAULT_CONFIG };
  try {
    config = { ...DEFAULT_CONFIG, ...JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) };
  } catch {}
  const presets = readPresetsRaw();
  if ((!config.activeId || !presets.some((p) => p.id === config.activeId)) && presets.length > 0) {
    config.activeId = presets[0].id;
    atomicWriteJson(CONFIG_PATH, config);
  }
  return { config, presets };
}

const ALLOWED_FITS = new Set(['cover', 'contain', 'fill']);
const ALLOWED_QUALITIES = new Set(['high', 'medium', 'low']);

export function updateConfig(patch = {}) {
  const { config, presets } = getState();
  const next = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : config.enabled,
    activeId: typeof patch.activeId === 'string' && presets.some((p) => p.id === patch.activeId)
      ? patch.activeId
      : config.activeId,
    dim: patch.dim !== undefined ? clamp(patch.dim, 0, 0.95, config.dim) : config.dim,
    sidebarBlur: patch.sidebarBlur !== undefined ? clamp(patch.sidebarBlur, 0, 100, config.sidebarBlur) : config.sidebarBlur,
    composerBlur: patch.composerBlur !== undefined ? clamp(patch.composerBlur, 0, 100, config.composerBlur) : config.composerBlur,
    dialogBlurEnabled: typeof patch.dialogBlurEnabled === 'boolean' ? patch.dialogBlurEnabled : config.dialogBlurEnabled,
    dialogBlur: patch.dialogBlur !== undefined ? clamp(patch.dialogBlur, 0, 100, config.dialogBlur) : config.dialogBlur,
    wallpaperBlur: patch.wallpaperBlur !== undefined ? clamp(patch.wallpaperBlur, 0, 40, config.wallpaperBlur) : config.wallpaperBlur,
    brightness: patch.brightness !== undefined ? clamp(patch.brightness, 30, 150, config.brightness) : config.brightness,
    saturate: patch.saturate !== undefined ? clamp(patch.saturate, 0, 200, config.saturate) : config.saturate,
    contrast: patch.contrast !== undefined ? clamp(patch.contrast, 50, 150, config.contrast) : config.contrast,
    objectFit: typeof patch.objectFit === 'string' && ALLOWED_FITS.has(patch.objectFit) ? patch.objectFit : config.objectFit,
    flip: typeof patch.flip === 'boolean' ? patch.flip : config.flip,
    posX: patch.posX !== undefined ? clamp(patch.posX, 0, 100, config.posX) : config.posX,
    posY: patch.posY !== undefined ? clamp(patch.posY, 0, 100, config.posY) : config.posY,
    zoom: patch.zoom !== undefined ? clamp(patch.zoom, 100, 200, config.zoom) : config.zoom,
    videoPaused: typeof patch.videoPaused === 'boolean' ? patch.videoPaused : config.videoPaused,
    playbackRate: patch.playbackRate !== undefined ? clamp(patch.playbackRate, 0.25, 2, config.playbackRate) : config.playbackRate,
    videoVolume: patch.videoVolume !== undefined ? clamp(patch.videoVolume, 0, 100, config.videoVolume) : config.videoVolume,
    pauseOnHidden: typeof patch.pauseOnHidden === 'boolean' ? patch.pauseOnHidden : config.pauseOnHidden,
    pauseOnBlur: typeof patch.pauseOnBlur === 'boolean' ? patch.pauseOnBlur : config.pauseOnBlur,
    videoQuality: typeof patch.videoQuality === 'string' && ALLOWED_QUALITIES.has(patch.videoQuality) ? patch.videoQuality : config.videoQuality,
  };
  atomicWriteJson(CONFIG_PATH, next);
  return { config: next, presets };
}

function compressImageBufferIfNeeded(buf, ext) {
  if (process.platform !== 'win32' || buf.length <= 1.5 * 1024 * 1024 || ext.toLowerCase() === '.gif') {
    return { buf, mime: mimeFromExt(ext), ext };
  }
  ensureDirs();
  const ps1 = join(PLUGIN_ROOT, 'scripts', 'compress-image.ps1');
  const tmpSrc = join(DATA_DIR, `tmp-src-${process.pid}${ext}`);
  const tmpDst = join(DATA_DIR, `tmp-dst-${process.pid}.jpg`);
  try {
    writeFileSync(tmpSrc, buf);
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const r = spawnSync(psExe, [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1,
      '-Source', tmpSrc, '-Dest', tmpDst,
    ], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    if (r.status === 0 && existsSync(tmpDst)) {
      const compressed = readFileSync(tmpDst);
      if (compressed.length > 0) {
        return { buf: compressed, mime: 'image/jpeg', ext: '.jpg' };
      }
    }
  } catch {}
  finally {
    try { if (existsSync(tmpSrc)) unlinkSync(tmpSrc); } catch {}
    try { if (existsSync(tmpDst)) unlinkSync(tmpDst); } catch {}
  }
  return { buf, mime: mimeFromExt(ext), ext };
}

export function addPresetFromFile(imagePath, name = '') {
  const abs = resolve(String(imagePath || '').trim());
  if (!abs || !existsSync(abs)) {
    throw new Error(`找不到图片文件: ${imagePath}`);
  }
  const rawBuf = readFileSync(abs);
  const rawExt = extname(abs) || '.png';
  const label = String(name || '').trim() || basename(abs, rawExt);
  return addPresetFromBuffer(rawBuf, rawExt, label);
}

export function addPresetFromBase64(base64Data, fileName = 'wallpaper.png', name = '') {
  const cleanB64 = String(base64Data || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const rawBuf = Buffer.from(cleanB64, 'base64');
  if (!rawBuf.length) throw new Error('图片数据为空');
  const rawExt = extname(fileName) || '.png';
  const label = String(name || '').trim() || basename(fileName, rawExt) || '自定义壁纸';
  return addPresetFromBuffer(rawBuf, rawExt, label);
}

function addPresetFromBuffer(rawBuf, rawExt, label) {
  const { config, presets } = getState();
  const { buf, mime, ext } = compressImageBufferIfNeeded(rawBuf, rawExt);
  const id = `wp-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const fileName = `${id}${ext}`;
  writeFileSync(join(PRESETS_DIR, fileName), buf);
  const item = {
    id,
    name: label.slice(0, 48),
    file: fileName,
    mime,
    size: buf.length,
    createdAt: Date.now(),
  };
  const nextPresets = [item, ...presets];
  savePresetsRaw(nextPresets);
  const nextConfig = { ...config, enabled: true, activeId: id };
  atomicWriteJson(CONFIG_PATH, nextConfig);
  return { item, config: nextConfig, presets: nextPresets };
}

export function addPresetFromWallpaperEngine(weItem) {
  if (!weItem || !weItem.mediaPath || !existsSync(weItem.mediaPath)) {
    throw new Error('壁纸引擎项目文件不存在');
  }
  const { config, presets } = getState();
  // 若已导入过同一个 WE 项目 ID：如果是已提取高清或非 scene，直接切换；否则允许升级覆盖为高清版
  const existing = presets.find((p) => p.weId && p.weId === weItem.id);
  if (existing && (weItem.type !== 'scene' || existing.hdExtracted)) {
    const nextConfig = { ...config, enabled: true, activeId: existing.id };
    atomicWriteJson(CONFIG_PATH, nextConfig);
    return { item: existing, config: nextConfig, presets };
  }

  if (weItem.importKind === 'video') {
    const id = `we-v-${weItem.id}`;
    let previewFile = '';
    let previewMime = 'image/jpeg';
    if (weItem.previewPath && existsSync(weItem.previewPath)) {
      const pBuf = readFileSync(weItem.previewPath);
      const pExt = extname(weItem.previewPath) || '.jpg';
      const comp = compressImageBufferIfNeeded(pBuf, pExt);
      previewFile = `${id}-preview${comp.ext}`;
      previewMime = comp.mime;
      writeFileSync(join(PRESETS_DIR, previewFile), comp.buf);
    }
    const item = {
      id,
      weId: weItem.id,
      kind: 'video',
      name: String(weItem.title || weItem.id).slice(0, 48),
      mediaPath: weItem.mediaPath,
      file: previewFile,
      mime: previewMime,
      size: statSync(weItem.mediaPath).size,
      createdAt: Date.now(),
    };
    const nextPresets = [item, ...presets];
    savePresetsRaw(nextPresets);
    const nextConfig = { ...config, enabled: true, activeId: id };
    atomicWriteJson(CONFIG_PATH, nextConfig);
    return { item, config: nextConfig, presets: nextPresets };
  }

  // 场景壁纸优先从 scene.pkg 提取 2K/4K 高清主背景纹理，提取不到再回退到 preview
  let rawBuf = null;
  let rawExt = '.jpg';
  let hdExtracted = false;
  let resolution = '';
  if (weItem.type === 'scene' && weItem.dir) {
    const hd = extractSceneHdImage(weItem.dir);
    if (hd && hd.buffer && hd.buffer.length > 0) {
      rawBuf = hd.buffer;
      rawExt = hd.ext || '.png';
      hdExtracted = true;
      resolution = `${hd.width}x${hd.height}`;
    }
  }
  if (!rawBuf) {
    rawBuf = readFileSync(weItem.mediaPath);
    rawExt = extname(weItem.mediaPath) || '.jpg';
  }

  // 若旧版已导入过低清 preview，先删除旧条目避免重复
  if (existing) {
    try { deletePreset(existing.id); } catch {}
  }

  const res = addPresetFromBuffer(rawBuf, rawExt, String(weItem.title || weItem.id));
  res.item.weId = weItem.id;
  if (hdExtracted) {
    res.item.hdExtracted = true;
    res.item.resolution = resolution;
  }
  savePresetsRaw(res.presets);
  return res;
}

export function deletePreset(id) {
  const { config, presets } = getState();
  const target = presets.find((p) => p.id === id);
  if (!target) throw new Error('未找到该壁纸预设');
  const nextPresets = presets.filter((p) => p.id !== id);
  if (target.file) {
    try { rmSync(join(PRESETS_DIR, target.file), { force: true }); } catch {}
  }
  savePresetsRaw(nextPresets);
  let nextActive = config.activeId;
  if (nextActive === id) {
    nextActive = nextPresets[0]?.id || '';
  }
  const nextConfig = { ...config, activeId: nextActive };
  atomicWriteJson(CONFIG_PATH, nextConfig);
  return { config: nextConfig, presets: nextPresets };
}

export function getMediaServerPort() {
  try {
    if (!existsSync(MEDIA_SERVER_PATH)) return 0;
    const info = JSON.parse(readFileSync(MEDIA_SERVER_PATH, 'utf8'));
    if (!info?.port || !info?.pid) return 0;
    process.kill(info.pid, 0);
    return Number(info.port) || 0;
  } catch {
    return 0;
  }
}

export function getPresetDataUrl(preset) {
  if (!preset || !preset.file) return '';
  const p = join(PRESETS_DIR, preset.file);
  if (!existsSync(p)) return '';
  const buf = readFileSync(p);
  return `data:${preset.mime || mimeFromExt(extname(preset.file))};base64,${buf.toString('base64')}`;
}

export function buildWallpaperCss() {
  const { config, presets } = getState();
  if (!config.enabled || !config.activeId) return null;
  const active = presets.find((p) => p.id === config.activeId) || presets[0];
  if (!active) return null;

  const isVideo = active.kind === 'video' && active.mediaPath && existsSync(active.mediaPath);
  const mediaPort = isVideo ? getMediaServerPort() : 0;
  const videoUrl = isVideo && mediaPort ? `http://127.0.0.1:${mediaPort}/media/${encodeURIComponent(active.id)}` : '';
  const dataUrl = !videoUrl ? getPresetDataUrl(active) : '';
  if (!videoUrl && !dataUrl) return null;

  const srcCss = videoUrl
    ? `:root {\n  --agy-wp-src: none;\n}\n`
    : `:root {\n  --agy-wp-src: url("${dataUrl}");\n}\n`;
  const srcHash = createHash('sha1').update(videoUrl || srcCss).digest('hex').slice(0, 12);

  const filterParts = [];
  if (config.wallpaperBlur > 0) filterParts.push(`blur(${config.wallpaperBlur}px)`);
  if (config.brightness !== 100) filterParts.push(`brightness(${config.brightness}%)`);
  if (config.contrast !== 100) filterParts.push(`contrast(${config.contrast}%)`);
  if (config.saturate !== 100) filterParts.push(`saturate(${config.saturate}%)`);
  const mediaFilter = filterParts.length ? filterParts.join(' ') : 'none';
  const baseScale = (Number(config.zoom) || 100) / 100;
  const mediaScale = Number((baseScale * (config.wallpaperBlur > 0 ? 1.04 : 1)).toFixed(3));
  const mediaTransform = config.flip
    ? `scaleX(-${mediaScale}) scaleY(${mediaScale})`
    : (mediaScale !== 1 ? `scale(${mediaScale})` : 'none');
  const posX = clamp(config.posX, 0, 100, 50);
  const posY = clamp(config.posY, 0, 100, 50);
  const bgSize = config.objectFit === 'fill' ? '100% 100%' : config.objectFit;

  const css = `
:root {
  --agy-wp-dim: ${config.dim};
  --agy-wp-sidebar-blur: ${config.sidebarBlur}px;
  --agy-wp-composer-blur: ${config.composerBlur}px;
  --agy-wp-dialog-blur: ${config.dialogBlur}px;
}

html.overlay-scrollbars, body.theme-standalone {
  background-color: #000 !important;
}

#agy-wallpaper-img-layer {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  pointer-events: none !important;
  z-index: 0 !important;
  background-color: #000 !important;
  background-image: var(--agy-wp-src) !important;
  background-size: ${bgSize} !important;
  background-position: ${posX}% ${posY}% !important;
  background-repeat: no-repeat !important;
  filter: ${mediaFilter} !important;
  transform-origin: ${posX}% ${posY}% !important;
  transform: ${mediaTransform} !important;
}

#agy-wallpaper-video,
#agy-wallpaper-canvas {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  object-fit: ${config.objectFit} !important;
  object-position: ${posX}% ${posY}% !important;
  pointer-events: none !important;
  z-index: 0 !important;
  filter: ${mediaFilter} !important;
  transform-origin: ${posX}% ${posY}% !important;
  transform: ${mediaTransform} !important;
}
#agy-wallpaper-video.agy-wp-hidden-src {
  width: 2px !important;
  height: 2px !important;
  opacity: 0.001 !important;
  filter: none !important;
  transform: none !important;
}

#agy-wallpaper-video-dim {
  position: fixed !important;
  inset: 0 !important;
  pointer-events: none !important;
  z-index: 0 !important;
  background-color: rgba(0, 0, 0, var(--agy-wp-dim)) !important;
}

.agy-shell {
  position: relative;
  z-index: 1;
  background-color: transparent !important;
  background-image: none !important;
}

.agy-inset-shell {
  background-color: transparent !important;
  background-image: none !important;
}

.agy-inset-shell > .relative > .flex > .flex-1.min-h-0.flex.flex-col,
.agy-inset-shell [class~="flex-1"][class~="min-h-0"][class~="flex-col"] {
  background-color: transparent !important;
}

.agy-inset-shell div[class~="absolute"][class~="bottom-0"][class~="pointer-events-none"],
.agy-inset-shell div[class~="absolute"][class~="bottom-0"][class~="z-10"][class~="pointer-events-none"] {
  background-image: none !important;
}

.bg-sidebar {
  background-color: transparent !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

div[class~="bg-sidebar"][class~="flex-col"][class~="pb-2"] {
  background-color: rgba(17, 17, 20, 0.42) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
}

div[class~="bg-sidebar"][class~="items-center"][class~="px-2"][class~="h-full"] {
  background-color: rgba(17, 17, 20, 0.42) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
}

.bg-sidebar-muted, .bg-sidebar-secondary {
  background-color: rgba(255, 255, 255, 0.08) !important;
}
div[class~="bg-sidebar"] .agy-sidebar-raised {
  background-color: transparent !important;
  box-shadow: none !important;
}
div[class~="bg-sidebar"] .agy-sidebar-raised:hover {
  background-color: rgba(255, 255, 255, 0.08) !important;
}
div[class~="bg-sidebar"] .agy-sidebar-row[class~="bg-background"] {
  background-color: rgba(255, 255, 255, 0.055) !important;
  box-shadow: none !important;
}
div[class~="bg-sidebar"] .agy-sidebar-row[class~="bg-background"]:hover {
  background-color: rgba(255, 255, 255, 0.09) !important;
}

div[class~="pointer-events-none"][class~="absolute"][class~="inset-y-0"][class~="right-full"] {
  background-image: none !important;
}

[class*="bg-[var(--shell-canvas)]"]:not(.agy-inset-shell) {
  background-color: transparent !important;
}

.agy-inset-shell .prose, .agy-inset-shell [class*="markdown"] {
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75) !important;
}

.surface-composer {
  background-color: rgba(13, 13, 17, 0.28) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-composer-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-composer-blur)) saturate(150%) !important;
  box-shadow:
    rgba(0, 0, 0, 0.275) 0px 1px 2px 0px inset,
    rgba(13, 13, 17, 0.22) 0px 0px 0px 4px,
    rgba(255, 255, 255, 0.067) 0px 0px 0px 5px,
    rgba(0, 0, 0, 0.36) 0px 18px 40px -12px,
    rgba(0, 0, 0, 0.25) 0px 2px 8px -2px !important;
}

.surface-composer-card {
  background-color: rgba(21, 21, 26, 0.34) !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

.surface-composer .bg-background {
  background-color: transparent !important;
}

.agy-inset-shell div[class~="flex-grow"][class~="basis-0"][class~="overflow-hidden"] {
  background-color: transparent !important;
}
.agy-sheet > div[class~="z-20"] > div:has(iframe) {
  background-color: rgba(17, 17, 20, 0.42) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
}
iframe[src^="plugin://"] {
  background-color: transparent !important;
}

.agy-overlay, .pt-run-hover-card {
  background-color: rgba(17, 17, 20, 0.6) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-sidebar-blur)) saturate(150%) !important;
}

${config.dialogBlurEnabled ? `
.agy-dialog {
  background-color: rgba(14, 14, 18, 0.56) !important;
  -webkit-backdrop-filter: blur(var(--agy-wp-dialog-blur)) saturate(150%) !important;
  backdrop-filter: blur(var(--agy-wp-dialog-blur)) saturate(150%) !important;
}
.agy-dialog .bg-background {
  background-color: transparent !important;
}
.agy-dialog .bg-card {
  background-color: rgba(255, 255, 255, 0.04) !important;
}` : ''}

.agy-sheet div[class~="sticky"][class~="top-0"][class~="bg-background"] {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  isolation: isolate;
}
.agy-sheet div[class~="sticky"][class~="top-0"][class~="bg-background"]::before {
  content: "";
  position: absolute;
  inset: 0 0 -18px 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(to bottom, rgba(12, 12, 16, 0.85) 0%, rgba(12, 12, 16, 0.72) 76%, rgba(12, 12, 16, 0) 100%);
  -webkit-backdrop-filter: blur(20px) saturate(140%);
  backdrop-filter: blur(20px) saturate(140%);
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 78%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 78%, transparent 100%);
}
`;
  const hash = createHash('sha1').update(css).digest('hex').slice(0, 12);
  const videoCfg = {
    paused: Boolean(config.videoPaused),
    playbackRate: Number(config.playbackRate) || 1,
    volume: clamp(config.videoVolume, 0, 100, 0) / 100,
    pauseOnHidden: config.pauseOnHidden !== false,
    pauseOnBlur: Boolean(config.pauseOnBlur),
    quality: ALLOWED_QUALITIES.has(config.videoQuality) ? config.videoQuality : 'medium',
  };
  return { css, hash, srcCss, srcHash, videoUrl, videoCfg };
}

export function getCdpPort() {
  if (process.env.AGY_WALLPAPER_DEBUG_PORT) return Number(process.env.AGY_WALLPAPER_DEBUG_PORT);
  const home = homedir();
  const candidates = [];
  if (process.platform === 'win32') {
    const appdata = process.env.APPDATA || join(home, 'AppData', 'Roaming');
    candidates.push(join(appdata, 'Antigravity', 'DevToolsActivePort'));
  } else if (process.platform === 'darwin') {
    candidates.push(join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || join(home, '.config');
    candidates.push(join(xdg, 'Antigravity', 'DevToolsActivePort'));
  }
  for (const p of candidates) {
    try {
      const first = readFileSync(p, 'utf8').trim().split(/\r?\n/)[0];
      if (/^\d+$/.test(first)) return Number(first);
    } catch {}
  }
  return 9222;
}

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${getCdpPort()}/json/list`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`CDP HTTP ${res.status}`);
  return await res.json();
}

function evaluateCdp(wsUrl, expression, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let done = false;
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      try { ws.close(); } catch {}
      fn(arg);
    };
    const timer = setTimeout(() => finish(reject, new Error('CDP timeout')), timeoutMs);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: true },
      }));
    });
    ws.addEventListener('message', (ev) => {
      clearTimeout(timer);
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); }
      catch (e) { return finish(reject, e); }
      if (msg.id !== 1) return;
      if (msg.error) return finish(reject, new Error(JSON.stringify(msg.error)));
      const r = msg.result || {};
      if (r.exceptionDetails) return finish(reject, new Error(r.exceptionDetails.text || 'eval exception'));
      finish(resolve, r.result ? r.result.value : undefined);
    });
    ws.addEventListener('error', () => finish(reject, new Error('ws error')));
    ws.addEventListener('close', () => finish(reject, new Error('ws closed')));
  });
}

const READY_EXPR = `(() => JSON.stringify({
  shell: !!document.querySelector('.agy-shell'),
  inset: !!document.querySelector('.agy-inset-shell')
}))()`;

export async function applyWallpaperNow() {
  const targets = await listTargets();
  const pages = (targets || []).filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  const page = pages.find((t) => (t.url || '').includes('/c/'))
    || pages.find((t) => (t.title || '').includes('Antigravity'))
    || pages.find((t) => /^https?:\/\/127\.0\.0\.1:\d+\//.test(t.url || ''));
  if (!page) return { applied: false, reason: 'Antigravity 主窗口尚未就绪' };

  const info = JSON.parse((await evaluateCdp(page.webSocketDebuggerUrl, READY_EXPR, 4000)) || '{}');
  if (!info.shell || !info.inset) {
    return { applied: false, reason: '主界面 DOM 尚未渲染完成' };
  }

  const built = buildWallpaperCss();
  const pluginFrames = (targets || []).filter((t) =>
    t.type === 'iframe' && (t.url || '').startsWith('plugin://') && t.webSocketDebuggerUrl);

  if (!built) {
    const offExpr = `(() => {
      const el = document.getElementById(${JSON.stringify(STYLE_ID)});
      const srcEl = document.getElementById(${JSON.stringify(SRC_STYLE_ID)});
      const vid = document.getElementById('agy-wallpaper-video');
      const cvs = document.getElementById('agy-wallpaper-canvas');
      const imgLayer = document.getElementById('agy-wallpaper-img-layer');
      const vdim = document.getElementById('agy-wallpaper-video-dim');
      if (window.__agyWpCanvasTimer) { clearInterval(window.__agyWpCanvasTimer); window.__agyWpCanvasTimer = 0; }
      if (el) el.remove();
      if (srcEl) srcEl.remove();
      if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch {} vid.remove(); }
      if (cvs) cvs.remove();
      if (imgLayer) imgLayer.remove();
      if (vdim) vdim.remove();
      return el || srcEl || vid || cvs || imgLayer ? 'removed' : 'off';
    })()`;
    const mainRes = await evaluateCdp(page.webSocketDebuggerUrl, offExpr, 4000);
    for (const f of pluginFrames) {
      try {
        await evaluateCdp(f.webSocketDebuggerUrl, `(() => {
          const el = document.getElementById(${JSON.stringify(IFRAME_STYLE_ID)});
          if (el) el.remove();
        })()`, 3000);
      } catch {}
    }
    return { applied: false, status: mainRes };
  }

  const mainExpr = `(() => {
    try {
      const fn = window.electronNative && window.electronNative.setTitleBarOverlay;
      if (fn) fn({ color: '#00000000', symbolColor: '#e8e8e8' });
    } catch {}
    const SRC_ID = ${JSON.stringify(SRC_STYLE_ID)};
    const SRC_WANT = ${JSON.stringify(built.srcHash)};
    let srcEl = document.getElementById(SRC_ID);
    let srcUpdated = false;
    if (!srcEl || srcEl.dataset.want !== SRC_WANT) {
      if (!srcEl) {
        srcEl = document.createElement('style');
        srcEl.id = SRC_ID;
        (document.head || document.documentElement).appendChild(srcEl);
      }
      srcEl.dataset.want = SRC_WANT;
      srcEl.textContent = ${JSON.stringify(built.srcCss)};
      srcUpdated = true;
    }

    const VIDEO_URL = ${JSON.stringify(built.videoUrl || '')};
    const VCFG = ${JSON.stringify(built.videoCfg)};
    window.__agyWpVideoCfg = VCFG;
    if (!window.__agyWpBlurHooked) {
      window.__agyWpBlurHooked = true;
      const syncPlay = () => {
        const v = document.getElementById('agy-wallpaper-video');
        const c = window.__agyWpVideoCfg;
        if (!v || !c) return;
        const hiddenBlock = c.pauseOnHidden && document.hidden;
        const blurBlock = c.pauseOnBlur && !document.hasFocus();
        const shouldPause = c.paused || hiddenBlock || blurBlock;
        if (shouldPause) {
          if (window.__agyWpDrawOnce) window.__agyWpDrawOnce();
          try { v.pause(); } catch {}
          if (window.__agyWpCanvasTimer) { clearInterval(window.__agyWpCanvasTimer); window.__agyWpCanvasTimer = 0; }
        } else {
          v.play().catch(() => {});
          if (window.__agyWpStartCanvasLoop) window.__agyWpStartCanvasLoop();
        }
      };
      window.addEventListener('blur', syncPlay);
      window.addEventListener('focus', syncPlay);
      document.addEventListener('visibilitychange', syncPlay);
      window.__agyWpSyncPlay = syncPlay;
    }

    let vid = document.getElementById('agy-wallpaper-video');
    let cvs = document.getElementById('agy-wallpaper-canvas');
    let imgLayer = document.getElementById('agy-wallpaper-img-layer');
    let vdim = document.getElementById('agy-wallpaper-video-dim');
    if (VIDEO_URL) {
      if (imgLayer) imgLayer.remove();
      if (!vid) {
        vid = document.createElement('video');
        vid.id = 'agy-wallpaper-video';
        vid.crossOrigin = 'anonymous';
        vid.loop = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.style.opacity = '0';
        vid.style.transition = 'opacity 0.4s ease';
        const onReady = () => {
          vid.style.opacity = '1';
          if (window.__agyWpDrawOnce) window.__agyWpDrawOnce();
        };
        vid.addEventListener('loadeddata', onReady);
        vid.addEventListener('playing', onReady);
        document.body.prepend(vid);
      }
      if (vid.dataset.src !== VIDEO_URL) {
        vid.dataset.src = VIDEO_URL;
        vid.src = VIDEO_URL;
        srcUpdated = true;
      }
      try {
        vid.playbackRate = VCFG.playbackRate;
        vid.volume = VCFG.volume;
        vid.muted = VCFG.volume <= 0.001;
      } catch {}

      const useCanvas = VCFG.quality === 'medium' || VCFG.quality === 'low';
      if (useCanvas) {
        vid.classList.add('agy-wp-hidden-src');
        if (!cvs) {
          cvs = document.createElement('canvas');
          cvs.id = 'agy-wallpaper-canvas';
          vid.after(cvs);
        }
        const targetMaxW = VCFG.quality === 'low' ? 854 : 1280;
        const targetFps = VCFG.quality === 'low' ? 15 : 24;
        const drawOnce = () => {
          const v = document.getElementById('agy-wallpaper-video');
          const cv = document.getElementById('agy-wallpaper-canvas');
          if (!v || !cv || v.readyState < 2) return;
          const ctx = cv.getContext('2d', { alpha: false });
          if (!ctx) return;
          const vw = v.videoWidth || 1280;
          const vh = v.videoHeight || 720;
          const scale = vw > targetMaxW ? targetMaxW / vw : 1;
          const cw = Math.max(2, Math.round(vw * scale));
          const ch = Math.max(2, Math.round(vh * scale));
          if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
          ctx.drawImage(v, 0, 0, cw, ch);
        };
        window.__agyWpDrawOnce = drawOnce;
        const startLoop = () => {
          if (window.__agyWpCanvasTimer) { clearInterval(window.__agyWpCanvasTimer); window.__agyWpCanvasTimer = 0; }
          drawOnce();
          window.__agyWpCanvasTimer = setInterval(() => {
            const v = document.getElementById('agy-wallpaper-video');
            if (!v || v.paused) return;
            drawOnce();
          }, Math.round(1000 / targetFps));
        };
        window.__agyWpStartCanvasLoop = startLoop;
        // 即使当前是暂停状态，只要视频帧已就绪就立刻定格画到画布上，避免黑屏
        if (vid.readyState >= 2) drawOnce();
      } else {
        window.__agyWpDrawOnce = null;
        window.__agyWpStartCanvasLoop = null;
        if (window.__agyWpCanvasTimer) { clearInterval(window.__agyWpCanvasTimer); window.__agyWpCanvasTimer = 0; }
        if (cvs) cvs.remove();
        vid.classList.remove('agy-wp-hidden-src');
        if (vid.readyState >= 2) vid.style.opacity = '1';
      }

      if (!vdim) {
        vdim = document.createElement('div');
        vdim.id = 'agy-wallpaper-video-dim';
        (cvs || vid).after(vdim);
      }
      const bootAge = typeof performance !== 'undefined' ? performance.now() : 9999;
      if (bootAge < 2500 && !window.__agyWpBootDelayed && !VCFG.paused) {
        window.__agyWpBootDelayed = true;
        setTimeout(() => { if (window.__agyWpSyncPlay) window.__agyWpSyncPlay(); }, Math.max(300, 2500 - bootAge));
      } else if (window.__agyWpSyncPlay) {
        window.__agyWpSyncPlay();
      }
    } else {
      window.__agyWpDrawOnce = null;
      window.__agyWpStartCanvasLoop = null;
      if (window.__agyWpCanvasTimer) { clearInterval(window.__agyWpCanvasTimer); window.__agyWpCanvasTimer = 0; }
      if (cvs) cvs.remove();
      if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch {} vid.remove(); srcUpdated = true; }
      if (!imgLayer) {
        imgLayer = document.createElement('div');
        imgLayer.id = 'agy-wallpaper-img-layer';
        document.body.prepend(imgLayer);
      }
      if (!vdim) {
        vdim = document.createElement('div');
        vdim.id = 'agy-wallpaper-video-dim';
        imgLayer.after(vdim);
      }
    }

    const ID = ${JSON.stringify(STYLE_ID)};
    const WANT = ${JSON.stringify(built.hash)};
    let el = document.getElementById(ID);
    if (!srcUpdated && el && el.dataset.want === WANT) return 'ok:already';
    if (!el) {
      el = document.createElement('style');
      el.id = ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.dataset.want = WANT;
    el.textContent = ${JSON.stringify(built.css)};
    return 'injected:' + WANT;
  })()`;

  const mainStatus = String(await evaluateCdp(page.webSocketDebuggerUrl, mainExpr, 6000));
  const iframeHash = createHash('sha1').update(IFRAME_CSS).digest('hex').slice(0, 12);
  let iframeCount = 0;
  for (const f of pluginFrames) {
    try {
      await evaluateCdp(f.webSocketDebuggerUrl, `(() => {
        const ID = ${JSON.stringify(IFRAME_STYLE_ID)};
        const WANT = ${JSON.stringify(iframeHash)};
        let el = document.getElementById(ID);
        if (el && el.dataset.want === WANT) return 'ok';
        if (!el) { el = document.createElement('style'); el.id = ID; (document.head || document.documentElement).appendChild(el); }
        el.dataset.want = WANT;
        el.textContent = ${JSON.stringify(IFRAME_CSS)};
        return 'injected';
      })()`, 3500);
      iframeCount++;
    } catch {}
  }
  return { applied: true, status: mainStatus, hash: built.hash, iframes: iframeCount };
}

export async function captureCurrentVideoFrame() {
  const { config, presets } = getState();
  const active = presets.find((p) => p.id === config.activeId);
  const targets = await listTargets();
  const pages = (targets || []).filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  const page = pages.find((t) => (t.url || '').includes('/c/'))
    || pages.find((t) => (t.title || '').includes('Antigravity'))
    || pages.find((t) => /^https?:\/\/127\.0\.0\.1:\d+\//.test(t.url || ''));
  if (!page) throw new Error('Antigravity 主窗口尚未就绪');

  const expr = `(() => {
    const v = document.getElementById('agy-wallpaper-video');
    if (!v || v.readyState < 2) return '';
    const w = v.videoWidth || 1280;
    const h = v.videoHeight || 720;
    const maxW = 1920;
    const scale = w > maxW ? maxW / w : 1;
    const cw = Math.max(2, Math.round(w * scale));
    const ch = Math.max(2, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { alpha: false });
    ctx.drawImage(v, 0, 0, cw, ch);
    return c.toDataURL('image/jpeg', 0.92);
  })()`;

  const dataUrl = String((await evaluateCdp(page.webSocketDebuggerUrl, expr, 6000)) || '');
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('当前没有可截取的视频画面（请确认视频壁纸已加载）');
  }
  const baseName = active ? `${active.name.slice(0, 36)} (静帧)` : '视频静帧';
  return addPresetFromBase64(dataUrl, 'frame.jpg', baseName);
}

export function openPresetLocation(presetId = '') {
  ensureDirs();
  let targetPath = PRESETS_DIR;
  let selectFile = false;

  if (presetId) {
    const { presets } = getState();
    const item = presets.find((p) => p.id === presetId);
    if (!item) throw new Error('未找到对应的壁纸预设');
    if (item.kind === 'video' && item.mediaPath && existsSync(item.mediaPath)) {
      targetPath = item.mediaPath;
      selectFile = true;
    } else if (item.file && existsSync(join(PRESETS_DIR, item.file))) {
      targetPath = join(PRESETS_DIR, item.file);
      selectFile = true;
    }
  }

  if (process.platform === 'win32') {
    const explorer = join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe');
    const args = selectFile ? ['/select,', targetPath] : [targetPath];
    const child = spawn(explorer, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } else if (process.platform === 'darwin') {
    const args = selectFile ? ['-R', targetPath] : [targetPath];
    const child = spawn('open', args, { detached: true, stdio: 'ignore' });
    child.unref();
  } else {
    const dir = selectFile ? dirname(targetPath) : targetPath;
    const child = spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' });
    child.unref();
  }
  return { opened: targetPath, selectFile };
}

export function isWatchRunning() {
  try {
    if (!existsSync(PID_PATH)) return false;
    const pid = Number(readFileSync(PID_PATH, 'utf8').trim());
    if (!pid) return false;
    process.kill(pid, 0);
    return pid;
  } catch {
    return false;
  }
}

export function ensureWatchDaemon() {
  ensureDirs();
  const runningPid = isWatchRunning();
  if (runningPid) return { started: false, pid: runningPid };

  const daemonScript = join(PLUGIN_ROOT, 'scripts', 'watch-daemon.mjs');
  const child = spawn(process.execPath, [daemonScript], {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    cwd: DATA_DIR,
  });
  child.unref();
  return { started: true, pid: child.pid };
}
