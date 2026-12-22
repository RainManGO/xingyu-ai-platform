#!/usr/bin/env bash
# 星宇 AI 开发平台 · e2e 一条命令运行器（e2e-critical-api.mjs：K01–K08 + G01–G03；e2e-w3.mjs：W3 门户五态/动作确认/管理只读；e2e-model-config-f17.mjs：模型配置管理 + F17 对话最小链路；不依赖 Docker）
#
# 做四件事：
#   1) 若需要，构建 @xingyu/api（dist）
#   2) 启动临时 PG15（本机 initdb/pg_ctl，端口默认 55433）→ init-db.sql → prisma migrate deploy
#   3) demo:reset 种子（xingyu_migrator）→ 以 xingyu_app 角色启动 API（默认端口 3100）并等 /readyz
#   4) 运行 scripts/qa/e2e-critical-api.mjs（platform 基线 P01–P05；trip-request 应用路由/护栏路由未实装时标 SKIP）
#      与 scripts/qa/e2e-w3.mjs（W3 门户五态 route / execute・cancel / 管理只读端点；注入 E2E_DB_URL 供夹具与 stub tool）
#      与 scripts/qa/e2e-model-config-f17.mjs（模型配置管理 + F17 对话；主 API 注入随机 MODEL_CONFIG_SECRET 与 env LLM_* 指向 3198 stub，
#      另起 4 个同库 API 实例覆盖无 LLM / 空 key / LLM_ENABLED=0 / 无 MODEL_CONFIG_SECRET 场景）
#
# 用法：bash scripts/qa/e2e.sh [--no-build]
# 环境变量：E2E_PG_PORT(55433) E2E_API_PORT(3100) E2E_STUB_ENV_PORT(3198) E2E_LLM_ENV_MODEL(e2e-env-model) E2E_KEEP_WORK=1 E2E_GATEWAY_BASE ...
# 退出码：0 = e2e 脚本无 FAIL；1 = FAIL 或环境失败；2 = 前置缺失（无 PG15 / 无 API dist）。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --no-build) SKIP_BUILD=1 ;;
    *) echo "unknown arg: $arg" >&2; exit 2 ;;
  esac
done

WORK="$(mktemp -d "${TMPDIR:-/tmp}/xingyu-e2e.XXXXXX")"
mkdir -p "$WORK/logs" "$WORK/files"
PGDATA="$WORK/pgdata"
PGPORT="${E2E_PG_PORT:-55433}"
APIPORT="${E2E_API_PORT:-3100}"
DB_PASS="xingyu_e2e_local_pw"
PG_STARTED=0
API_PID=""
API_PIDS=()

pnpm_run() { npm_config_manage_package_manager_versions=false pnpm "$@"; }

cleanup() {
  for pid in "${API_PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill "$pid" >/dev/null 2>&1 || true
    wait "$pid" 2>/dev/null || true
  done
  if [ -n "$API_PID" ]; then
    kill "$API_PID" >/dev/null 2>&1 || true
    wait "$API_PID" 2>/dev/null || true
  fi
  if [ "$PG_STARTED" = "1" ] && [ -n "${PG_BIN:-}" ]; then
    "$PG_BIN/pg_ctl" -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true
  fi
  if [ "${E2E_KEEP_WORK:-0}" = "1" ]; then
    echo "workdir kept: $WORK（API 日志: $WORK/logs/api.log）"
  else
    rm -rf "$WORK"
  fi
}
trap cleanup EXIT

PG_BIN=""
for d in "$(pg_config --bindir 2>/dev/null || true)" /usr/local/opt/postgresql@15/bin /opt/homebrew/opt/postgresql@15/bin /usr/lib/postgresql/15/bin; do
  if [ -n "$d" ] && [ -x "$d/initdb" ] && [ -x "$d/pg_ctl" ] && [ -x "$d/psql" ]; then PG_BIN="$d"; break; fi
done
[ -n "$PG_BIN" ] || { echo "未找到 PG15 二进制（initdb/pg_ctl/psql）→ 无法起 API（未执行）" >&2; exit 2; }

if [ "$SKIP_BUILD" = "0" ]; then
  echo "== 构建 @xingyu/api =="
  if ! pnpm_run --filter @xingyu/api build >"$WORK/logs/build.log" 2>&1; then
    echo "构建失败，见 $WORK/logs/build.log" >&2
    tail -20 "$WORK/logs/build.log" >&2
    exit 2
  fi
fi
[ -f apps/api/dist/src/main.js ] || { echo "缺少 apps/api/dist/src/main.js（先 build）" >&2; exit 2; }

