/**
 * W1-16 runner 入口（架构 §4.5 / §5.2：`node dist/runner.js`，RUNNER_ROLE=sandbox|deploy）。
 */
import { consoleLogger, startRunner, type RunnerLogger } from './runner/service';

export * from './runner/service';

export async function main(
  env: NodeJS.ProcessEnv = process.env,
  deps: { logger?: RunnerLogger; pingDocker?: boolean } = {},
): Promise<void> {
  const logger = deps.logger ?? consoleLogger;
  const runner = await startRunner({ env, logger, pingDocker: deps.pingDocker });

  let stopping = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    if (stopping) return;
    stopping = true;
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
    logger.info('[runner] signal received, shutting down gracefully', { role: runner.role, signal });
    void runner
      .stop()
      .then(() => {
        process.exitCode = 0;
      })
      .catch((err: unknown) => {
        logger.error('[runner] shutdown failed', {
          role: runner.role,
          error: err instanceof Error ? err.message : String(err),
        });
        process.exitCode = 1;
      });
  };
  const onSigint = (): void => onSignal('SIGINT');
  const onSigterm = (): void => onSignal('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
}

export function runCli(): void {
  void main().catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: '[runner] failed to start',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    process.exit(1);
  });
}

if (require.main === module) {
  runCli();
}
