#!/usr/bin/env bash
# 星宇 AI 开发平台 · 验收演练脚本（W1-26 #152 / W2 测试计划 docs/qa/w2-test-plan.md §4–§7）
#
# 一条命令完成可自动化的验收段：
#   1) lint / typecheck（pnpm -r）
#   2) 临时 PG15（本机 initdb/pg_ctl，不依赖 Docker）：init-db.sql → prisma migrate deploy ×2（幂等）
#      → Q14 应用 schema/角色夹具 → 独立 xingyu_seed_test 库迁移
#   3) pnpm -r --workspace-concurrency=1 test：全量单测 + 集成，REQUIRE_*=1（skip 即失败）
#   4) pnpm -r build
#   5) 模板渲染（generator-core CLI → 临时目录）+ 模板 critical/business 用例实跑
#   6) demo:reset（独立种子库）实跑
#   7) 静态核对：Caddyfile 路由/CSP、CI 门禁 job、desktop 图标
#   8) Docker 段（Docker 可用才跑，否则 SKIP 并注明原因）：compose config、模板镜像离线构建；
#      若 docker/Dockerfile.api 仍为 W1 占位则运行期平台启动标 SKIP
#   9) 桌面打包（ADR-12 D-9，W3 范围）→ SKIP 并注明
#
# 用法：bash scripts/qa/acceptance.sh [--no-build] [--no-docker]
# 退出码：0 = 无 FAIL（SKIP 项在汇总表列出）；1 = 至少一项 FAIL。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

SKIP_BUILD=0
SKIP_DOCKER=0
for arg in "$@"; do
  case "$arg" in
    --no-build) SKIP_BUILD=1 ;;
    --no-docker) SKIP_DOCKER=1 ;;
    *) echo "unknown arg: $arg" >&2; exit 2 ;;
  esac
done

WORK="$(mktemp -d "${TMPDIR:-/tmp}/xingyu-acceptance.XXXXXX")"
mkdir -p "$WORK/logs"
PGDATA="$WORK/pgdata"
PGPORT="${ACCEPTANCE_PG_PORT:-55432}"
DB_PASS="xingyu_acc_local_pw"
PG_STARTED=0

RESULTS=""

record() { # record <STATUS> <name> <detail>
  RESULTS="${RESULTS}${1}|${2}|${3}
"
  printf '[%s] %s — %s\n' "$1" "$2" "$3"
}
pass() { record PASS "$1" "$2"; }
fail() { record FAIL "$1" "$2"; }
skip() { record SKIP "$1" "$2"; }

# pnpm 10 默认会联网下载 packageManager 指定的 pnpm 9；关掉以实现离线可用。
pnpm_run() { npm_config_manage_package_manager_versions=false pnpm "$@"; }

