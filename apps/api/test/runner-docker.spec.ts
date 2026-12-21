import { describe, expect, it } from 'vitest';
import {
  DockerArgsError,
  assertDockerArgs,
  buildDockerRunArgs,
  dockerInspect,
  dockerNetworkCreateInternal,
  dockerNetworkRemove,
  dockerPsByLabel,
  dockerRmForce,
  dockerRun,
  dockerVersion,
  type DockerExec,
} from '../src/runner/docker';

const RUN_ID = '11111111-1111-4111-8111-111111111111';

describe('runner docker 参数白名单', () => {
  it('buildDockerRunArgs 生成带安全基线的合法 argv', () => {
    const args = buildDockerRunArgs({
      name: `xingyu-test-${RUN_ID}-app`,
      image: 'ghcr.io/RainManGO/xingyu-app-runtime:0.1.0+sha256.a4d54d27d0f1',
      network: `xingyu-test-${RUN_ID}`,
      labels: {
        'xingyu.sandbox.run': RUN_ID,
        'xingyu.role': 'app',
      },
      env: {
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://tmp:pw@postgres:5432/test',
        GATEWAY_HMAC_SECRET: 'test-hmac-secret',
        APP_BASE_PATH: '/app/trip-request',
      },
      volumes: [`/data/sandbox/${RUN_ID}/src:/src:ro`],
      tmpfs: ['/tmp:rw,noexec,nosuid,size=64m'],
      user: '1000:1000',
      cpus: 1,
      memory: '1g',
      pidsLimit: 256,
      detach: true,
      command: ['node', 'dist/main.js'],
    });
    expect(args[0]).toBe('run');
    expect(args).toContain('--detach');
    expect(args).toContain('--read-only');
    expect(args).toContain('--cap-drop');
    expect(args[args.indexOf('--cap-drop') + 1]).toBe('ALL');
    expect(args).toContain('--security-opt');
    expect(args[args.indexOf('--security-opt') + 1]).toBe('no-new-privileges:true');
    expect(args[args.indexOf('--pids-limit') + 1]).toBe('256');
    expect(args[args.indexOf('--network') + 1]).toBe(`xingyu-test-${RUN_ID}`);
    expect(args.slice(-3)).toEqual([
      'ghcr.io/RainManGO/xingyu-app-runtime:0.1.0+sha256.a4d54d27d0f1',
      'node',
      'dist/main.js',
    ]);
    expect(() => assertDockerArgs(args)).not.toThrow();
  });

  it('允许最小白名单内的子命令样例', () => {
    const allowed: string[][] = [
      ['version', '--format', '{{.Server.Version}}'],
      ['run', '--pull', 'never', '--name', `xingyu-test-${RUN_ID}-app`, '--network', 'none', '--user', '1001:1001', '--env', 'NODE_ENV=test', 'postgres:17'],
      ['run', '--name', `xingyu-test-${RUN_ID}-app`, '--network', `xingyu-test-${RUN_ID}`, '--user', '1000:1000', 'postgres:17'],
      ['run', '--name', `xingyu-test-${RUN_ID}-app`, '--network', 'none', '--user', '1000:1000', 'ghcr.io/RainManGO/xingyu-app-builder:0.1.0+sha256.a4d54d27d0f1'],
      ['run', '--name', `xingyu-test-${RUN_ID}-app`, '--network', 'none', '--user', '1000:1000', 'ghcr.io/RainManGO/xingyu-sandbox-test:0.1.0+sha256.a4d54d27d0f1'],
      ['rm', '--force', `xingyu-test-${RUN_ID}-app`],
      ['inspect', `xingyu-test-${RUN_ID}-app`],
      ['ps', '--all', '--quiet', '--filter', `label=xingyu.sandbox.run=${RUN_ID}`],
      ['network', 'create', '--internal', '--driver', 'bridge', '--label', `xingyu.sandbox.run=${RUN_ID}`, `xingyu-test-${RUN_ID}`],
      ['network', 'rm', `xingyu-test-${RUN_ID}`],
      ['network', 'inspect', 'xingyu-apps'],
    ];
    for (const args of allowed) {
      expect(() => assertDockerArgs(args), args.join(' ')).not.toThrow();
    }
  });

  it.each([
    ['空参数', []],
    ['禁止的子命令 exec', ['exec', 'xingyu-test-x', 'sh']],
    ['禁止的子命令 pull', ['pull', 'postgres:17']],
    ['禁止的 --privileged', ['run', '--privileged', 'postgres:17']],
    ['禁止的 --cap-add 分开写', ['run', '--cap-add', 'SYS_ADMIN', 'postgres:17']],
    ['禁止的 --cap-add= 写法', ['run', '--cap-add=SYS_ADMIN', 'postgres:17']],
    ['禁止的 --pid=host', ['run', '--pid=host', 'postgres:17']],
    ['禁止的 --net=host', ['run', '--net=host', 'postgres:17']],
    ['禁止的 --network=host', ['run', '--network=host', 'postgres:17']],
    ['禁止的 --network host 分开写', ['run', '--network', 'host', 'postgres:17']],
    ['禁止的 container 网络', ['run', '--network', 'container:xingyu-x', 'postgres:17']],
    ['禁止的 --device', ['run', '--device', '/dev/sda', 'postgres:17']],
    ['禁止的根目录挂载 -v /:/', ['run', '-v', '/:/host', 'postgres:17']],
    ['禁止的 docker.sock 挂载', ['run', '-v', '/var/run/docker.sock:/var/run/docker.sock', 'postgres:17']],
    ['禁止的 seccomp=unconfined', ['run', '--security-opt', 'seccomp=unconfined', 'postgres:17']],
    ['禁止的 --user=root', ['run', '--user=root', 'postgres:17']],
    ['禁止的 --user 0', ['run', '--user', '0', 'postgres:17']],
    ['禁止的 -u root', ['run', '-u', 'root', 'postgres:17']],
    ['禁止注入 LLM_API_KEY', ['run', '--env', 'LLM_API_KEY=secret', 'postgres:17']],
    ['禁止注入 GATEWAY_MASTER_SECRET', ['run', '--env=GATEWAY_MASTER_SECRET=secret', 'postgres:17']],
    ['禁止注入 SESSION_SECRET', ['run', '-e', 'SESSION_SECRET=secret', 'postgres:17']],
    ['禁止注入 MIGRATE_DATABASE_URL', ['run', '-e', 'MIGRATE_DATABASE_URL=postgresql://x', 'postgres:17']],
    ['禁止的镜像 alpine:3.20（不在白名单）', ['run', '--name', 'xingyu-x', 'postgres:18']],
    ['禁止的镜像 registry 前缀不符', ['run', '--name', 'xingyu-x', 'docker.io/library/postgres:17']],
    ['禁止的 --pull=always', ['run', '--pull', 'always', 'postgres:17']],
    ['禁止的 --pull=missing', ['run', '--pull=missing', 'postgres:17']],
    ['禁止的 --network 缺失不会由 assertDockerArgs 兜底但非法值拒绝', ['run', '--network', '', 'postgres:17']],
    ['禁止的 --user root', ['run', '--user', 'root', 'postgres:17']],
    ['禁止注入 ADMIN_DATABASE_URL', ['run', '--env', 'ADMIN_DATABASE_URL=x', 'postgres:17']],
    ['禁止注入 TEST_DATABASE_URL', ['run', '-e', 'TEST_DATABASE_URL=x', 'postgres:17']],
    ['禁止注入 SEED_TEST_DATABASE_URL', ['run', '-e', 'SEED_TEST_DATABASE_URL=x', 'postgres:17']],
    ['禁止注入 POSTGRES_PASSWORD', ['run', '-e', 'POSTGRES_PASSWORD=x', 'postgres:17']],
    ['禁止注入 COOKIE_SECRET', ['run', '-e', 'COOKIE_SECRET=x', 'postgres:17']],
    ['禁止注入任意 *_MASTER_SECRET', ['run', '-e', 'OTHER_MASTER_SECRET=x', 'postgres:17']],
    ['禁止注入任意 *_API_KEY', ['run', '-e', 'OTHER_API_KEY=x', 'postgres:17']],
    ['非法容器名元字符', ['run', '--name', 'bad;name', 'postgres:17']],
    ['容器名缺少 xingyu- 前缀', ['run', '--name', 'evil-name', 'postgres:17']],
    ['镜像 ref 含元字符', ['run', 'postgres:17;id']],
    ['参数含空白/元字符', ['run', '--name', 'xingyu-ok', 'postgres:17 --privileged']],
    ['非 xingyu label', ['run', '--label', 'other=value', 'postgres:17']],
    ['network create 缺少 --internal', ['network', 'create', 'xingyu-test-x']],
    ['network create 非 xingyu 名称', ['network', 'create', '--internal', 'external-net']],
    ['ps 非 label 过滤', ['ps', '--filter', 'name=foo']],
    ['rm 目标路径遍历', ['rm', '--force', '/']],
    ['version format 注入', ['version', '--format', '{{.Server.Version}} x']],
  ])('拒绝：%s', (_label, args) => {
    expect(() => assertDockerArgs(args)).toThrow(DockerArgsError);
  });

  it('buildDockerRunArgs 拒绝不安全 spec', () => {
    const base = { name: `xingyu-test-${RUN_ID}-app`, image: 'postgres:17', network: 'none' };
    const badSpecs = [
      { ...base, network: undefined },
      { ...base, network: 'host' },
      { ...base, user: '1001:1001', image: 'alpine:3.20' },
      { ...base, user: 'root' },
      { ...base, user: '0:0' },
      { ...base, volumes: ['/:/host'] },
      { ...base, env: { LLM_API_KEY: 'x' } },
      { ...base, name: 'evil' },
      { ...base, image: 'alpine;rm' },
      { ...base, network: 'host' },
      { ...base, labels: { other: 'value' } },
    ];
    for (const spec of badSpecs) {
      expect(() => buildDockerRunArgs(spec as never)).toThrow(DockerArgsError);
    }
  });
});

