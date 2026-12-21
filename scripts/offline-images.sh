#!/usr/bin/env bash
# W1-17：模板镜像离线导出 / 导入（架构 §8.3）。
# 用法：scripts/offline-images.sh save [tar 路径]
#       scripts/offline-images.sh load <tar 路径>
# 环境：ORG（默认 RainManGO）、TEMPLATE_VERSION（默认由 scripts/template-version.mjs 计算）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ORG="${ORG:-RainManGO}"
IMAGES=(xingyu-app-builder xingyu-app-runtime xingyu-sandbox-test)
TV="${TEMPLATE_VERSION:-$(node "$ROOT/scripts/template-version.mjs" --root "$ROOT")}"

usage() {
  echo "用法: scripts/offline-images.sh save [tar] | load <tar>" >&2
  exit 2
}

cmd="${1:-}"
[ -n "$cmd" ] || usage

case "$cmd" in
  save)
    out="${2:-$ROOT/dist/offline/xingyu-template-images-$TV.tar}"
    mkdir -p "$(dirname "$out")"
    refs=()
    for name in "${IMAGES[@]}"; do
      tag="ghcr.io/$ORG/$name:$TV"
      docker image inspect "$tag" >/dev/null 2>&1 || {
        echo "缺少镜像 $tag；先运行 scripts/build-template-images.sh" >&2
        exit 1
      }
      refs+=("$tag")
    done
    docker save -o "$out" "${refs[@]}"
    echo "saved ${refs[*]} -> $out"
    ;;
  load)
    file="${2:-}"
    [ -n "$file" ] || usage
    [ -f "$file" ] || { echo "tar 文件不存在: $file" >&2; exit 1; }
    docker load -i "$file"
    echo "loaded; expected tags:"
    for name in "${IMAGES[@]}"; do
      echo "  ghcr.io/$ORG/$name:$TV"
    done
    ;;
  *)
    usage
    ;;
esac