cleanup() {
  if [ "$PG_STARTED" = "1" ] && [ -n "${PG_BIN:-}" ]; then
    "$PG_BIN/pg_ctl" -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true
  fi
  if [ "${ACCEPTANCE_KEEP_WORK:-0}" = "1" ]; then
    echo "workdir kept: $WORK"
  else
    rm -rf "$WORK"
  fi
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
# 0. 工具检查
# ---------------------------------------------------------------------------
echo "== 验收环境 =="
echo "root=$ROOT commit=$(git rev-parse --short HEAD 2>/dev/null || echo unknown) work=$WORK"
command -v node >/dev/null 2>&1 && pass "环境/node" "$(node -v)" || { fail "环境/node" "未找到 node"; exit 1; }
command -v pnpm >/dev/null 2>&1 && pass "环境/pnpm" "$(pnpm_run -v 2>/dev/null || echo unknown)" || { fail "环境/pnpm" "未找到 pnpm"; exit 1; }

PG_BIN=""
for d in "$(pg_config --bindir 2>/dev/null || true)" /usr/local/opt/postgresql@15/bin /opt/homebrew/opt/postgresql@15/bin /usr/lib/postgresql/15/bin; do
  if [ -n "$d" ] && [ -x "$d/initdb" ] && [ -x "$d/pg_ctl" ] && [ -x "$d/psql" ]; then PG_BIN="$d"; break; fi
done
if [ -n "$PG_BIN" ]; then pass "环境/postgres15" "$PG_BIN ($("$PG_BIN/postgres" --version 2>/dev/null))"; else skip "环境/postgres15" "未找到 PG15 二进制（initdb/pg_ctl/psql）→ 迁移与集成测试无法实跑"; fi

DOCKER_OK=0
if [ "$SKIP_DOCKER" = "1" ]; then
  skip "环境/docker" "--no-docker 跳过"
elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  DOCKER_OK=1; pass "环境/docker" "$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo available)"
else
  skip "环境/docker" "Docker daemon 不可用（未启动或无权限）→ Compose/镜像离线构建/运行期路由检查未跑"
fi

# ---------------------------------------------------------------------------
# 1. lint / typecheck
# ---------------------------------------------------------------------------
run_logged() { # run_logged <name> <logfile> <cmd...>
  local name="$1" log="$2"; shift 2
  if "$@" >"$log" 2>&1; then
    pass "$name" "log: $log"
    return 0
  fi
  fail "$name" "见日志末尾：$log"
  tail -25 "$log"
  return 1
}

echo "== lint / typecheck =="
run_logged "lint(pnpm -r lint)" "$WORK/logs/lint.log" pnpm_run -r lint || true
run_logged "typecheck(pnpm -r typecheck)" "$WORK/logs/typecheck.log" pnpm_run -r typecheck || true

# ---------------------------------------------------------------------------
# 2. 静态核对（不依赖 PG/Docker）
# ---------------------------------------------------------------------------
echo "== 静态核对 =="
check_file_tokens() { # check_file_tokens <name> <file> <token...>
  local name="$1" file="$2"; shift 2
  local missing=""
  for tok in "$@"; do
    grep -qF -- "$tok" "$file" || missing="$missing [$tok]"
  done
  if [ -z "$missing" ]; then pass "$name" "$file 含全部必需项"; else fail "$name" "$file 缺少:$missing"; fi
}
check_file_tokens "Caddyfile 路由/CSP" docker/Caddyfile \
  "handle /api/*" "reverse_proxy api:3000" "handle /app/*" "handle /healthz" "handle /readyz" \
  "handle /dev/*" "handle /portal/*" "redir /login 302" "handle /login*" "Content-Security-Policy" "frame-ancestors 'none'"
check_file_tokens "CI 门禁 job" .github/workflows/ci.yml \
  "gitleaks" "License allowlist" "DCO sign-off" "lint / typecheck / test / build" "REQUIRE_RLS_TESTS: '1'" \
  "REQUIRE_QUEUE_TESTS: '1'" "REQUIRE_APP_SDK_TESTS: '1'" "REQUIRE_SEED_TESTS: '1'" "REQUIRE_API_TESTS: '1'" \
  "prisma migrate deploy" "xingyu_seed_test"
if [ -s apps/desktop/build/icon.icns ] && [ -s assets/brand/desktop.ico ]; then
  pass "desktop 图标" "icon.icns + desktop.ico 存在"
else
  fail "desktop 图标" "缺少 apps/desktop/build/icon.icns 或 assets/brand/desktop.ico"
fi
if grep -qE "placeholder|W1 占位" docker/Dockerfile.api; then
  skip "compose 运行期启动" "docker/Dockerfile.api 仍为 W1 占位（CMD echo）；migrate 服务为 echo 占位 → 平台无法真实起服务，记 W2/W3 缺口"
else
  [ "$DOCKER_OK" = "1" ] || skip "compose 运行期启动" "Docker daemon 不可用"
fi

# ---------------------------------------------------------------------------
# 3. 临时 PG15 + 迁移 + 夹具
# ---------------------------------------------------------------------------
PG_READY=0
if [ -n "$PG_BIN" ]; then
  echo "== 临时 PG15（port=$PGPORT）=="
  export PATH="$PG_BIN:$PATH"
  # macOS 上 Homebrew PG 会因 zh_CN 等 locale 报 "postmaster became multithreaded during startup"；统一 C locale。
  export LC_ALL=C LANG=C
  if "$PG_BIN/initdb" -D "$PGDATA" -U postgres -A trust --encoding=UTF8 --no-locale >"$WORK/logs/initdb.log" 2>&1 \
     && "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$WORK/pg.log" -o "-p $PGPORT -k $WORK -c listen_addresses=127.0.0.1" start >"$WORK/logs/pg-start.log" 2>&1; then
    PG_STARTED=1
    for _ in $(seq 1 30); do "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1 && break; sleep 0.5; done
    ADMIN_URL="postgresql://postgres@127.0.0.1:${PGPORT}"
    if "$PG_BIN/psql" "$ADMIN_URL/postgres" -v ON_ERROR_STOP=1 -c "CREATE DATABASE xingyu_test" >"$WORK/logs/createdb.log" 2>&1; then
      PG_READY=1
      pass "PG15 临时实例" "已启动 port=$PGPORT db=xingyu_test"
    else
      fail "PG15 临时实例" "CREATE DATABASE 失败（见 $WORK/logs/createdb.log）"
    fi
  else
    fail "PG15 临时实例" "initdb/pg_ctl 失败（见 $WORK/logs/initdb.log、$WORK/logs/pg-start.log）"
  fi

  if [ "$PG_READY" = "1" ]; then
    ADMIN_URL="postgresql://postgres@127.0.0.1:${PGPORT}/xingyu_test"
    DATABASE_URL="postgresql://xingyu_migrator:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_test"
    TEST_DATABASE_URL="postgresql://xingyu_app:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_test"
    TEST_APP_DATABASE_URL="postgresql://xingyu_app_trip_request:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_test"
    SEED_TEST_DATABASE_URL="postgresql://xingyu_migrator:${DB_PASS}@127.0.0.1:${PGPORT}/xingyu_seed_test"

    if "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 -f docker/init-db.sql >"$WORK/logs/init-db.log" 2>&1 \
       && "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 \
            -c "ALTER ROLE xingyu_migrator PASSWORD '${DB_PASS}'" \
            -c "ALTER ROLE xingyu_app PASSWORD '${DB_PASS}'" \
            -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'xingyu_app_sdk_test') THEN CREATE ROLE xingyu_app_sdk_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; END \$\$;" \
            -c "GRANT xingyu_app_sdk_test TO xingyu_migrator" >>"$WORK/logs/init-db.log" 2>&1; then
      pass "init-db.sql（角色/扩展/public owner）" "log: $WORK/logs/init-db.log"
    else
      fail "init-db.sql（角色/扩展/public owner）" "见 $WORK/logs/init-db.log"
      PG_READY=0
    fi
  fi

  if [ "$PG_READY" = "1" ]; then
    export DATABASE_URL TEST_DATABASE_URL TEST_APP_DATABASE_URL SEED_TEST_DATABASE_URL
    export MIGRATE_DATABASE_URL="$DATABASE_URL"
    export ADMIN_DATABASE_URL="$ADMIN_URL"
    export TEST_APP_KEY="trip-request"
    export REQUIRE_RLS_TESTS=1 REQUIRE_QUEUE_TESTS=1 REQUIRE_APP_SDK_TESTS=1 REQUIRE_SEED_TESTS=1 REQUIRE_API_TESTS=1
    export SESSION_SECRET="xingyu-acceptance-session-secret-local-32bytes"
    export GATEWAY_MASTER_SECRET="xingyu-acceptance-master-secret-local-32bytes"

    if DATABASE_URL="$MIGRATE_DATABASE_URL" pnpm_run --filter @xingyu/api exec prisma migrate deploy --schema prisma/schema.prisma >"$WORK/logs/migrate1.log" 2>&1 \
       && DATABASE_URL="$MIGRATE_DATABASE_URL" pnpm_run --filter @xingyu/api exec prisma migrate deploy --schema prisma/schema.prisma >"$WORK/logs/migrate2.log" 2>&1; then
      pass "prisma migrate deploy ×2（幂等）" "$(grep -c 'Applying migration' "$WORK/logs/migrate1.log" || true) applied; 2nd run 0 new"
    else
      fail "prisma migrate deploy ×2（幂等）" "见 $WORK/logs/migrate1.log / migrate2.log"
      PG_READY=0
    fi
  fi

  if [ "$PG_READY" = "1" ]; then
    if "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 -f apps/api/test/fixtures/q14-app-fixture.sql >"$WORK/logs/q14.log" 2>&1 \
       && "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "ALTER ROLE xingyu_app_trip_request PASSWORD '${DB_PASS}'" >>"$WORK/logs/q14.log" 2>&1; then
      pass "Q14 应用 schema/角色夹具" "app_trip_request + xingyu_app_trip_request + app_other"
    else
      fail "Q14 应用 schema/角色夹具" "见 $WORK/logs/q14.log"
      PG_READY=0
    fi
  fi

  if [ "$PG_READY" = "1" ]; then
    SEED_ADMIN="postgresql://postgres@127.0.0.1:${PGPORT}/xingyu_seed_test"
    if "$PG_BIN/psql" "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE xingyu_seed_test OWNER xingyu_migrator" >"$WORK/logs/seeddb.log" 2>&1 \
       && "$PG_BIN/psql" "$SEED_ADMIN" -v ON_ERROR_STOP=1 -c "ALTER SCHEMA public OWNER TO xingyu_migrator" >>"$WORK/logs/seeddb.log" 2>&1 \
       && DATABASE_URL="$SEED_TEST_DATABASE_URL" pnpm_run --filter @xingyu/api exec prisma migrate deploy --schema prisma/schema.prisma >>"$WORK/logs/seeddb.log" 2>&1; then
      pass "独立种子库 xingyu_seed_test（建库+迁移）" "log: $WORK/logs/seeddb.log"
    else
      fail "独立种子库 xingyu_seed_test（建库+迁移）" "见 $WORK/logs/seeddb.log"
      PG_READY=0
    fi
  fi
