#!/bin/sh
set -eu
# 离线构建入口：/workspace/src 只读挂载，复制到 tmpfs 工作目录，链接镜像内预烘 node_modules，
# 执行构建命令（默认 pnpm build），把 dist/ 写回 /workspace/out/dist。
SRC="${BUILDER_SRC:-/workspace/src}"
OUT="${BUILDER_OUT:-/workspace/out/dist}"
DEPS="${BUILDER_NODE_MODULES:-/opt/xingyu/deps/node_modules}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/xingyu-build.XXXXXX")"
cp -a "$SRC"/. "$WORK"/
if [ -d "$DEPS" ] && [ ! -e "$WORK/node_modules" ]; then
  ln -s "$DEPS" "$WORK/node_modules"
fi

cd "$WORK"
"$@"

if [ -d "$WORK/dist" ]; then
  mkdir -p "$OUT"
  cp -a "$WORK/dist"/. "$OUT"/
fi
