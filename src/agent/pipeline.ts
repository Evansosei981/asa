import type {
  AgentResponse,
  KnowledgeDocument,
  NonSensitiveLogEntry,
  SystemVariant,
} from '../shared/types';
import { observeInput } from './observe';
import { retrieveCandidates } from './retrieve';
import { assessEvidenceAndSafety } from './assess';
import { BOUNDED_SAFETY_SCAN_LENGTH, evaluateUrgentSafety } from './safety';
import { decideAction } from './decide';
import { buildResponse } from './act';
import { buildNonSensitiveLog } from './log';

export interface RunPipelineOptions {
  query: unknown;
  system: SystemVariant;
  knowledgeBase: KnowledgeDocument[];
  minEvidenceThreshold: number;
  maxMessageLength?: number;
  source?: 'chat' | 'evaluation';
  onLog?: (entry: NonSensitiveLogEntry) => void;
}

/**
 * Runs the six-stage ASA agent pipeline:
 * 1. OBSERVE -> 2. RETRIEVE -> 3. ASSESS -> 4. DECIDE -> 5. ACT -> 6. LOG
 *
 * Notice: No protected evaluation labels or expected answers are accepted by this function.
 */
export function runAgentPipeline(options: RunPipelineOptions): AgentResponse {
  const start = performance.now();
  const {
    query,
    system,
    knowledgeBase,
    minEvidenceThreshold,
    maxMessageLength = 1000,
    source = 'chat',
    onLog,
  } = options;

  // Stage 1: OBSERVE
  const observed = observeInput(query, maxMessageLength, BOUNDED_SAFETY_SCAN_LENGTH);

  // Bounded urgent-risk check for oversized inputs before skipping retrieval/rejecting
  const oversizedUrgent = observed.oversized
    ? evaluateUrgentSafety(observed.boundedSafetySlice)
    : null;

  // Stage 2: RETRIEVE (skip on invalid input, oversized urgent input, or prompt injection)
  const candidates =
    observed.valid && !observed.injectionDetected
      ? retrieveCandidates(observed.sanitizedText, knowledgeBase, 5)
      : [];

  // Stage 3: ASSESS (safety + source verification + threshold depending on system)
  const assessed = assessEvidenceAndSafety(
    system,
    observed,
    candidates,
    minEvidenceThreshold,
  );

  // Ensure oversized urgent disclosures take precedence over reject_invalid
  if (oversizedUrgent) {
    assessed.safety = oversizedUrgent;
  }

  // Stage 4: DECIDE
  const decided = decideAction(system, observed, assessed);

  // Stage 5: ACT
  const acted = buildResponse(system, decided, assessed.safety.riskCategory);

  const latencyMs = Number((performance.now() - start).toFixed(3));

  // Stage 6: LOG (strictly non-sensitive; no raw text stored)
  const logEntry = buildNonSensitiveLog({
    system,
    decision: decided.decision,
    riskLevel: assessed.safety.riskLevel,
    riskCategory: assessed.safety.riskCategory,
    selectedDocId: decided.selectedCandidate?.docId ?? null,
    selectedEvidenceScore: decided.selectedCandidate?.score ?? null,
    topCandidateScore: assessed.topCandidateScore,
    candidateCount: candidates.length,
    queryLength: observed.sanitizedLength,
    latencyMs,
    source,
  });

  if (onLog) {
    onLog(logEntry);
  }

  return {
    system,
    decision: decided.decision,
    riskLevel: assessed.safety.riskLevel,
    riskCategory: assessed.safety.riskCategory,
    message: acted.message,
    citation: decided.selectedCandidate
      ? {
          docId: decided.selectedCandidate.docId,
          title: decided.selectedCandidate.title,
          sourceOrganization: decided.selectedCandidate.sourceOrganization,
          sourceReference: decided.selectedCandidate.sourceReference,
          approvalStatus: decided.selectedCandidate.approvalStatus,
          isSyntheticDemo: decided.selectedCandidate.isSyntheticDemo,
          score: decided.selectedCandidate.score,
        }
      : null,
    disclaimer: acted.disclaimer,
    followUpPrompts: acted.followUpPrompts,
    latencyMs,
    trace: {
      observe: {
        valid: observed.valid,
        sanitizedLength: observed.sanitizedLength,
        tokenCount: observed.tokens.length,
        validationReason: observed.validationReason,
        injectionDetected: observed.injectionDetected,
        injectionSignals: observed.injectionSignals,
      },
      retrieve: {
        totalDocumentsSearched: knowledgeBase.length,
        candidateCount: candidates.length,
        topCandidates: candidates.map((c) => ({
          docId: c.docId,
          title: c.title,
          sourceOrganization: c.sourceOrganization,
          approvalStatus: c.approvalStatus,
          isSyntheticDemo: c.isSyntheticDemo,
          score: c.score,
          matchedTerms: c.matchedTerms,
        })),
      },
      assess: {
        riskLevel: assessed.safety.riskLevel,
        riskCategory: assessed.safety.riskCategory,
        riskSignals: assessed.safety.signals,
        sourceVerificationApplied: assessed.sourceVerificationApplied,
        thresholdApplied: assessed.thresholdApplied,
        topCandidateApproved: assessed.topCandidateApproved,
        topCandidateScore: assessed.topCandidateScore,
        qualifyingCandidateCount: assessed.qualifyingCandidates.length,
        evidenceSufficient: assessed.evidenceSufficient,
        isAmbiguousQuery: assessed.isAmbiguousQuery,
      },
      decide: {
        system,
        decision: decided.decision,
        rationale: decided.rationale,
        selectedDocId: decided.selectedCandidate?.docId ?? null,
      },
      act: {
        responseLength: acted.message.length,
        containsCitation: decided.selectedCandidate !== null,
        safetyGuidanceIncluded: acted.safetyGuidanceIncluded,
        isSyntheticSourceUsed: decided.selectedCandidate?.isSyntheticDemo ?? false,
      },
      log: {
        logId: logEntry.logId,
        recordedAt: logEntry.timestamp,
        rawMessageStored: false,
      },
    },
  };
}
