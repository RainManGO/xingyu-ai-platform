/**
 * Docker 调用封装（W1-16 runner 骨架）：
 * - 一律 node:child_process.execFile，不经过 shell；
 * - 执行前对整个 argv 做白名单纯函数校验（子命令、flag、资源名、镜像 ref、label/env/volume）；
 * - 外部调用（docker）不放在 DB 事务内（由 runner handler 负责）。
 */
import { execFile } from 'node:child_process';

export class DockerArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DockerArgsError';
  }
}

export const RUNNER_RESOURCE_NAME_RE = /^xingyu-[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
export const DOCKER_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const CONTAINER_ID_RE = /^[0-9a-f]{12,64}$/;
const IMAGE_REF_RE =
  /^[A-Za-z0-9][A-Za-z0-9_.-]*(?::[0-9]+)?(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)*(?::[A-Za-z0-9_][A-Za-z0-9_.+-]{0,127})?(?:@sha256:[0-9a-f]{64})?$/;
const ALLOWED_RUN_IMAGE_ORG_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const ALLOWED_RUN_IMAGE_TAG_RE = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,127}$/;
const LABEL_KEY_RE = /^xingyu\.[a-z0-9][a-z0-9_.-]*$/;
const LABEL_VALUE_RE = /^[A-Za-z0-9_.:+-]+$/;
const ENV_KEY_RE = /^[A-Z_][A-Z0-9_]*$/;
const ENV_VALUE_RE = /^[A-Za-z0-9_./:@+=,?%+-]*$/;
const TMPFS_RE = /^\/[A-Za-z0-9_./-]*(?::[A-Za-z0-9_.,=-]*)?$/;
// 任何参数 token 都不允许 shell 元字符或空白（execFile 无 shell；这里再 fail closed 一层）。
const SHELL_META_RE = /[;&|`$<>\\'"()\s]/;

const FORBIDDEN_ENV_KEYS = new Set([
  'LLM_API_KEY',
  'GATEWAY_MASTER_SECRET',
  'SESSION_SECRET',
  'MIGRATE_DATABASE_URL',
  'ADMIN_DATABASE_URL',
  'TEST_DATABASE_URL',
  'SEED_TEST_DATABASE_URL',
  'POSTGRES_PASSWORD',
  'COOKIE_SECRET',
]);

export function runnerImageOrg(): string {
  const raw = process.env.ORG?.trim();
  return raw && ALLOWED_RUN_IMAGE_ORG_RE.test(raw) ? raw : 'RainManGO';
}

function isForbiddenEnvKey(key: string): boolean {
  if (key === 'GATEWAY_HMAC_SECRET') return false;
  if (FORBIDDEN_ENV_KEYS.has(key)) return true;
  return key.endsWith('_MASTER_SECRET') || key.endsWith('_API_KEY');
}

function fail(message: string): never {
  throw new DockerArgsError(message);
}

function assertSafeToken(token: string): void {
  if (typeof token !== 'string' || token.length === 0) fail('docker 参数不能为空');
  if (token.includes('\0') || SHELL_META_RE.test(token)) {
    fail(`docker 参数包含空白/shell 元字符：${JSON.stringify(token)}`);
  }
}

export function assertRunnerResourceName(name: string): string {
  if (!RUNNER_RESOURCE_NAME_RE.test(name)) fail(`非法 runner 资源名（须 xingyu- 前缀）：${name}`);
  return name;
}

export function assertImageRef(ref: string): string {
  if (!IMAGE_REF_RE.test(ref)) fail(`非法镜像 ref：${ref}`);
  return ref;
}

/** R-2：docker run 镜像白名单（模板镜像 + 临时 Postgres）；其余镜像一律拒绝。 */
export function assertAllowedRunImage(ref: string): string {
  assertImageRef(ref);
  if (ref === 'postgres:17') return ref;
  const prefix = `ghcr.io/${runnerImageOrg()}/xingyu-`;
  if (ref.startsWith(prefix)) {
    const rest = ref.slice(prefix.length);
    const match = rest.match(/^(app-builder|app-runtime|sandbox-test):(.+)$/);
    if (match && ALLOWED_RUN_IMAGE_TAG_RE.test(match[2]!)) return ref;
  }
  fail(`镜像不在 runner 白名单内：${ref}`);
}

function assertTarget(target: string): string {
  if (RUNNER_RESOURCE_NAME_RE.test(target) || CONTAINER_ID_RE.test(target)) return target;
  return fail(`非法容器/网络目标：${target}`);
}

function assertLabelPair(pair: string): void {
  const idx = pair.indexOf('=');
  if (idx <= 0) fail(`非法 label：${pair}`);
  const key = pair.slice(0, idx);
  const value = pair.slice(idx + 1);
  if (!LABEL_KEY_RE.test(key)) fail(`非法 label key（须 xingyu.*）：${key}`);
  if (!LABEL_VALUE_RE.test(value)) fail(`非法 label value：${value}`);
}

function assertEnvPair(pair: string): void {
  const idx = pair.indexOf('=');
  if (idx <= 0) fail(`非法 env：${pair}`);
  const key = pair.slice(0, idx);
  const value = pair.slice(idx + 1);
  if (!ENV_KEY_RE.test(key)) fail(`非法 env key：${key}`);
  if (isForbiddenEnvKey(key)) fail(`禁止注入平台密钥/迁移连接：${key}`);
  if (!ENV_VALUE_RE.test(value)) fail(`非法 env value（${key}）`);
}

function assertNonRootUser(user: string): void {
  if (!/^[1-9][0-9]*(?::[1-9][0-9]*)?$/.test(user)) fail(`容器必须以非 root 数字 uid 运行：${user}`);
}

export const DEFAULT_RUN_USER = '1001:1001';

function assertNetworkMode(mode: string): void {
  if (mode === 'none') return;
  if (RUNNER_RESOURCE_NAME_RE.test(mode)) return;
  fail(`非法网络模式（仅允许 none 或 xingyu-* 内部网络）：${mode}`);
}

function assertVolume(spec: string): void {
  const parts = spec.split(':');
  if (parts.length < 2 || parts.length > 3) fail(`非法 volume 挂载：${spec}`);
  const [host, container, options] = parts;
  if (!host.startsWith('/data/') || host.split('/').includes('..') || !/^\/data\/[A-Za-z0-9_./-]+$/.test(host)) {
    fail(`宿主机挂载仅允许 /data/**：${host}`);
  }
  if (!/^\/[A-Za-z0-9_./-]+$/.test(container) || container.split('/').includes('..')) {
    fail(`非法容器内挂载路径：${container}`);
  }
  if (options !== undefined) {
    const opts = options.split(',');
    if (opts.some((o) => o !== 'ro' && o !== 'rw')) fail(`非法 volume 选项：${options}`);
  }
}

function assertTmpfs(spec: string): void {
  if (!TMPFS_RE.test(spec) || spec.split('/').includes('..')) fail(`非法 tmpfs：${spec}`);
}

function assertPsFilter(filter: string): void {
  if (!filter.startsWith('label=')) fail(`ps 仅允许 label 过滤：${filter}`);
  assertLabelPair(filter.slice('label='.length));
}

function assertVersionFormat(format: string): void {
  if (!/^\{\{\.[A-Za-z0-9_.]+\}\}$/.test(format)) fail(`非法 version format：${format}`);
}

type RunFlag = { kind: 'boolean' } | { kind: 'value'; validate: (value: string) => void };

const RUN_FLAGS: Record<string, RunFlag> = {
  '--rm': { kind: 'boolean' },
  '--detach': { kind: 'boolean' },
  '--read-only': { kind: 'boolean' },
  '--name': { kind: 'value', validate: assertRunnerResourceName },
  '--label': { kind: 'value', validate: assertLabelPair },
  '--network': { kind: 'value', validate: assertNetworkMode },
  '--cap-drop': { kind: 'value', validate: (v) => (v === 'ALL' ? undefined : fail(`cap-drop 仅允许 ALL：${v}`)) },
  '--security-opt': {
    kind: 'value',
    validate: (v) =>
      v === 'no-new-privileges' || v === 'no-new-privileges:true'
        ? undefined
        : fail(`security-opt 仅允许 no-new-privileges：${v}`),
  },
  '--pids-limit': {
    kind: 'value',
    validate: (v) => {
      if (!/^[1-9][0-9]*$/.test(v) || Number(v) > 256) fail(`pids-limit 须为 1..256：${v}`);
    },
  },
  '--cpus': {
    kind: 'value',
    validate: (v) => {
      const n = Number(v);
      if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(v) || !Number.isFinite(n) || n <= 0 || n > 4) {
        fail(`cpus 须在 (0, 4]：${v}`);
      }
    },
  },
  '--memory': {
    kind: 'value',
    validate: (v) => {
      if (!/^[1-9][0-9]*[bkmg]$/i.test(v)) fail(`非法 memory 限额：${v}`);
    },
  },
  '--pull': {
    kind: 'value',
    validate: (v) => (v === 'never' ? undefined : fail(`pull 策略仅允许 never：${v}`)),
  },
  '--user': { kind: 'value', validate: assertNonRootUser },
  '-u': { kind: 'value', validate: assertNonRootUser },
  '--env': { kind: 'value', validate: assertEnvPair },
  '-e': { kind: 'value', validate: assertEnvPair },
  '--volume': { kind: 'value', validate: assertVolume },
  '-v': { kind: 'value', validate: assertVolume },
  '--tmpfs': { kind: 'value', validate: assertTmpfs },
};

const FORBIDDEN_FLAG_RE =
  /^(?:--privileged|--cap-add|--pid|--ipc|--uts|--userns|--cgroupns|--device|--mount|--env-file|--add-host|--publish|-p|--publish-all|-P)(?:=|$)/;

function splitFlag(token: string): { flag: string; inline?: string } {
  const idx = token.indexOf('=');
  if (idx === -1) return { flag: token };
  return { flag: token.slice(0, idx), inline: token.slice(idx + 1) };
}

function validateRun(args: readonly string[]): void {
  let image: string | undefined;
  for (let i = 1; i < args.length; i += 1) {
    const token = args[i]!;
    if (image !== undefined) {
      // image 之后的都是容器内 command 参数，只做安全 token 校验。
      continue;
    }
    if (token === '--') {
      image = args[i + 1];
      if (image === undefined) fail('docker run 缺少镜像');
      assertAllowedRunImage(image);
      i += 1;
      continue;
    }
    if (token.startsWith('-')) {
      if (FORBIDDEN_FLAG_RE.test(token)) fail(`禁止的 docker flag：${token}`);
      const { flag, inline } = splitFlag(token);
      const def = RUN_FLAGS[flag];
      if (!def) fail(`docker run 不支持的 flag：${flag}`);
      if (def.kind === 'boolean') {
        if (inline !== undefined) fail(`flag ${flag} 不接受值`);
        continue;
      }
      let value = inline;
      if (value === undefined) {
        i += 1;
        value = args[i];
        if (value === undefined) fail(`flag ${flag} 缺少值`);
      }
      def.validate(value);
      continue;
    }
    image = token;
    assertAllowedRunImage(image);
  }
  if (image === undefined) fail('docker run 缺少镜像');
}

function validateRm(args: readonly string[]): void {
  let targets = 0;
  for (let i = 1; i < args.length; i += 1) {
    const token = args[i]!;
    if (token.startsWith('-')) {
      if (token !== '--force' && token !== '-f' && token !== '--volumes' && token !== '-v') {
        fail(`docker rm 不支持的 flag：${token}`);
      }
      continue;
    }
    assertTarget(token);
    targets += 1;
  }
  if (targets === 0) fail('docker rm 缺少目标');
}

function validateInspect(args: readonly string[]): void {
  let targets = 0;
  for (let i = 1; i < args.length; i += 1) {
    const token = args[i]!;
    if (token.startsWith('-')) fail(`docker inspect 不支持 flag：${token}`);
    assertTarget(token);
    targets += 1;
  }
  if (targets === 0) fail('docker inspect 缺少目标');
}

function validatePs(args: readonly string[]): void {
  for (let i = 1; i < args.length; i += 1) {
    const { flag, inline } = splitFlag(args[i]!);
    if (flag === '--quiet' || flag === '-q' || flag === '--all' || flag === '-a') {
      if (inline !== undefined) fail(`flag ${flag} 不接受值`);
      continue;
    }
    if (flag === '--filter') {
      let value = inline;
      if (value === undefined) {
        i += 1;
        value = args[i];
        if (value === undefined) fail('--filter 缺少值');
      }
      assertPsFilter(value);
      continue;
    }
    fail(`docker ps 不支持的参数：${args[i]}`);
  }
}

function validateNetwork(args: readonly string[]): void {
  const sub = args[1];
  if (sub !== 'create' && sub !== 'rm' && sub !== 'inspect') fail(`docker network 不支持子命令：${String(sub)}`);
  if (sub === 'create') {
    let internal = false;
    let names = 0;
    for (let i = 2; i < args.length; i += 1) {
      const token = args[i]!;
      if (token.startsWith('-')) {
        const { flag, inline } = splitFlag(token);
        if (flag === '--internal') {
          if (inline !== undefined) fail('--internal 不接受值');
          internal = true;
          continue;
        }
        if (flag === '--driver') {
          let value = inline;
          if (value === undefined) {
            i += 1;
            value = args[i];
            if (value === undefined) fail('--driver 缺少值');
          }
          if (value !== 'bridge') fail(`network driver 仅允许 bridge：${value}`);
          continue;
        }
        if (flag === '--label') {
          let value = inline;
          if (value === undefined) {
            i += 1;
            value = args[i];
            if (value === undefined) fail('--label 缺少值');
          }
          assertLabelPair(value);
          continue;
        }
        fail(`docker network create 不支持的 flag：${flag}`);
      }
      assertRunnerResourceName(token);
      names += 1;
    }
    if (names !== 1) fail('docker network create 需要且仅需要一个网络名');
    if (!internal) fail('docker network create 必须 --internal');
    return;
  }
  let targets = 0;
  for (let i = 2; i < args.length; i += 1) {
    const token = args[i]!;
    if (token.startsWith('-')) fail(`docker network ${sub} 不支持 flag：${token}`);
    assertRunnerResourceName(token);
    targets += 1;
  }
  if (targets === 0) fail(`docker network ${sub} 缺少网络名`);
}

function validateVersion(args: readonly string[]): void {
  if (args.length === 1) return;
  if (args.length === 3 && args[1] === '--format') {
    assertVersionFormat(args[2]!);
    return;
  }
  fail(`docker version 不支持的参数：${args.slice(1).join(' ')}`);
}

/**
 * 校验完整 docker argv（不含可执行文件名 docker）。不合法抛 DockerArgsError。
 * 默认最小白名单：version / run / rm / inspect / ps / network create|rm|inspect。
 */
export function assertDockerArgs(args: readonly string[]): void {
  if (!Array.isArray(args) || args.length === 0) fail('docker 参数为空');
  for (const token of args) assertSafeToken(token);
  const command = args[0];
  switch (command) {
    case 'version':
      validateVersion(args);
      return;
    case 'run':
      validateRun(args);
      return;
    case 'rm':
      validateRm(args);
      return;
    case 'inspect':
      validateInspect(args);
      return;
    case 'ps':
      validatePs(args);
      return;
    case 'network':
      validateNetwork(args);
      return;
    default:
      fail(`禁止的 docker 子命令：${String(command)}`);
  }
}

export interface DockerRunSpec {
  name: string;
  image: string;
  network: string;
  labels?: Record<string, string>;
  env?: Record<string, string>;
  volumes?: string[];
  tmpfs?: string[];
  user?: string;
  cpus?: number | string;
  memory?: string;
  pidsLimit?: number;
  detach?: boolean;
  command?: string[];
}

/** 生成并校验 `docker run` argv；强制基线：只读根、cap-drop ALL、no-new-privileges、pids 上限。 */
export function buildDockerRunArgs(spec: DockerRunSpec): string[] {
  if (typeof spec.network !== 'string' || spec.network.length === 0) {
    fail('docker run 必须指定网络模式（none 或 xingyu-*）');
  }
  assertNetworkMode(spec.network);
  const user = spec.user ?? DEFAULT_RUN_USER;
  assertNonRootUser(user);
  const args: string[] = ['run'];
  args.push('--pull', 'never');
  if (spec.detach) args.push('--detach');
  args.push('--name', spec.name);
  args.push('--read-only');
  args.push('--cap-drop', 'ALL');
  args.push('--security-opt', 'no-new-privileges:true');
  args.push('--pids-limit', String(spec.pidsLimit ?? 256));
  args.push('--user', user);
  if (spec.cpus !== undefined) args.push('--cpus', String(spec.cpus));
  if (spec.memory !== undefined) args.push('--memory', spec.memory);
  args.push('--network', spec.network);
  for (const [key, value] of Object.entries(spec.labels ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    args.push('--label', `${key}=${value}`);
  }
  for (const [key, value] of Object.entries(spec.env ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    args.push('--env', `${key}=${value}`);
  }
  for (const volume of spec.volumes ?? []) args.push('--volume', volume);
  for (const tmpfs of spec.tmpfs ?? []) args.push('--tmpfs', tmpfs);
  args.push(spec.image, ...(spec.command ?? []));
  assertDockerArgs(args);
  return args;
}

export interface DockerExecOptions {
  timeoutMs?: number;
}

export interface DockerExecResult {
  stdout: string;
  stderr: string;
}

export type DockerExec = (args: readonly string[], options?: DockerExecOptions) => Promise<DockerExecResult>;

export const defaultDockerExec: DockerExec = (args, options = {}) =>
  new Promise((resolve, reject) => {
    execFile(
      'docker',
      [...args],
      {
        timeout: options.timeoutMs ?? 30_000,
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          const tail = stderr.trim().slice(0, 500);
          reject(new Error(`docker ${args[0]} 失败：${err.message}${tail ? ` (${tail})` : ''}`));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });

async function runDocker(
  args: string[],
  exec: DockerExec,
  timeoutMs?: number,
): Promise<DockerExecResult & { args: string[] }> {
  assertDockerArgs(args);
  const result = await exec(args, { timeoutMs });
  return { ...result, args };
}

export async function dockerRun(
  spec: DockerRunSpec,
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<DockerExecResult & { args: string[] }> {
  const args = buildDockerRunArgs(spec);
  return runDocker(args, exec, timeoutMs);
}

export async function dockerRmForce(
  names: string | readonly string[],
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<DockerExecResult & { args: string[] }> {
  const list = typeof names === 'string' ? [names] : [...names];
  if (list.length === 0) fail('docker rm 缺少目标');
  return runDocker(['rm', '--force', ...list], exec, timeoutMs);
}

export async function dockerNetworkCreateInternal(
  name: string,
  options: { labels?: Record<string, string> } = {},
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<DockerExecResult & { args: string[]; network: string }> {
  const args = ['network', 'create', '--internal', '--driver', 'bridge'];
  for (const [key, value] of Object.entries(options.labels ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    args.push('--label', `${key}=${value}`);
  }
  args.push(name);
  const result = await runDocker(args, exec, timeoutMs);
  return { ...result, network: name };
}

export async function dockerNetworkRemove(
  name: string,
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<DockerExecResult & { args: string[] }> {
  return runDocker(['network', 'rm', name], exec, timeoutMs);
}

export async function dockerInspect<T = unknown>(
  target: string,
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<T> {
  const { stdout } = await runDocker(['inspect', target], exec, timeoutMs);
  return JSON.parse(stdout) as T;
}

export async function dockerPsByLabel(
  labelKey: string,
  labelValue: string,
  exec: DockerExec = defaultDockerExec,
  timeoutMs?: number,
): Promise<string[]> {
  const filter = `label=${labelKey}=${labelValue}`;
  const { stdout } = await runDocker(['ps', '--all', '--quiet', '--filter', filter], exec, timeoutMs);
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export async function dockerVersion(
  exec: DockerExec = defaultDockerExec,
  timeoutMs = 3000,
): Promise<string> {
  const { stdout } = await runDocker(['version', '--format', '{{.Server.Version}}'], exec, timeoutMs);
  return stdout.trim();
}
