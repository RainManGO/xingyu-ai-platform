#!/usr/bin/env bash
# W1-17 离线验证：
#   1) templateVersion 与 C3 §4.2 / C5 固定 fixture 一致
#   2) 三镜像存在且 templateVersion label 与计算结果一致
#   3) --network none 下构建 hello app 成功（只读根、非 root、限额）
#   4) sandbox-test 镜像含 vitest + Playwright + Chromium；app-runtime 含 @xingyu/app-sdk
# 用法：scripts/build-template-images.sh && scripts/verify-offline-build.sh
# 环境：ORG（默认 RainManGO）、TEMPLATE_VERSION（默认自动计算）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ORG="${ORG:-RainManGO}"
IMAGES=(xingyu-app-builder xingyu-app-runtime xingyu-sandbox-test)
TV="${TEMPLATE_VERSION:-$(node "$ROOT/scripts/template-version.mjs" --root "$ROOT")}"

command -v docker >/dev/null 2>&1 || { echo "docker CLI not found" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "docker daemon not running; start Docker first" >&2; exit 2; }

echo "==> 1/4 templateVersion fixture (C3 §4.2 / C5)"
node --test "$ROOT/scripts/template-version.test.mjs"

echo "==> 2/4 image presence + templateVersion labels ($TV)"
for name in "${IMAGES[@]}"; do
  tag="ghcr.io/$ORG/$name:$TV"
  docker image inspect "$tag" >/dev/null 2>&1 || {
    echo "缺少镜像 $tag；先运行 scripts/build-template-images.sh" >&2
    exit 1
  }
  label="$(docker image inspect --format '{{index .Config.Labels "xingyu.template.version"}}' "$tag")"
  if [ "$label" != "$TV" ]; then
    echo "镜像 $tag 的 templateVersion label 不一致: label=$label computed=$TV" >&2
    exit 1
  fi
done

echo "==> 3/4 offline hello app build (--network none)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
docker run --rm \
  --network none \
  --read-only \
  --tmpfs /tmp:rw,size=128m \
  --cap-drop=ALL \
  --security-opt no-new-privileges \
  --user 1000:1000 \
  --cpus 2 \
  --memory 2g \
  --pids-limit 256 \
  -v "$ROOT/scripts/fixtures/hello-app:/workspace/src:ro" \
  -v "$OUT:/workspace/out/dist:rw" \
  "ghcr.io/$ORG/xingyu-app-builder:$TV"
[ -s "$OUT/server.js" ] || { echo "hello app 构建产物缺失: $OUT/server.js" >&2; exit 1; }
node "$OUT/server.js"

echo "==> 4/4 sandbox-test Playwright/Chromium/vitest + app-runtime app-sdk"
docker run --rm \
  --network none \
  --read-only \
  --tmpfs /tmp:rw,size=128m \
  --cap-drop=ALL \
  --security-opt no-new-privileges \
  --user 1000:1000 \
  --entrypoint node \
  "ghcr.io/$ORG/xingyu-sandbox-test:$TV" \
  -e "const fs=require('node:fs');const {chromium}=require('playwright');const exe=chromium.executablePath();if(!fs.existsSync(exe))throw new Error('chromium missing: '+exe);const v=require('vitest/package.json').version;console.log('ok playwright chromium='+exe+' vitest='+v)"
docker run --rm --network none --read-only \
  --entrypoint node "ghcr.io/$ORG/xingyu-app-runtime:$TV" \
  -e "require('node:fs').accessSync('/opt/xingyu/sdk/app-sdk/package.json');console.log('ok app-sdk mounted')"

echo "verify-offline-build OK (templateVersion=$TV)"