fi

# ---------------------------------------------------------------------------
# 4. 测试（有 PG：全量 + REQUIRE=1，skip 即失败；无 PG：仅非集成单测，集成标 SKIP）
# ---------------------------------------------------------------------------
echo "== 测试 =="
TEST_LOG="$WORK/logs/test.log"
if [ "$PG_READY" = "1" ]; then
  if pnpm_run -r --workspace-concurrency=1 test >"$TEST_LOG" 2>&1; then
    if grep -Eq "Tests +[0-9]+ passed \| [0-9]+ skipped|it\.todo|# skipped [1-9]|[1-9][0-9]* skipped" "$TEST_LOG"; then
      fail "pnpm -r test（REQUIRE_*=1）" "检测到 skipped/todo，按 skip 即失败处理；见 $TEST_LOG"
      grep -nE "skipped|todo" "$TEST_LOG" | head -20
    else
      pass "pnpm -r test（REQUIRE_*=1，无 skip）" "见下方汇总；log: $TEST_LOG"
    fi
    echo "--- 测试汇总 ---"
    grep -E "Test Files|Tests  |# tests |# pass |# fail |# skipped " "$TEST_LOG" | sed 's/^/  /'
  else
    fail "pnpm -r test（REQUIRE_*=1）" "测试失败；见日志末尾：$TEST_LOG"
    tail -40 "$TEST_LOG"
  fi
