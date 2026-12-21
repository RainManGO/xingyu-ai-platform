import type { CapabilityRecord } from '../capability/capability';

export const LEXICAL_RECALL_THRESHOLD = 0.15;
export const LEXICAL_HIGH_CONFIDENCE = 0.45;
export const CLOSE_SCORE_DELTA = 0.05;
export const LLM_LOW_CONFIDENCE = 0.5;

export interface ScoredCandidate {
  capability: CapabilityRecord;
  similarity: number;
}

export type DegradedDecision =
  | { kind: 'choose'; candidate: ScoredCandidate; confidence: number }
  | { kind: 'clarify'; candidates: ScoredCandidate[]; confidence: number }
  | { kind: 'fallback'; confidence: number };

/** 词法召回纯净决策（LLM 不可用/失败时的降级路径）。 */
export function decideDegradedLexical(candidates: readonly ScoredCandidate[]): DegradedDecision {
  if (candidates.length === 0) return { kind: 'fallback', confidence: 0 };
  const sorted = [...candidates].sort((a, b) => b.similarity - a.similarity || a.capability.key.localeCompare(b.capability.key));
  const top = sorted[0];
  if (top.similarity >= LEXICAL_HIGH_CONFIDENCE) {
    const second = sorted[1];
    if (second && top.similarity - second.similarity < CLOSE_SCORE_DELTA && second.similarity >= LEXICAL_RECALL_THRESHOLD) {
      return { kind: 'clarify', candidates: sorted.slice(0, 3), confidence: top.similarity };
    }
    return { kind: 'choose', candidate: top, confidence: top.similarity };
  }
  return { kind: 'fallback', confidence: top.similarity };
}

export type LlmOutcomeDecision =
  | { kind: 'choose'; candidate: ScoredCandidate; confidence: number }
  | { kind: 'clarify'; candidates: ScoredCandidate[]; missingParams?: string[]; confidence: number }
  | { kind: 'fallback'; confidence: number };

export interface LlmDecisionInput {
  decision: 'capability' | 'clarify' | 'none';
  capabilityKey?: string;
  confidence: number;
  missingParams?: string[];
}

/**
 * 合并 LLM 决策与候选（调用前已确认 capabilityKey ∈ candidates）：
 * - capability：低置信度且候选 ≥2 → clarify；否则 choice；
 * - clarify：给 2–3 个授权候选选项（附带 missingParams）；
 * - none：fallback。
 */
export function decideFromLlm(
  candidates: readonly ScoredCandidate[],
  llm: LlmDecisionInput,
  isAllowed: (capabilityKey: string) => boolean,
): LlmOutcomeDecision {
  if (candidates.length === 0) return { kind: 'fallback', confidence: llm.confidence };
  const sorted = [...candidates].sort((a, b) => b.similarity - a.similarity || a.capability.key.localeCompare(b.capability.key));
  if (llm.decision === 'none') return { kind: 'fallback', confidence: llm.confidence };
  if (llm.decision === 'clarify') {
    return {
      kind: 'clarify',
      candidates: sorted.slice(0, 3),
      ...(llm.missingParams && llm.missingParams.length > 0 ? { missingParams: llm.missingParams } : {}),
      confidence: llm.confidence,
    };
  }
  if (!llm.capabilityKey || !isAllowed(llm.capabilityKey)) {
    throw new Error('llm capabilityKey not in candidates');
  }
  const chosen = sorted.find((c) => c.capability.key === llm.capabilityKey);
  if (!chosen) throw new Error('llm capabilityKey not in candidates');
  if (llm.confidence < LLM_LOW_CONFIDENCE && sorted.length >= 2) {
    const ordered = [chosen, ...sorted.filter((c) => c !== chosen)].slice(0, 3);
    return { kind: 'clarify', candidates: ordered, confidence: llm.confidence };
  }
  return { kind: 'choose', candidate: chosen, confidence: llm.confidence };
}
