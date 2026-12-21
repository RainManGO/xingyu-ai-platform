#!/usr/bin/env bash
# W1-17：本地构建三模板镜像（app-builder / app-runtime / sandbox-test），tag = ghcr.io/<ORG>/<name>:<templateVersion>。
# 用法：scripts/build-template-images.sh [额外 docker build 参数...]
# 环境：ORG（默认 RainManGO，W2 澄清 L1）、TEMPLATE_VERSION（默认由 scripts/template-version.mjs 计算）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ORG="${ORG:-RainManGO}"
IMAGES=(xingyu-app-builder xingyu-app-runtime xingyu-sandbox-test)
TV="${TEMPLATE_VERSION:-$(node "$ROOT/scripts/template-version.mjs" --root "$ROOT")}"

command -v docker >/dev/null 2>&1 || { echo "docker CLI not found" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "docker daemon not running; start Docker first" >&2; exit 2; }

for name in "${IMAGES[@]}"; do
  dockerfile="docker/Dockerfile.${name#xingyu-}"
  tag="ghcr.io/$ORG/$name:$TV"
  echo "==> build $tag ($dockerfile)"
  docker build \
    --build-arg "ORG=$ORG" \
    --build-arg "TEMPLATE_VERSION=$TV" \
    -f "$ROOT/$dockerfile" \
    -t "$tag" \
    "$@" \
    "$ROOT"
done

echo "built template images (templateVersion=$TV):"
for name in "${IMAGES[@]}"; do
  echo "  ghcr.io/$ORG/$name:$TV"
done
