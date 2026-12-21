import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { ApiError } from '../common/errors/api-error';
import { generateToken, sha256Hex } from '../common/auth/cookies';
import { DUMMY_PASSWORD_HASH, verifyPassword } from '../common/auth/password';

export interface AuthContext {
  sessionId: string;
  tenantId: string;
  userId: string;
  email: string | null;
  displayName: string | null;
  roles: string[];
  permissions: string[];
  csrfToken: string;
  expiresAt: Date;
}

export interface MeResponse {
  userId: string;
  id: string;
  email: string | null;
  username: string | null;
  displayName: string | null;
  tenantId: string;
  roles: string[];
  permissions: string[];
}

export interface LoginResult {
  token: string;
  csrfToken: string;
  expiresAt: Date;
  ttlSeconds: number;
  me: MeResponse;
}

function sessionTtlSeconds(): number {
  const hours = Number(process.env.SESSION_TTL_HOURS ?? 24);
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 24;
  return Math.floor(safeHours * 3600);
}

function toMe(ctx: {
  userId: string;
  tenantId: string;
  email: string | null;
  displayName: string | null;
  roles: string[];
  permissions: string[];
}): MeResponse {
  return {
    userId: ctx.userId,
    id: ctx.userId,
    email: ctx.email,
    username: ctx.email,
    displayName: ctx.displayName,
    tenantId: ctx.tenantId,
    roles: ctx.roles,
    permissions: ctx.permissions,
  };
}

export function meFromAuth(auth: AuthContext): MeResponse {
  return toMe(auth);
}

const MAX_LOGIN_FAILURES = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly loginFailures = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private checkLoginRate(key: string): void {
    const now = Date.now();
    const entry = this.loginFailures.get(key);
    if (entry && entry.resetAt > now && entry.count >= MAX_LOGIN_FAILURES) {
      throw new ApiError('rate_limited', '登录尝试过于频繁，请稍后再试');
    }
  }

  private recordLoginFailure(key: string): void {
    const now = Date.now();
    const entry = this.loginFailures.get(key);
    if (!entry || entry.resetAt <= now) {
      this.loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }

  async login(username: string, password: string, clientKey = 'unknown'): Promise<LoginResult> {
    const rateKey = `${clientKey}:${username.toLowerCase()}`;
    this.checkLoginRate(rateKey);

    const ttlSeconds = sessionTtlSeconds();
    const token = generateToken();
    const csrfToken = generateToken();
    const tokenHash = sha256Hex(token);
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const result = await this.db.withSystemContext(async (client) => {
      const { rows } = await client.query<{
        id: string;
        tenant_id: string;
        email: string | null;
        display_name: string | null;
        password_hash: string | null;
        status: string | null;
      }>(
        `SELECT id, tenant_id, email, display_name, password_hash, status
         FROM users WHERE lower(email) = lower($1)
         ORDER BY created_at ASC LIMIT 1`,
        [username],
      );
      const user = rows[0];
      if (!user || !verifyPassword(password, user.password_hash ?? DUMMY_PASSWORD_HASH)) {
        return null;
      }
      if (user.status !== 'active') return null;

      const loaded = await loadRolesAndPermissions(client, user.id, user.tenant_id);
      await client.query(
        `INSERT INTO sessions (id, tenant_id, user_id, token_hash, csrf_token, expires_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now(), now())`,
        [sessionId, user.tenant_id, user.id, tokenHash, csrfToken, expiresAt],
      );
      return toMe({
        userId: user.id,
        tenantId: user.tenant_id,
        email: user.email,
        displayName: user.display_name,
        roles: loaded.roles,
        permissions: loaded.permissions,
      });
    });

    if (!result) {
      this.recordLoginFailure(rateKey);
      throw new ApiError('unauthorized', '账号或密码错误');
    }
    this.loginFailures.delete(rateKey);
    return { token, csrfToken, expiresAt, ttlSeconds, me: result };
  }

  async loadSession(rawToken: string): Promise<AuthContext | null> {
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    return this.db.withSystemContext(async (client) => {
      const { rows } = await client.query<{
        session_id: string;
        tenant_id: string;
        user_id: string;
        csrf_token: string;
        expires_at: Date;
        email: string | null;
        display_name: string | null;
        status: string | null;
      }>(
        `SELECT s.id AS session_id, s.tenant_id, s.user_id, s.csrf_token, s.expires_at,
                u.email, u.display_name, u.status
         FROM sessions s
         JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
         WHERE s.token_hash = $1 AND s.expires_at > now()
         LIMIT 1`,
        [tokenHash],
      );
      const row = rows[0];
      if (!row || row.status !== 'active') return null;
      const loaded = await loadRolesAndPermissions(client, row.user_id, row.tenant_id);
      return {
        sessionId: row.session_id,
        tenantId: row.tenant_id,
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name,
        roles: loaded.roles,
        permissions: loaded.permissions,
        csrfToken: row.csrf_token,
        expiresAt: row.expires_at,
      };
    });
  }

  async logout(auth: AuthContext): Promise<void> {
    await this.db.withSystemContext(async (client) => {
      await client.query('DELETE FROM sessions WHERE id = $1', [auth.sessionId]);
    });
  }
}

async function loadRolesAndPermissions(
  client: PoolClient,
  userId: string,
  tenantId: string,
): Promise<{ roles: string[]; permissions: string[] }> {
  const { rows } = await client.query<{ roles: string[]; permissions: string[] }>(
    `SELECT
       COALESCE(array_agg(DISTINCT r.key) FILTER (WHERE r.key IS NOT NULL), '{}') AS roles,
       COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id AND (r.tenant_id = $2 OR r.tenant_id IS NULL)
     LEFT JOIN role_permissions rp ON rp.role_id = r.id
     LEFT JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = $1`,
    [userId, tenantId],
  );
  const roles = [...(rows[0]?.roles ?? [])].sort();
  const permissions = [...(rows[0]?.permissions ?? [])].sort();
  return { roles, permissions };
}
