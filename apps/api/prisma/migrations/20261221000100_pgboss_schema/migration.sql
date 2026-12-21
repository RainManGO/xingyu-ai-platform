-- W2 澄清 §1.6：pg-boss 独立 schema 与运行期权限（xingyu_app 启动时按需建表/迁移）。
-- 单独迁移目录，保证已应用前两个迁移的库（含测试库 / 已部署库）也能补上 pgboss schema。
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION xingyu_migrator;
REVOKE ALL ON SCHEMA pgboss FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA pgboss TO xingyu_app;
