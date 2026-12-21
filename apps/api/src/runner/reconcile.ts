/**
 * runner 对账桩（W1-16）：
 * 启动时与定时扫描超时 running 业务行 + 按 label 清理孤儿容器/网络。
 * W1 仅返回结构结果；W2 实装（见 TODO）。
 */
import type { Pool } from 'pg';
import type { DockerExec } from './docker';

export type ReconcileRole = 'sandbox' | 'deploy';

export interface ReconcileOptions {
  role: ReconcileRole;
  pool: Pool;
  dockerExec?: DockerExec;
  logger?: { info(message: string, context?: Record<string, unknown>): void; error(message: string, context?: Record<string, unknown>): void };
  /** running 超过该时长视为 runner_crash（默认 15min）。 */
  runningTimeoutMs?: number;
  /** 孤儿资源超过该时长才清理（默认 30min）。 */
  orphanMaxAgeMs?: number;
  now?: () => Date;
}

export interface ReconcileResult {
  staleTestRuns: number;
  staleDeployments: number;
  orphanContainers: number;
  orphanNetworks: number;
}

export async function reconcileRunnerResources(options: ReconcileOptions): Promise<ReconcileResult> {
  // TODO(W2 #142 后续):
  // 1) sandbox: 以系统上下文扫描 test_runs.status='running' AND started_at < now()-15min，
  //    条件更新为 failed / failure_reason='runner_crash' + finished_at，并写审计 dev.sandbox.failed；
  // 2) deploy: 扫描 app_deployments.status IN ('building','migrating','starting')
  //    AND started_at < now()-15min → failed / error_code='runner_crash'；
  // 3) 通过 dockerPsByLabel('xingyu.sandbox.run', ...) / ('xingyu.role', ...) 清理超过 30min 的孤儿容器与
  //    dockerNetworkCreateInternal 创建的临时网络（xingyu-test-<runId>）。
  // 注意：DB 变更与 docker 调用分开，不把外部调用包进 DB 事务。
  void options;
  return { staleTestRuns: 0, staleDeployments: 0, orphanContainers: 0, orphanNetworks: 0 };
}

export interface ReconcileLoopOptions extends ReconcileOptions {
  intervalMs: number;
  /** false 时启动对账与定时对账都不跑（RUNNER_RECONCILE_DISABLED=1）。 */
  enabled?: boolean;
}

/** 启动时立即对账一次 + 按 intervalMs 定时；intervalMs=0 仅跑启动那一次。 */
export function startReconcileLoop(options: ReconcileLoopOptions): { stop: () => void } {
  if (options.enabled === false) return { stop: () => undefined };
  let stopped = false;
  let running = false;
  let timer: NodeJS.Timeout | undefined;

  const tick = (trigger: 'startup' | 'periodic'): void => {
    if (stopped || running) return;
    running = true;
    void reconcileRunnerResources(options)
      .then((result) => {
        options.logger?.info('[runner] reconcile done', { role: options.role, trigger, ...result });
      })
      .catch((err: unknown) => {
        options.logger?.error('[runner] reconcile failed', {
          role: options.role,
          trigger,
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        running = false;
      });
  };

  tick('startup');
  if (options.intervalMs > 0) {
    timer = setInterval(() => tick('periodic'), options.intervalMs);
  }
  return {
    stop: () => {
      stopped = true;
      if (timer) clearInterval(timer);
    },
  };
}
