import { createReadStream, existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import {
  applyWallpaperNow,
  getState,
  isWatchRunning,
  logLine,
  MEDIA_SERVER_PATH,
  PID_PATH,
} from '../lib/wallpaper-core.mjs';

const existing = isWatchRunning();
if (existing && existing !== process.pid) {
  process.exit(0);
}

writeFileSync(PID_PATH, String(process.pid), 'utf8');

function videoMime(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  return 'video/mp4';
}

const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const m = /^\/media\/([^/?#]+)/.exec(req.url || '');
  if (!m) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const presetId = decodeURIComponent(m[1]);
  const { presets } = getState();
  const preset = presets.find((p) => p.id === presetId && p.kind === 'video' && p.mediaPath && existsSync(p.mediaPath));
  if (!preset) {
    res.writeHead(404);
    res.end('Media not found');
    return;
  }

  try {
    const stat = statSync(preset.mediaPath);
    const total = stat.size;
    const mime = videoMime(preset.mediaPath);
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start <= end && start < total) {
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': mime,
            'Cache-Control': 'no-cache',
          });
          if (req.method === 'HEAD') { res.end(); return; }
          createReadStream(preset.mediaPath, { start, end }).pipe(res);
          return;
        }
      }
    }
    res.writeHead(200, {
      'Accept-Ranges': 'bytes',
      'Content-Length': total,
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(preset.mediaPath).pipe(res);
  } catch (err) {
    res.writeHead(500);
    res.end(String(err?.message || err));
  }
});

const cleanup = () => {
  try { server.close(); } catch {}
  try {
    if (existsSync(PID_PATH) && Number(readFileSync(PID_PATH, 'utf8').trim()) === process.pid) {
      unlinkSync(PID_PATH);
    }
  } catch {}
  try {
    if (existsSync(MEDIA_SERVER_PATH)) {
      const info = JSON.parse(readFileSync(MEDIA_SERVER_PATH, 'utf8'));
      if (info?.pid === process.pid) unlinkSync(MEDIA_SERVER_PATH);
    }
  } catch {}
};

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

await new Promise((resolve) => {
  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      writeFileSync(MEDIA_SERVER_PATH, JSON.stringify({ port: addr.port, pid: process.pid }), 'utf8');
      logLine(`watch-daemon started pid=${process.pid} mediaPort=${addr.port}`);
    }
    resolve();
  });
});

async function tick() {
  try {
    const res = await applyWallpaperNow();
    if (res.status && !String(res.status).startsWith('ok:')) {
      logLine(`apply: ${JSON.stringify(res)}`);
    }
  } catch (err) {
    logLine(`tick error: ${err?.message || err}`);
  }
}

await tick();
setInterval(tick, 6000);
