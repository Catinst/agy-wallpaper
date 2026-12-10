import { existsSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PURGE = process.argv.includes('--purge');
const TARGET_DIR = join(homedir(), '.gemini', 'config', 'plugins', 'agy-wallpaper');
const DATA_DIR = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-wallpaper');
const PID_PATH = join(DATA_DIR, 'watch.pid');

if (existsSync(PID_PATH)) {
  try {
    const pid = Number(readFileSync(PID_PATH, 'utf8').trim());
    if (pid) process.kill(pid);
  } catch {}
  try { unlinkSync(PID_PATH); } catch {}
}

if (existsSync(TARGET_DIR)) {
  rmSync(TARGET_DIR, { recursive: true, force: true });
  console.log(`已卸载插件目录：${TARGET_DIR}`);
} else {
  console.log('未检测到已安装的 Agy Wallpaper 插件目录。');
}

if (PURGE) {
  if (existsSync(DATA_DIR)) {
    rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(`已彻底清理壁纸数据目录：${DATA_DIR}`);
  }
} else {
  console.log(`已保留个人壁纸库与配置（${DATA_DIR}）；如需彻底删除请传入 --purge 参数。`);
}
