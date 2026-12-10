import { ensureWatchDaemon, logLine } from '../lib/wallpaper-core.mjs';

try {
  // 仅确保后台守护进程在跑，绝不在 SessionStart 钩子内阻塞等待 CDP 注入
  ensureWatchDaemon();
} catch (err) {
  logLine(`ensure-watch error: ${err?.message || err}`);
}
process.exit(0);
