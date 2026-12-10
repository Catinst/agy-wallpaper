#!/usr/bin/env sh
set -eu
DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "未找到 Node.js，请先安装 Node.js 22 或更高版本。" >&2
  exit 1
fi
exec "$NODE_BIN" "$DIR/scripts/uninstall.mjs" "$@"
