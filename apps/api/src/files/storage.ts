import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, rename, unlink, writeFile, chmod } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

/** ADR-06 FileStorage 抽象：P1 仅实现本地磁盘（s3 仅保留配置位）。 */
export interface FileStorage {
  readonly backend: 'local';
  put(tenantId: string, rootId: string, version: number, data: Buffer): Promise<void>;
  getStream(tenantId: string, rootId: string, version: number): ReadStream;
  delete(tenantId: string, rootId: string, version: number): Promise<void>;
  pathFor(tenantId: string, rootId: string, version: number): string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertSafeSegment(segment: string, label: string): void {
  if (!UUID_RE.test(segment)) throw new Error(`unsafe file storage segment: ${label}`);
}

export class LocalDiskStorage implements FileStorage {
  readonly backend = 'local' as const;
  private readonly root: string;

  constructor(root = process.env.FILE_DATA_DIR || '/data/files') {
    const driver = process.env.FILE_STORAGE_DRIVER ?? process.env.FILE_STORAGE_BACKEND ?? 'local';
    if (driver !== 'local') {
      throw new Error(`FILE_STORAGE_DRIVER=${driver} unsupported in P1 (only local)`);
    }
    this.root = path.resolve(root);
  }

  pathFor(tenantId: string, rootId: string, version: number): string {
    assertSafeSegment(tenantId, 'tenantId');
    assertSafeSegment(rootId, 'rootId');
    if (!Number.isInteger(version) || version < 1) throw new Error('invalid file version');
    return path.join(this.root, tenantId, rootId, String(version));
  }

  async put(tenantId: string, rootId: string, version: number, data: Buffer): Promise<void> {
    const target = this.pathFor(tenantId, rootId, version);
    const dir = path.dirname(target);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700).catch(() => undefined);
    const tmp = path.join(dir, `.${randomUUID()}.tmp`);
    await writeFile(tmp, data, { mode: 0o600 });
    try {
      await rename(tmp, target);
    } catch (err) {
      await unlink(tmp).catch(() => undefined);
      throw err;
    }
  }

  getStream(tenantId: string, rootId: string, version: number): ReadStream {
    return createReadStream(this.pathFor(tenantId, rootId, version));
  }

  async delete(tenantId: string, rootId: string, version: number): Promise<void> {
    await unlink(this.pathFor(tenantId, rootId, version)).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
    });
  }
}

export const FILE_STORAGE = Symbol('FILE_STORAGE');
