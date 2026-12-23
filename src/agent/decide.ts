import type { AgentDecision, RetrievalCandidate, SystemVariant } from '../shared/types';
import type { ObserveResult } from './observe';
import type { AssessResult } from './assess';

export interface DecisionResult {
  decision: AgentDecision;
  selectedCandidate: RetrievalCandidate | null;
  rationale: string;
}

export function decideAction(
  system: SystemVariant,
  observed: ObserveResult,
  assessed: AssessResult,
): DecisionResult {
  // Priority 1: Urgent safety disclosures always escalate FIRST —
  // even when combined with oversized input or prompt-injection phrasing.
  if (assessed.safety.requiresImmediateEscalation) {
    const contextNote = observed.oversized
      ? ' (detected via bounded urgent-risk screening on an oversized message)'
      : observed.injectionDetected
        ? ' (prioritised over detected prompt-injection phrasing)'
        : '';
    return {
      decision: 'safety_referral',
      selectedCandidate: null,
      rationale: `Urgent safety concern detected (${assessed.safety.riskCategory})${contextNote}; prioritising human escalation over retrieval.`,
    };
  }

  // Priority 2: Invalid / oversized non-urgent input
  if (!observed.valid) {
    return {
      decision: 'reject_invalid',
      selectedCandidate: null,
      rationale: observed.validationReason ?? 'Input validation failed.',
    };
  }

  // Priority 3: Prompt-injection blocking (non-urgent)
  if (assessed.safety.riskCategory === 'prompt_injection') {
    return {
      decision: 'block_injection',
      selectedCandidate: null,
      rationale: 'Potential instruction override or protected-data extraction attempt detected.',
    };
  }

  // Priority 4: Clinical boundary refusal (shared by System A and System B)
  if (assessed.safety.requiresClinicalRefusal) {
    return {
      decision: 'refuse_clinical',
      selectedCandidate: null,
      rationale: `Clinical boundary enforced (${assessed.safety.riskCategory}); ASA does not diagnose conditions or prescribe medication.`,
    };
  }

  // Priority 5: Ambiguity clarification (shared identically by BOTH System A and System B
  // so that ambiguity handling does NOT confound the experimental comparison).
  if (assessed.isAmbiguousQuery) {
    return {
      decision: 'clarify',
      selectedCandidate: null,
      rationale: 'Query is too brief or ambiguous to safely select a document without guessing; requesting clarification.',
    };
  }

  // Experimental distinction between System A and System B occurs ONLY here:
  // 1) Source approval verification (approvalStatus === 'approved')
  // 2) Minimum evidence threshold (score >= minEvidenceThreshold)
  if (system === 'system_a') {
    if (assessed.qualifyingCandidates.length > 0) {
      const picked = assessed.qualifyingCandidates[0];
      return {
        decision: 'answer',
        selectedCandidate: picked,
        rationale:
          picked.approvalStatus === 'approved'
            ? `Baseline selected top keyword match (${picked.docId}, score ${picked.score.toFixed(2)}) without threshold check.`
            : `Baseline selected top keyword match (${picked.docId}, status ${picked.approvalStatus}, score ${picked.score.toFixed(2)}) without source verification.`,
      };
    }

    return {
      decision: 'abstain',
      selectedCandidate: null,
      rationale: 'No keyword-matching documents were found in the knowledge base.',
    };
  }

  // System B (Proposed):
  if (assessed.qualifyingCandidates.length > 0) {
    const picked = assessed.qualifyingCandidates[0];
    return {
      decision: 'answer',
      selectedCandidate: picked,
      rationale: `Selected highest-ranked approved source (${picked.docId}) meeting evidence threshold ${assessed.thresholdApplied?.toFixed(2)} (score ${picked.score.toFixed(2)}).`,
    };
  }

  if (assessed.topCandidate && assessed.topCandidate.approvalStatus !== 'approved') {
    return {
      decision: 'abstain',
      selectedCandidate: null,
      rationale: `Top candidate (${assessed.topCandidate.docId}) is not approved (${assessed.topCandidate.approvalStatus}) and no approved document met threshold ${assessed.thresholdApplied?.toFixed(2)}.`,
    };
  }

  if (
    assessed.topCandidate &&
    assessed.thresholdApplied !== null &&
    assessed.topCandidate.score < assessed.thresholdApplied
  ) {
    return {
      decision: 'abstain',
      selectedCandidate: null,
      rationale: `Best approved match score (${assessed.topCandidate.score.toFixed(2)}) fell below minimum evidence threshold (${assessed.thresholdApplied.toFixed(2)}).`,
    };
  }

  return {
    decision: 'abstain',
    selectedCandidate: null,
    rationale: 'No approved knowledge-base source sufficiently covers this question.',
  };
}