echo "== 临时 PG15（port=$PGPORT）=="
export PATH="$PG_BIN:$PATH"
export LC_ALL=C LANG=C
if ! "$PG_BIN/initdb" -D "$PGDATA" -U postgres -A trust --encoding=UTF8 --no-locale >"$WORK/logs/initdb.log" 2>&1 \
   || ! "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$WORK/pg.log" -o "-p $PGPORT -k $WORK -c listen_addresses=127.0.0.1" start >"$WORK/logs/pg-start.log" 2>&1; then
  echo "PG15 启动失败，见 $WORK/logs/initdb.log、$WORK/logs/pg-start.log" >&2
  exit 2
fi
PG_STARTED=1
for _ in $(seq 1 30); do "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1 && break; sleep 0.5; done

ADMIN_URL="postgresql://postgres@127.0.0.1:${PGPORT}/xingyu_test"
MIGRATOR_URL="postgresql://xingyu_migrator:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_test"
APP_URL="postgresql://xingyu_app:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_test"

"$PG_BIN/psql" "postgresql://postgres@127.0.0.1:${PGPORT}/postgres" -v ON_ERROR_STOP=1 -c "CREATE DATABASE xingyu_test" >"$WORK/logs/createdb.log" 2>&1 || { cat "$WORK/logs/createdb.log" >&2; exit 2; }
if ! "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 -f docker/init-db.sql >"$WORK/logs/init-db.log" 2>&1 \
   || ! "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 \
        -c "ALTER ROLE xingyu_migrator PASSWORD '${DB_PASS}'" \
        -c "ALTER ROLE xingyu_app PASSWORD '${DB_PASS}'" >>"$WORK/logs/init-db.log" 2>&1; then
  echo "init-db.sql 失败，见 $WORK/logs/init-db.log" >&2; exit 2
fi
if ! DATABASE_URL="$MIGRATOR_URL" pnpm_run --filter @xingyu/api exec prisma migrate deploy --schema prisma/schema.prisma >"$WORK/logs/migrate.log" 2>&1; then
  echo "迁移失败，见 $WORK/logs/migrate.log" >&2; tail -20 "$WORK/logs/migrate.log" >&2; exit 2
fi
if ! DEMO_SEED=true DATABASE_URL="$MIGRATOR_URL" node apps/api/dist/scripts/demo-reset.js >"$WORK/logs/demo-reset.log" 2>&1; then
  echo "demo:reset 失败，见 $WORK/logs/demo-reset.log" >&2; tail -20 "$WORK/logs/demo-reset.log" >&2; exit 2
fi

STUB_ENV_PORT="${E2E_STUB_ENV_PORT:-3198}"
LLM_ENV_MODEL="${E2E_LLM_ENV_MODEL:-e2e-env-model}"
LLM_ENV_KEY="$(node -e "process.stdout.write(require('crypto').randomBytes(16).toString('hex'))")"
MODEL_CONFIG_SECRET="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"

echo "== 启动 API（port=$APIPORT）=="
# 限流默认 20/30（次/分/用户）由 API 集成测试覆盖 429；e2e-w3 同一审批人连续 execute 接近 30 次，这里调高避免误触发 429（可用 E2E_* 覆盖）。
env -u LLM_BASE_URL -u LLM_MODEL -u LLM_API_KEY -u LLM_ENABLED -u MODEL_CONFIG_SECRET \
  PORT="$APIPORT" DATABASE_URL="$APP_URL" SESSION_SECRET="e2e-local-session-secret-not-prod" GATEWAY_MASTER_SECRET="e2e-local-gateway-secret-not-prod" \
  PORTAL_RATE_LIMIT_PER_MIN="${E2E_PORTAL_RATE_LIMIT_PER_MIN:-120}" PORTAL_ACTION_RATE_LIMIT_PER_MIN="${E2E_PORTAL_ACTION_RATE_LIMIT_PER_MIN:-120}" \
  FILE_DATA_DIR="$WORK/files" FILE_STORAGE_DRIVER=local LOG_LEVEL=warn \
  MODEL_CONFIG_SECRET="$MODEL_CONFIG_SECRET" LLM_ENABLED=1 \
  LLM_BASE_URL="http://127.0.0.1:${STUB_ENV_PORT}/v1" LLM_MODEL="$LLM_ENV_MODEL" LLM_API_KEY="$LLM_ENV_KEY" \
  node apps/api/dist/src/main.js >"$WORK/logs/api.log" 2>&1 &
API_PID=$!
API_PIDS+=("$API_PID")
for _ in $(seq 1 40); do
  node -e "fetch('http://127.0.0.1:${APIPORT}/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && break
  sleep 0.5
done
if ! kill -0 "$API_PID" >/dev/null 2>&1; then
  echo "API 启动失败，见 $WORK/logs/api.log" >&2; tail -25 "$WORK/logs/api.log" >&2; exit 1
