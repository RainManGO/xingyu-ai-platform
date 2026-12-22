import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.service';
import {
  extractParamsFromUtterance,
  isCapabilityActive,
  lexicalRecall,
  lexicalSimilarity,
  loadActiveCapabilities,
  loadCapabilityAliases,
  loadCapabilityByKey,
  missingRequiredParams,
  normalizeUtterance,
  resolveCommentPolicy,
  validateParamsAgainstSchema,
  type CapabilityRecord,
} from '../capability/capability';
import { insertAudit } from '../common/audit';
import { sha256Hex } from '../common/canonical-json';
import { ApiError } from '../common/errors/api-error';
import { loadUserPermissions } from '../common/permissions';
import { DatabaseService } from '../database/database.service';
import { ActionsService } from './actions.service';
import {
  decideDegradedLexical,
  decideFromLlm,
  LEXICAL_RECALL_THRESHOLD,
  type ScoredCandidate,
} from './decision';
import { selectCandidateWithLlm, type LlmDecision } from './llm';
import { ModelConfigResolver, type ResolvedLlmConfig } from '../model-configs/model-config.resolver';

export interface PortalMenuItemDto {
  key: string;
  name: string;
  type: 'page' | 'tool';
  route?: string;
}

export interface PortalClarifyOptionDto {
  label: string;
  capabilityKey?: string;
  params?: Record<string, unknown>;
}

export type PortalRouteResponse =
  | { type: 'navigate'; capability: { key: string; name: string }; route: string }
  | {
      type: 'confirm_action';
      confirmation: {
        confirmationId: string;
        capabilityKey: string;
        capabilityName: string;
        params: Record<string, unknown>;
        summary: string;
        expiresAt: string;
        commentRequired: boolean;
      };
    }
  | { type: 'clarify'; options: PortalClarifyOptionDto[]; missingParams?: string[] }
  | { type: 'denied'; message: string }
  | { type: 'fallback'; menu: PortalMenuItemDto[]; degraded?: true };

const routeBodySchema = z
  .object({
    utterance: z.string().trim().min(1).max(500),
  })
  .strict();

const DENIED_MESSAGE = '你没有权限使用该功能，可从下方菜单进入你有权的功能';

function menuItemOf(cap: CapabilityRecord): PortalMenuItemDto {
  const item: PortalMenuItemDto = { key: cap.key, name: cap.name, type: cap.type };
  if (cap.type === 'page' && cap.binding.route) item.route = cap.binding.route;
  return item;
}

function clarifyOptionOf(cap: CapabilityRecord): PortalClarifyOptionDto {
  return { label: cap.name, capabilityKey: cap.key };
}

interface PhaseA {
  normalized: string;
  permissions: string[];
  aliasMatch?: { cap: CapabilityRecord; authorized: boolean };
  deniedMatch?: CapabilityRecord;
  candidates: ScoredCandidate[];
  menu: PortalMenuItemDto[];
}

interface AuditRouteParams {
  [key: string]: unknown;
  candidate_keys: string[];
  chosen_key: string | null;
  route_kind: string;
  confidence: number;
  model: string;
  latency_ms: number;
  degraded: boolean;
  utterance_hash: string;
  utterance_length: number;
}

