import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SOURCE_ROOT = resolve(__dirname, '..');
const [major] = process.versions.node.split('.').map(Number);

if (major < 22) {
  console.error(`需要 Node.js 22 或更高版本，当前版本为 ${process.versions.node}`);
  process.exit(1);
}

const TARGET_DIR = join(homedir(), '.gemini', 'config', 'plugins', 'agy-wallpaper');
const DATA_DIR = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-wallpaper');
const PID_PATH = join(DATA_DIR, 'watch.pid');

const COPY_ITEMS = [
  'plugin.json',
  'package.json',
  'hooks.json',
  'mcp_config.json',
  'LICENSE',
  'README.md',
  'assets',
  'docs',
  'lib',
  'scripts',
  'skills',
];

function stopExistingDaemon() {
  if (!existsSync(PID_PATH)) return;
  try {
    const pid = Number(readFileSync(PID_PATH, 'utf8').trim());
    if (pid) process.kill(pid);
  } catch {}
  try { unlinkSync(PID_PATH); } catch {}
}

try {
  const pkg = JSON.parse(readFileSync(join(SOURCE_ROOT, 'package.json'), 'utf8'));
  stopExistingDaemon();

  mkdirSync(dirname(TARGET_DIR), { recursive: true });
  if (resolve(SOURCE_ROOT).toLowerCase() !== resolve(TARGET_DIR).toLowerCase()) {
    if (existsSync(TARGET_DIR)) rmSync(TARGET_DIR, { recursive: true, force: true });
    mkdirSync(TARGET_DIR, { recursive: true });
    for (const item of COPY_ITEMS) {
      const from = join(SOURCE_ROOT, item);
      if (existsSync(from)) {
        cpSync(from, join(TARGET_DIR, item), { recursive: true });
      }
    }
  }

  spawnSync(process.execPath, [join(TARGET_DIR, 'scripts', 'ensure-watch.mjs')], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 8000,
  });

  console.log(`已安装 Agy Wallpaper v${pkg.version}`);
  console.log(`安装目录：${TARGET_DIR}`);
  console.log(`数据目录：${DATA_DIR}（已保留原有壁纸库与配置）`);
  console.log('请重新打开 Antigravity，或在「插件 → 已安装」中启用 Agy Wallpaper；安装过程未关闭客户端。');
} catch (err) {
  console.error('安装失败：' + (err?.message || err));
  process.exit(1);
}
