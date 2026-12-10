import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { applyWallpaperNow, logLine, PID_PATH, isWatchRunning } from '../lib/wallpaper-core.mjs';

const existing = isWatchRunning();
if (existing && existing !== process.pid) {
  process.exit(0);
}

writeFileSync(PID_PATH, String(process.pid), 'utf8');
const cleanup = () => {
  try {
    if (existsSync(PID_PATH) && Number(readFileSync(PID_PATH, 'utf8').trim()) === process.pid) {
      unlinkSync(PID_PATH);
    }
  } catch {}
};
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

logLine(`watch-daemon started pid=${process.pid}`);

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