else
  skip "pnpm -r test 集成段" "无可用 PG15 → 集成测试（rls/api/queue/seed/app-sdk context）未跑"
  if pnpm_run -r --workspace-concurrency=1 test >"$TEST_LOG" 2>&1; then
    pass "pnpm -r test（无 PG：仅非集成单测）" "log: $TEST_LOG"
  else
    fail "pnpm -r test（无 PG：仅非集成单测）" "见 $TEST_LOG"
  fi
fi

# ---------------------------------------------------------------------------
# 5. build
# ---------------------------------------------------------------------------
echo "== build =="
if [ "$SKIP_BUILD" = "1" ]; then
  skip "pnpm -r build" "--no-build 跳过"
else
  run_logged "pnpm -r build" "$WORK/logs/build.log" pnpm_run -r build || true
fi

# ---------------------------------------------------------------------------
# 6. 模板渲染 + critical/business 用例实跑
# ---------------------------------------------------------------------------
echo "== 模板 critical/business =="
if [ -f packages/generator-core/dist/cli.js ] && [ -x packages/generator-core/node_modules/.bin/vitest ]; then
  HELLO="$WORK/hello-app"
  TV="$(node scripts/template-version.mjs --root "$ROOT" 2>/dev/null || true)"
  if node packages/generator-core/dist/cli.js \
       --spec docs/architecture/contracts/examples/module-spec-trip.json \
       --out "$HELLO" --template templates/app-base --template-version "$TV" >"$WORK/logs/render.log" 2>&1 \
     && mkdir -p "$HELLO/node_modules/@xingyu" \
     && ln -sfn "$ROOT/packages/app-sdk" "$HELLO/node_modules/@xingyu/app-sdk" \
     && printf 'export default { test: { api: { host: "127.0.0.1" } } };\n' > "$HELLO/vitest.acc.config.mjs" \
     && packages/generator-core/node_modules/.bin/vitest run --root "$HELLO" --config "$HELLO/vitest.acc.config.mjs" tests/critical tests/business >"$WORK/logs/template-tests.log" 2>&1; then
    pass "模板 critical/business 用例" "$(grep -E 'Tests  ' "$WORK/logs/template-tests.log" | head -1 | sed 's/^ *//')"
  else
    fail "模板 critical/business 用例" "见 $WORK/logs/render.log、$WORK/logs/template-tests.log"
    tail -20 "$WORK/logs/template-tests.log" 2>/dev/null || true
  fi