fi

start_extra_api() {
  local name="$1" port="$2"; shift 2
  env -u MODEL_CONFIG_SECRET -u LLM_BASE_URL -u LLM_MODEL -u LLM_API_KEY -u LLM_ENABLED \
    PORT="$port" DATABASE_URL="$APP_URL" SESSION_SECRET="e2e-local-session-secret-not-prod" GATEWAY_MASTER_SECRET="e2e-local-gateway-secret-not-prod" \
    FILE_DATA_DIR="$WORK/files" FILE_STORAGE_DRIVER=local LOG_LEVEL=warn "$@" \
    node apps/api/dist/src/main.js >"$WORK/logs/api-${name}.log" 2>&1 &
  local pid=$!
  API_PIDS+=("$pid")
  for _ in $(seq 1 40); do
    if ! kill -0 "$pid" >/dev/null 2>&1; then
      echo "API(${name}) 启动失败，见 $WORK/logs/api-${name}.log" >&2; tail -20 "$WORK/logs/api-${name}.log" >&2; return 1
    fi
    node -e "fetch('http://127.0.0.1:${port}/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && return 0
    sleep 0.5
  done
  echo "API(${name}) readyz 超时" >&2; return 1
}
NO_LLM_PORT=$((APIPORT + 1))
NO_KEY_PORT=$((APIPORT + 2))
DISABLED_PORT=$((APIPORT + 3))
NO_SECRET_PORT=$((APIPORT + 4))
start_extra_api no-llm "$NO_LLM_PORT" "MODEL_CONFIG_SECRET=$MODEL_CONFIG_SECRET" || exit 1
start_extra_api no-key "$NO_KEY_PORT" "MODEL_CONFIG_SECRET=$MODEL_CONFIG_SECRET" "LLM_ENABLED=1" "LLM_BASE_URL=http://127.0.0.1:${STUB_ENV_PORT}/v1" "LLM_MODEL=$LLM_ENV_MODEL" || exit 1
start_extra_api llm-disabled "$DISABLED_PORT" "MODEL_CONFIG_SECRET=$MODEL_CONFIG_SECRET" "LLM_ENABLED=0" "LLM_BASE_URL=http://127.0.0.1:${STUB_ENV_PORT}/v1" "LLM_MODEL=$LLM_ENV_MODEL" || exit 1
start_extra_api no-secret "$NO_SECRET_PORT" || exit 1

DEMO_PASSWORD="$(node -e "const m=require('./apps/api/dist/prisma/seed.js');process.stdout.write(String(m.DEFAULT_DEMO_PASSWORD||''))" 2>/dev/null || true)"
if [ -z "$DEMO_PASSWORD" ]; then
  echo "无法从 dist/prisma/seed.js 读取 DEFAULT_DEMO_PASSWORD" >&2; exit 2
fi

echo "== 运行 e2e-critical-api.mjs =="
E2E_API_BASE="http://127.0.0.1:${APIPORT}" E2E_DEMO_PASSWORD="$DEMO_PASSWORD" node scripts/qa/e2e-critical-api.mjs
EC1=$?
echo "== 运行 e2e-w3.mjs =="
E2E_API_BASE="http://127.0.0.1:${APIPORT}" E2E_DEMO_PASSWORD="$DEMO_PASSWORD" E2E_DB_URL="$MIGRATOR_URL" node scripts/qa/e2e-w3.mjs
EC2=$?
echo "== 运行 e2e-model-config-f17.mjs =="
E2E_API_BASE="http://127.0.0.1:${APIPORT}" E2E_DEMO_PASSWORD="$DEMO_PASSWORD" E2E_DB_URL="$MIGRATOR_URL" \
  E2E_LLM_ENV_KEY="$LLM_ENV_KEY" E2E_LLM_ENV_MODEL="$LLM_ENV_MODEL" E2E_STUB_ENV_PORT="$STUB_ENV_PORT" \
  E2E_NO_LLM_API_BASE="http://127.0.0.1:${NO_LLM_PORT}" \
  E2E_NO_KEY_API_BASE="http://127.0.0.1:${NO_KEY_PORT}" \
  E2E_LLM_DISABLED_API_BASE="http://127.0.0.1:${DISABLED_PORT}" \
  E2E_NO_SECRET_API_BASE="http://127.0.0.1:${NO_SECRET_PORT}" \
  E2E_API_LOG="$WORK/logs/api.log" \
  node scripts/qa/e2e-model-config-f17.mjs
EC3=$?
if [ "$EC1" != "0" ]; then exit $EC1; fi
if [ "$EC2" != "0" ]; then exit $EC2; fi
exit $EC3
