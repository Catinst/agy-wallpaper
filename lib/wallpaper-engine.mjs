import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, normalize, relative, resolve, isAbsolute } from 'node:path';

const WE_APPID = '431960';
const WE_CACHE_PATH = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-wallpaper', 'we-cache.json');
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|m4v|mov)$/i;

function isContained(parentDir, targetPath) {
  const rel = relative(resolve(parentDir), resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function getSteamRoots() {
  const roots = new Set();
  const add = (p) => {
    if (!p) return;
    const norm = normalize(String(p).trim());
    if (norm && existsSync(norm)) roots.add(norm);
  };

  const envRaw = (process.env.AGY_WE_STEAM_ROOT || process.env.DSH_WE_STEAM_ROOT || '').trim();
  if (envRaw) {
    for (const part of envRaw.split(/[,;]/)) add(part);
  }

  if (process.platform === 'win32') {
    try {
      const regExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
      const out = execFileSync(regExe, ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      const m = /SteamPath\s+REG_SZ\s+(.+)/i.exec(out || '');
      if (m) add(m[1].trim());
    } catch {}
    for (const p of [
      'C:\\Program Files (x86)\\Steam',
      'C:\\Program Files\\Steam',
      'D:\\Steam',
      'D:\\SteamLibrary',
      'E:\\SteamLibrary',
    ]) add(p);
  } else if (process.platform === 'darwin') {
    add(join(homedir(), 'Library', 'Application Support', 'Steam'));
  } else {
    add(join(homedir(), '.local', 'share', 'Steam'));
    add(join(homedir(), '.steam', 'steam'));
  }

  // 解析 libraryfolders.vdf 发现所有 Steam 库目录
  const expanded = new Set();
  const seenLower = new Set();
  const addUnique = (p) => {
    const norm = normalize(p);
    const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
    if (seenLower.has(key) || !existsSync(norm)) return;
    seenLower.add(key);
    expanded.add(norm);
  };

  for (const r of roots) {
    addUnique(r);
    const vdf = join(r, 'steamapps', 'libraryfolders.vdf');
    if (existsSync(vdf)) {
      try {
        const txt = readFileSync(vdf, 'utf8');
        for (const m of txt.matchAll(/"path"\s+"([^"]+)"/g)) {
          addUnique(m[1].replace(/\\\\/g, '\\'));
        }
      } catch {}
    }
  }
  return [...expanded];
}

function getScanDirs(customDir = '') {
  const dirs = [];
  const seen = new Set();
  const pushDir = (d, source) => {
    const norm = normalize(d);
    const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
    if (seen.has(key) || !existsSync(norm)) return;
    seen.add(key);
    dirs.push({ dir: norm, source });
  };

  if (customDir && existsSync(customDir)) {
    pushDir(customDir, 'custom');
  }

  for (const lib of getSteamRoots()) {
    pushDir(join(lib, 'steamapps', 'workshop', 'content', WE_APPID), 'workshop');
    pushDir(join(lib, 'steamapps', 'common', 'wallpaper_engine', 'projects', 'myprojects'), 'myprojects');
    pushDir(join(lib, 'steamapps', 'common', 'wallpaper_engine', 'projects', 'defaultprojects'), 'default');
  }
  return dirs;
}

function readWeProject(projectDir, source) {
  const pj = join(projectDir, 'project.json');
  if (!existsSync(pj)) return null;
  try {
    const o = JSON.parse(readFileSync(pj, 'utf8'));
    if (!o || typeof o !== 'object') return null;
    const declared = String(o.type || '').trim().toLowerCase();
    if (declared === 'application') return null;

    let fileRel = typeof o.file === 'string' && o.file.trim() ? o.file.trim() : '';
    let type = declared || '';
    if (!type && fileRel) {
      if (VIDEO_EXT_RE.test(fileRel)) type = 'video';
      else if (IMAGE_EXT_RE.test(fileRel)) type = 'image';
      else if (/\.html?$/i.test(fileRel)) type = 'web';
      else type = 'scene';
    }
    if (!type) type = 'scene';

    let filePath = '';
    if (fileRel) {
      const candidate = resolve(projectDir, fileRel);
      if (isContained(projectDir, candidate) && existsSync(candidate)) {
        filePath = candidate;
      }
    }

    let previewPath = '';
    if (typeof o.preview === 'string' && o.preview.trim()) {
      const pCand = resolve(projectDir, o.preview.trim());
      if (isContained(projectDir, pCand) && existsSync(pCand)) {
        previewPath = pCand;
      }
    }
    if (!previewPath && type === 'image' && filePath && IMAGE_EXT_RE.test(filePath)) {
      previewPath = filePath;
    }

    // 决定导入后的媒体类型：
    // video + 浏览器可播格式 (mp4/webm/m4v/mov) => 真视频动态壁纸
    // image + 原图 => 静态图/GIF 壁纸
    // scene / web 或无法直播的视频 => 使用 preview 预览图（含 preview.gif 动图）
    let importKind = '';
    let mediaPath = '';
    if (type === 'video' && filePath && VIDEO_EXT_RE.test(filePath)) {
      importKind = 'video';
      mediaPath = filePath;
    } else if (type === 'image' && filePath && IMAGE_EXT_RE.test(filePath)) {
      importKind = 'image';
      mediaPath = filePath;
    } else if (previewPath && IMAGE_EXT_RE.test(previewPath)) {
      importKind = 'image';
      mediaPath = previewPath;
    } else {
      return null;
    }

    const st = statSync(projectDir);
    return {
      id: basename(projectDir),
      title: (typeof o.title === 'string' && o.title.trim()) ? o.title.trim() : basename(projectDir),
      type,
      importKind,
      source,
      dir: projectDir,
      mediaPath,
      previewPath: previewPath || (importKind === 'image' ? mediaPath : ''),
      previewExt: previewPath ? extname(previewPath).toLowerCase() : '',
      mtimeMs: st.mtimeMs,
    };
  } catch {
    return null;
  }
}

function readWeCache() {
  try {
    if (!existsSync(WE_CACHE_PATH)) return null;
    const data = JSON.parse(readFileSync(WE_CACHE_PATH, 'utf8'));
    if (data && Array.isArray(data.items) && Array.isArray(data.roots)) {
      return data;
    }
  } catch {}
  return null;
}

function writeWeCache(payload) {
  try {
    mkdirSync(dirname(WE_CACHE_PATH), { recursive: true });
    writeFileSync(WE_CACHE_PATH, JSON.stringify(payload), 'utf8');
  } catch {}
}

function scanAllFresh(customDir = '') {
  const scanDirs = getScanDirs(customDir);
  const items = [];
  const seenIds = new Set();

  for (const { dir, source } of scanDirs) {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const proj = readWeProject(join(dir, ent.name), source);
      if (!proj) continue;
      if (seenIds.has(proj.id)) continue;
      seenIds.add(proj.id);
      items.push(proj);
    }
  }

  items.sort((a, b) => {
    if (a.importKind !== b.importKind) return a.importKind === 'video' ? -1 : 1;
    return b.mtimeMs - a.mtimeMs;
  });

  const result = {
    cachedAt: Date.now(),
    roots: scanDirs.map((d) => d.dir),
    items,
  };
  if (!customDir) writeWeCache(result);
  return result;
}

export function scanWallpaperEngine({ query = '', type = '', customDir = '', limit = 120, force = false } = {}) {
  let raw = (!force && !customDir) ? readWeCache() : null;
  let fromCache = Boolean(raw);
  if (!raw) {
    raw = scanAllFresh(customDir);
    fromCache = false;
  }

  const q = String(query || '').trim().toLowerCase();
  const tFilter = String(type || '').trim().toLowerCase();
  const filtered = raw.items.filter((proj) => {
    if (tFilter && tFilter !== 'all' && proj.type !== tFilter) return false;
    if (q && !proj.title.toLowerCase().includes(q) && !proj.id.toLowerCase().includes(q)) return false;
    return true;
  });

  return {
    roots: raw.roots,
    cachedAt: raw.cachedAt,
    fromCache,
    total: filtered.length,
    items: filtered.slice(0, Math.max(1, Math.min(300, Number(limit) || 120))),
  };
}

export function findWeItemById(weId, customDir = '') {
  const target = String(weId || '').trim();
  if (!target) return null;
  const cached = !customDir ? readWeCache() : null;
  if (cached) {
    const hit = cached.items.find((x) => x.id === target);
    if (hit && existsSync(hit.mediaPath)) return hit;
  }
  const fresh = scanAllFresh(customDir);
  return fresh.items.find((x) => x.id === target) || null;
}

export function readWePreviewDataUrl(previewPath) {
  if (!previewPath || !existsSync(previewPath)) return '';
  try {
    const buf = readFileSync(previewPath);
    if (buf.length > 4 * 1024 * 1024) return '';
    const ext = extname(previewPath).slice(1).toLowerCase();
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
      : ext === 'webp' ? 'image/webp'
      : ext === 'gif' ? 'image/gif'
      : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}