else
  skip "模板 critical/business 用例" "未构建 generator-core dist 或无 vitest（先 build）"
fi

# ---------------------------------------------------------------------------
# 7. demo:reset（独立种子库）
# ---------------------------------------------------------------------------
echo "== demo:reset =="
if [ "$PG_READY" = "1" ] && [ -f apps/api/dist/scripts/demo-reset.js ]; then
  if DEMO_SEED=true DATABASE_URL="$SEED_TEST_DATABASE_URL" node apps/api/dist/scripts/demo-reset.js >"$WORK/logs/demo-reset.log" 2>&1; then
    pass "demo:reset（独立种子库）" "$(head -c 120 "$WORK/logs/demo-reset.log")..."
    if DEMO_SEED=false DATABASE_URL="$SEED_TEST_DATABASE_URL" node apps/api/dist/scripts/demo-reset.js >>"$WORK/logs/demo-reset.log" 2>&1; then
      fail "demo:reset 防误删（DEMO_SEED=false 应拒绝）" "竟然成功执行"
    else
      pass "demo:reset 防误删（DEMO_SEED=false 拒绝）" "exit non-zero"
    fi
  else
    fail "demo:reset（独立种子库）" "见 $WORK/logs/demo-reset.log"
  fi
else
  skip "demo:reset（独立种子库）" "需 PG15 与已 build 的 apps/api dist"
fi

# ---------------------------------------------------------------------------
# 8. Docker 段
# ---------------------------------------------------------------------------
echo "== Docker 段 =="
if [ "$DOCKER_OK" = "1" ]; then
  if docker compose -f docker/compose.yml config -q >"$WORK/logs/compose-config.log" 2>&1; then
    pass "docker compose config" "语法有效"
  else
    fail "docker compose config" "见 $WORK/logs/compose-config.log"
  fi
  if [ -x scripts/verify-offline-build.sh ]; then
    if bash scripts/verify-offline-build.sh >"$WORK/logs/offline-build.log" 2>&1; then
      pass "模板镜像离线构建（verify-offline-build.sh）" "见 $WORK/logs/offline-build.log"
    else
      fail "模板镜像离线构建（verify-offline-build.sh）" "见 $WORK/logs/offline-build.log"
      tail -15 "$WORK/logs/offline-build.log"
    fi
  else
    skip "模板镜像离线构建" "scripts/verify-offline-build.sh 不存在"
  fi
else
  skip "docker compose config" "Docker daemon 不可用"
  skip "模板镜像离线构建（--network none）" "Docker daemon 不可用（需先 build-template-images.sh）"
fi

# ---------------------------------------------------------------------------
# 9. 桌面打包（W3）
# ---------------------------------------------------------------------------
skip "桌面双平台打包（dmg/zip/nsis）" "ADR-12 D-9 / W3 范围；W2 仅 typecheck+build+图标（见 CI desktop build check）"

# ---------------------------------------------------------------------------
# 汇总
# ---------------------------------------------------------------------------
echo
echo "================ 验收汇总 ================"
printf '%s' "$RESULTS" | while IFS='|' read -r status name detail; do
  [ -n "$status" ] && printf '%-4s | %-34s | %s\n' "$status" "$name" "$detail"
done
if printf '%s' "$RESULTS" | grep -q '^FAIL|'; then
  echo "结论：存在 FAIL"
  exit 1
fi
echo "结论：无 FAIL（SKIP 项见上表）"