@Injectable()
export class PortalService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(ModelConfigResolver) private readonly resolver: ModelConfigResolver,
  ) {}

  async getMenu(auth: AuthContext): Promise<{ items: PortalMenuItemDto[] }> {
    return this.db.withUserContext(auth, async (client) => {
      const fresh = await loadUserPermissions(client, auth.userId, auth.tenantId);
      const caps = await loadActiveCapabilities(client, auth.tenantId);
      const items = caps
        .filter((cap) => fresh.permissions.includes(cap.permissionCode))
        .map(menuItemOf);
      return { items };
    });
  }

  private async auditRoute(
    client: Parameters<typeof insertAudit>[0],
    auth: AuthContext,
    params: AuditRouteParams,
    capabilityKey: string | null,
  ): Promise<void> {
    await insertAudit(client, auth.tenantId, 'portal.route', params, {
      sessionId: auth.sessionId,
      actorId: auth.userId,
      capabilityKey,
    });
  }

  async route(auth: AuthContext, body: unknown): Promise<PortalRouteResponse> {
    const started = Date.now();
    const parsed = routeBodySchema.parse(body ?? {});
    const rawUtterance = parsed.utterance;
    const normalized = normalizeUtterance(rawUtterance);
    const utteranceHash = sha256Hex(rawUtterance);
    const utteranceLength = rawUtterance.length;

    // Phase A：只读（实时权限 + 活跃能力 + 别名 + 词法候选 + 菜单），不写业务数据。
    const phaseA: PhaseA = await this.db.withUserContext(auth, async (client) => {
      const fresh = await loadUserPermissions(client, auth.userId, auth.tenantId);
      const caps = await loadActiveCapabilities(client, auth.tenantId);
      const aliases = await loadCapabilityAliases(client, auth.tenantId);
      const capById = new Map(caps.map((cap) => [cap.id, cap]));
      const menu = caps
        .filter((cap) => fresh.permissions.includes(cap.permissionCode))
        .map(menuItemOf);

      const aliasMap = new Map<string, CapabilityRecord>();
      for (const row of aliases) {
        const cap = capById.get(row.capabilityId);
        if (!cap) continue;
        const key = normalizeUtterance(row.aliasNormalized || row.aliasRaw);
        if (key && !aliasMap.has(key)) aliasMap.set(key, cap);
      }
      for (const cap of caps) {
        const names = [cap.name, ...cap.aliases];
        for (const name of names) {
          const key = normalizeUtterance(name);
          if (key && !aliasMap.has(key)) aliasMap.set(key, cap);
        }
      }

      if (normalized) {
        // 精确别名/名称匹配；另允许“别名 + 参数”（空格或 UUID 数字串）走确定性快路径以补参数。
        let matched = aliasMap.get(normalized);
        if (!matched) {
          let bestAlias = '';
          for (const [aliasKey, cap] of aliasMap) {
            if (aliasKey.length < 2 || !normalized.startsWith(aliasKey)) continue;
            const rest = normalized.slice(aliasKey.length);
            const trimmedRest = rest.trim();
            const isParamTail = rest.startsWith(' ') || /^[0-9a-f]{32}/.test(trimmedRest);
            if (!isParamTail) continue;
            if (aliasKey.length > bestAlias.length) {
              bestAlias = aliasKey;
              matched = cap;
            }
          }
        }
        if (matched) {
          return {
            normalized,
            permissions: fresh.permissions,
            aliasMatch: { cap: matched, authorized: fresh.permissions.includes(matched.permissionCode) },
            candidates: [],
            menu,
          };
        }
      }

      let deniedMatch: CapabilityRecord | undefined;
      if (normalized) {
        // 无授权精确别名时，若话语包含无权已发布能力的名称/别名，按契约给 denied（不泄露细节）。
        // 若同时包含授权能力名称/别名，则交由词法/决策走授权路径。
        let bestAliasLen = 0;
        let hasAuthorizedNameMatch = false;
        for (const [aliasKey, cap] of aliasMap) {
          if (aliasKey.length < 2 || !normalized.includes(aliasKey)) continue;
          if (fresh.permissions.includes(cap.permissionCode)) {
            hasAuthorizedNameMatch = true;
            break;
          }
          if (aliasKey.length > bestAliasLen) {
            bestAliasLen = aliasKey.length;
            deniedMatch = cap;
          }
        }
        if (hasAuthorizedNameMatch) deniedMatch = undefined;
      }

      let candidates: ScoredCandidate[] = [];
      if (normalized && fresh.permissions.length > 0) {
        const recalled = await lexicalRecall(client, auth.tenantId, normalized, fresh.permissions, {
          threshold: LEXICAL_RECALL_THRESHOLD,
          limit: 10,
        });
        const scored: ScoredCandidate[] = [];
        for (const cap of recalled) {
          if (!fresh.permissions.includes(cap.permissionCode)) continue;
          const similarity = await lexicalSimilarity(client, auth.tenantId, cap.id, normalized);
          scored.push({ capability: cap, similarity });
        }
        scored.sort((a, b) => b.similarity - a.similarity || a.capability.key.localeCompare(b.capability.key));
        candidates = scored;
      }
      return { normalized, permissions: fresh.permissions, candidates, deniedMatch, menu };
    });

    const candidateKeys = phaseA.candidates.map((c) => c.capability.key);

    // 别名快路径：page → navigate；tool → prepare → confirm_action；无权 → denied（不调 LLM）。
    if (phaseA.aliasMatch) {
      const matched = phaseA.aliasMatch;
      if (!matched.authorized) {
        return this.db.withUserContext(auth, async (client) => {
          const latency = Date.now() - started;
          await this.auditRoute(
            client,
            auth,
            {
              candidate_keys: [matched.cap.key],
              chosen_key: matched.cap.key,
              route_kind: 'denied',
              confidence: 1,
              model: 'alias',
              latency_ms: latency,
              degraded: false,
              utterance_hash: utteranceHash,
              utterance_length: utteranceLength,
            },
            matched.cap.key,
          );
          return { type: 'denied', message: DENIED_MESSAGE };
        });
      }
      return this.resolveChosenCapability(auth, matched.cap.key, rawUtterance, {
        started,
        model: 'alias',
        confidence: 1,
        degraded: false,
        candidateKeys: [matched.cap.key],
        utteranceHash,
        utteranceLength,
      });
    }

    if (phaseA.deniedMatch) {
      const matched = phaseA.deniedMatch;
      return this.db.withUserContext(auth, async (client) => {
        const latency = Date.now() - started;
        await this.auditRoute(
          client,
          auth,
          {
            candidate_keys: [matched.key],
            chosen_key: matched.key,
            route_kind: 'denied',
            confidence: 1,
            model: 'alias',
            latency_ms: latency,
            degraded: false,
            utterance_hash: utteranceHash,
            utterance_length: utteranceLength,
          },
          matched.key,
        );
        return { type: 'denied', message: DENIED_MESSAGE };
      });
    }

    if (phaseA.candidates.length === 0) {
      return this.db.withUserContext(auth, async (client) => {
        const latency = Date.now() - started;
        await this.auditRoute(
          client,
          auth,
          {
            candidate_keys: [],
            chosen_key: null,
            route_kind: 'fallback',
            confidence: 0,
            model: 'none',
            latency_ms: latency,
            degraded: false,
            utterance_hash: utteranceHash,
            utterance_length: utteranceLength,
          },
          null,
        );
        return { type: 'fallback', menu: phaseA.menu };
      });
    }

    // Phase B：LLM 可选选候选（resolver：DB 默认 → env → null；2s 硬上限 + 严格 Zod），失败/未配置降级到确定性词法。
    let cfg: ResolvedLlmConfig | null = null;
    try {
      cfg = await this.resolver.resolve(auth);
    } catch {
      cfg = null;
    }
    let degraded = false;
    let model = 'lexical';
    let confidence = 0;
    let outcome:
      | { kind: 'choose'; capabilityKey: string }
      | { kind: 'clarify'; candidates: ScoredCandidate[]; missingParams?: string[] }
      | { kind: 'fallback' };
    if (cfg) {
      try {
        const llm: LlmDecision = await selectCandidateWithLlm(
          cfg,
          rawUtterance,
          phaseA.candidates.map((c) => ({
            key: c.capability.key,
            type: c.capability.type,
            name: c.capability.name,
            description: c.capability.description,
            examples: c.capability.examples,
          })),
        );
        const llmOutcome = decideFromLlm(phaseA.candidates, llm, (key) =>
          phaseA.candidates.some((c) => c.capability.key === key),
        );
        model = cfg.model;
        confidence = llm.confidence;
        if (llmOutcome.kind === 'choose') {
          outcome = { kind: 'choose', capabilityKey: llmOutcome.candidate.capability.key };
        } else if (llmOutcome.kind === 'clarify') {
          outcome = {
            kind: 'clarify',
            candidates: llmOutcome.candidates,
            ...(llmOutcome.missingParams ? { missingParams: llmOutcome.missingParams } : {}),
          };
        } else {
          outcome = { kind: 'fallback' };
        }
      } catch {
        degraded = true;
        model = cfg.model;
        const fallback = decideDegradedLexical(phaseA.candidates);
        confidence = fallback.confidence;
        if (fallback.kind === 'choose') {
          outcome = { kind: 'choose', capabilityKey: fallback.candidate.capability.key };
        } else if (fallback.kind === 'clarify') {
          outcome = { kind: 'clarify', candidates: fallback.candidates };
        } else {
          outcome = { kind: 'fallback' };
        }
      }
    } else {
      degraded = true;
      const fallback = decideDegradedLexical(phaseA.candidates);
      confidence = fallback.confidence;
      if (fallback.kind === 'choose') {
        outcome = { kind: 'choose', capabilityKey: fallback.candidate.capability.key };
      } else if (fallback.kind === 'clarify') {
        outcome = { kind: 'clarify', candidates: fallback.candidates };
      } else {
        outcome = { kind: 'fallback' };
      }
    }

    if (outcome.kind === 'choose') {
      return this.resolveChosenCapability(auth, outcome.capabilityKey, rawUtterance, {
        started,
        model,
        confidence,
        degraded,
        candidateKeys,
        utteranceHash,
        utteranceLength,
      });
    }

    if (outcome.kind === 'clarify') {
      const missingParams = outcome.missingParams;
      return this.db.withUserContext(auth, async (client) => {
        const latency = Date.now() - started;
        await this.auditRoute(
          client,
          auth,
          {
            candidate_keys: candidateKeys,
            chosen_key: null,
            route_kind: 'clarify',
            confidence,
            model,
            latency_ms: latency,
            degraded,
            utterance_hash: utteranceHash,
            utterance_length: utteranceLength,
          },
          null,
        );
        return {
          type: 'clarify',
          options: outcome.candidates.map((c) => clarifyOptionOf(c.capability)),
          ...(missingParams && missingParams.length > 0 ? { missingParams } : {}),
        };
      });
    }

    return this.db.withUserContext(auth, async (client) => {
      const latency = Date.now() - started;
      await this.auditRoute(
        client,
        auth,
        {
          candidate_keys: candidateKeys,
          chosen_key: null,
          route_kind: 'fallback',
          confidence,
          model,
          latency_ms: latency,
          degraded,
          utterance_hash: utteranceHash,
          utterance_length: utteranceLength,
        },
        null,
      );
      return { type: 'fallback', menu: phaseA.menu, ...(degraded ? { degraded: true as const } : {}) };
    });
  }

  /**
   * 选定能力后的最终落地（Phase C）：实时复核权限与能力状态；
   * page → navigate；tool → 参数校验后 prepare 确认单 → confirm_action；缺参 → clarify。
   * 路由阶段只写 action_confirmations + audit。
   */
  private async resolveChosenCapability(
    auth: AuthContext,
    capabilityKey: string,
    rawUtterance: string,
    meta: {
      started: number;
      model: string;
      confidence: number;
      degraded: boolean;
      candidateKeys: string[];
      utteranceHash: string;
      utteranceLength: number;
    },
  ): Promise<PortalRouteResponse> {
    return this.db.withUserContext(auth, async (client) => {
      const fresh = await loadUserPermissions(client, auth.userId, auth.tenantId);
      const cap = await loadCapabilityByKey(client, auth.tenantId, capabilityKey);
      const auditBase = {
        candidate_keys: meta.candidateKeys,
        chosen_key: capabilityKey,
        confidence: meta.confidence,
        model: meta.model,
        degraded: meta.degraded,
        utterance_hash: meta.utteranceHash,
        utterance_length: meta.utteranceLength,
      };
      if (!cap || !isCapabilityActive(cap) || !fresh.permissions.includes(cap.permissionCode)) {
        await this.auditRoute(
          client,
          auth,
          { ...auditBase, route_kind: 'denied', latency_ms: Date.now() - meta.started },
          capabilityKey,
        );
        return { type: 'denied', message: DENIED_MESSAGE };
      }

      if (cap.type === 'page') {
        if (!cap.binding.route) {
          const caps = await loadActiveCapabilities(client, auth.tenantId);
          const menu = caps
            .filter((c) => fresh.permissions.includes(c.permissionCode))
            .map(menuItemOf);
          await this.auditRoute(
            client,
            auth,
            { ...auditBase, route_kind: 'fallback', latency_ms: Date.now() - meta.started },
            capabilityKey,
          );
          return { type: 'fallback', menu, ...(meta.degraded ? { degraded: true as const } : {}) };
        }
        await this.auditRoute(
          client,
          auth,
          { ...auditBase, route_kind: 'navigate', latency_ms: Date.now() - meta.started },
          capabilityKey,
        );
        return {
          type: 'navigate',
          capability: { key: cap.key, name: cap.name },
          route: cap.binding.route,
        };
      }

      const policy = await resolveCommentPolicy(client, cap);
      const skipRequired = policy.commentField ? [policy.commentField] : [];
      const params = extractParamsFromUtterance(cap.inputSchema, rawUtterance);
      const errors = validateParamsAgainstSchema(cap.inputSchema, params, { skipRequired });
      const missing = missingRequiredParams(cap.inputSchema, params, skipRequired);
      if (missing.length > 0 || errors.length > 0) {
        const missingParams = missing.length > 0 ? missing : errors.map((e) => e.field);
        await this.auditRoute(
          client,
          auth,
          { ...auditBase, route_kind: 'clarify', latency_ms: Date.now() - meta.started },
          capabilityKey,
        );
        return {
          type: 'clarify',
          options: [clarifyOptionOf(cap)],
          ...(missingParams.length > 0 ? { missingParams } : {}),
        };
      }

      const { confirmation, commentRequired } = await this.actions.createConfirmationInTx(
        client,
        auth,
        cap,
        params,
        policy,
      );
      await this.auditRoute(
        client,
        auth,
        { ...auditBase, route_kind: 'confirm_action', latency_ms: Date.now() - meta.started },
        capabilityKey,
      );
      return {
        type: 'confirm_action',
        confirmation: {
          confirmationId: confirmation.confirmationId,
          capabilityKey: cap.key,
          capabilityName: cap.name,
          params: confirmation.params,
          summary: confirmation.summary,
          expiresAt: confirmation.expiresAt,
          commentRequired,
        },
      };
    });
  }
}

export { ApiError };
