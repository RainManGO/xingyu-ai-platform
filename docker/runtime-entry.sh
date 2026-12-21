#!/bin/sh
set -eu
# 运行时入口：/workspace/dist 只读挂载；根文件系统只读，复制到 tmpfs 并链接预烘 node_modules。
DEPS="${RUNTIME_NODE_MODULES:-/opt/xingyu/deps/node_modules}"

if [ "${1:-}" = "migrate" ]; then
  shift
  # 迁移入口：W1-18 app-sdk 提供 dist/migrate.js 后在此接入。
  exec node /opt/xingyu/sdk/app-sdk/dist/migrate.js "$@"
fi

DIST="${APP_DIST:-/workspace/dist}"
ENTRY="${APP_ENTRY:-server.js}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/xingyu-app.XXXXXX")"
cp -a "$DIST"/. "$WORK"/
if [ -d "$DEPS" ] && [ ! -e "$WORK/node_modules" ]; then
  ln -s "$DEPS" "$WORK/node_modules"
fi

cd "$WORK"
exec node "$ENTRY" "$@"