describe('runner docker 包装函数（注入 exec，不实际调用 docker）', () => {
  function recordingExec(): { calls: string[][]; exec: DockerExec } {
    const calls: string[][] = [];
    const exec: DockerExec = async (args) => {
      calls.push([...args]);
      if (args[0] === 'inspect') {
        return { stdout: JSON.stringify([{ Config: { Env: ['NODE_ENV=test'] } }]), stderr: '' };
      }
      if (args[0] === 'ps') return { stdout: 'abc123\n def456 \n', stderr: '' };
      if (args[0] === 'version') return { stdout: '27.1.0\n', stderr: '' };
      if (args[0] === 'network') return { stdout: 'net123\n', stderr: '' };
      return { stdout: '', stderr: '' };
    };
    return { calls, exec };
  }

  it('dockerRun / rm / network / inspect / ps / version 走注入 exec', async () => {
    const { calls, exec } = recordingExec();
    const run = await dockerRun({ name: `xingyu-test-${RUN_ID}-app`, image: 'postgres:17', network: 'none' }, exec);
    expect(run.args[0]).toBe('run');
    expect(calls[0]).toEqual(run.args);

    await dockerRmForce([`xingyu-test-${RUN_ID}-app`], exec);
    expect(calls[1]).toEqual(['rm', '--force', `xingyu-test-${RUN_ID}-app`]);

    const net = await dockerNetworkCreateInternal(
      `xingyu-test-${RUN_ID}`,
      { labels: { 'xingyu.sandbox.run': RUN_ID } },
      exec,
    );
    expect(net.network).toBe(`xingyu-test-${RUN_ID}`);
    expect(calls[2]).toContain('--internal');
    expect(calls[2]).toContain(`xingyu-test-${RUN_ID}`);

    await dockerNetworkRemove(`xingyu-test-${RUN_ID}`, exec);
    expect(calls[3]).toEqual(['network', 'rm', `xingyu-test-${RUN_ID}`]);

    const inspected = await dockerInspect<Array<{ Config: { Env: string[] } }>>(
      `xingyu-test-${RUN_ID}-app`,
      exec,
    );
    expect(inspected[0]?.Config.Env).toEqual(['NODE_ENV=test']);

    const ids = await dockerPsByLabel('xingyu.sandbox.run', RUN_ID, exec);
    expect(ids).toEqual(['abc123', 'def456']);
    expect(calls[5]).toEqual(['ps', '--all', '--quiet', '--filter', `label=xingyu.sandbox.run=${RUN_ID}`]);

    await expect(dockerVersion(exec)).resolves.toBe('27.1.0');
    expect(calls[6]).toEqual(['version', '--format', '{{.Server.Version}}']);
  });

  it('非法参数在调用 exec 前被拒绝', async () => {
    const { calls, exec } = recordingExec();
    await expect(dockerRmForce('evil-name', exec)).rejects.toThrow(DockerArgsError);
    await expect(
      dockerNetworkCreateInternal('external-net', {}, exec),
    ).rejects.toThrow(DockerArgsError);
    await expect(dockerInspect('/etc/passwd', exec)).rejects.toThrow(DockerArgsError);
    await expect(dockerPsByLabel('other.label', 'x', exec)).rejects.toThrow(DockerArgsError);
    expect(calls).toHaveLength(0);
  });
});
