import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join, normalize, relative, resolve, isAbsolute } from 'node:path';

const WE_APPID = '431960';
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

export function scanWallpaperEngine({ query = '', type = '', customDir = '', limit = 120 } = {}) {
  const scanDirs = getScanDirs(customDir);
  const items = [];
  const seenIds = new Set();
  const q = String(query || '').trim().toLowerCase();
  const tFilter = String(type || '').trim().toLowerCase();

  for (const { dir, source } of scanDirs) {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const proj = readWeProject(join(dir, ent.name), source);
      if (!proj) continue;
      if (seenIds.has(proj.id)) continue;
      seenIds.add(proj.id);
      if (tFilter && tFilter !== 'all' && proj.type !== tFilter) continue;
      if (q && !proj.title.toLowerCase().includes(q) && !proj.id.toLowerCase().includes(q)) continue;
      items.push(proj);
    }
  }

  // 视频优先排前，其次按修改时间倒序
  items.sort((a, b) => {
    if (a.importKind !== b.importKind) return a.importKind === 'video' ? -1 : 1;
    return b.mtimeMs - a.mtimeMs;
  });

  return {
    roots: scanDirs.map((d) => d.dir),
    total: items.length,
    items: items.slice(0, Math.max(1, Math.min(300, Number(limit) || 120))),
  };
}

export function findWeItemById(weId, customDir = '') {
  const target = String(weId || '').trim();
  if (!target) return null;
  const { items } = scanWallpaperEngine({ customDir, limit: 500 });
  return items.find((x) => x.id === target) || null;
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
