import { applyWallpaperNow, ensureWatchDaemon, logLine } from '../lib/wallpaper-core.mjs';

try {
  ensureWatchDaemon();
  await applyWallpaperNow().catch(() => {});
} catch (err) {
  logLine(`ensure-watch error: ${err?.message || err}`);
}
process.exit(0);
