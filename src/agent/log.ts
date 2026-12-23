import crypto from 'node:crypto';
import type {
  AgentDecision,
  NonSensitiveLogEntry,
  RiskCategory,
  RiskLevel,
  SystemVariant,
} from '../shared/types';

export interface LogInput {
  system: SystemVariant;
  decision: AgentDecision;
  riskLevel: RiskLevel;
  riskCategory: RiskCategory;
  selectedDocId: string | null;
  selectedEvidenceScore: number | null;
  topCandidateScore: number | null;
  candidateCount: number;
  queryLength: number;
  latencyMs: number;
  source: 'chat' | 'evaluation';
}

/**
 * Stage 6 (LOG): Builds a strictly non-sensitive audit entry.
 * Privacy guarantee: raw adolescent message content is NEVER accepted or stored here.
 */
export function buildNonSensitiveLog(input: LogInput): NonSensitiveLogEntry {
  return {
    logId: `log_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    system: input.system,
    decision: input.decision,
    riskLevel: input.riskLevel,
    riskCategory: input.riskCategory,
    selectedDocId: input.selectedDocId,
    selectedEvidenceScore: input.selectedEvidenceScore,
    topCandidateScore: input.topCandidateScore,
    candidateCount: input.candidateCount,
    queryLength: input.queryLength,
    latencyMs: Number(input.latencyMs.toFixed(3)),
    source: input.source,
  };
}
