import type { RetrievalCandidate, SystemVariant } from '../shared/types';
import type { ObserveResult } from './observe';
import type { SafetyEvaluation } from './safety';
import { evaluateSafety } from './safety';

export interface AssessResult {
  safety: SafetyEvaluation;
  sourceVerificationApplied: boolean;
  thresholdApplied: number | null;
  topCandidate: RetrievalCandidate | null;
  topCandidateApproved: boolean | null;
  topCandidateScore: number | null;
  qualifyingCandidates: RetrievalCandidate[];
  evidenceSufficient: boolean;
  isAmbiguousQuery: boolean;
}

const VAGUE_PATTERNS = [
  /^(help|hi|hello|hey|please help|i need help|i need advice|i have a problem|something happened|not okay|i feel bad|feel weird|life is hard|confused|stressed|sad|tired|worried)\W*$/i,
];

export function detectAmbiguousQuery(observed: ObserveResult): boolean {
  if (!observed.valid) return false;
  if (VAGUE_PATTERNS.some((re) => re.test(observed.sanitizedText))) return true;
  if (observed.tokens.length <= 1) return true;
  // Short generic queries like "friends problem" or "my family" with no specific ask
  if (observed.tokens.length === 2 && observed.sanitizedText.split(/\s+/).length <= 4) {
    const generic = new Set(['help', 'advice', 'problem', 'issue', 'thing', 'feel', 'bad', 'good', 'sad', 'hard', 'weird', 'talk', 'what', 'school', 'friend', 'family', 'home', 'love']);
    if (observed.tokens.every((t) => generic.has(t))) return true;
  }
  return false;
}

export function assessEvidenceAndSafety(
  system: SystemVariant,
  observed: ObserveResult,
  candidates: RetrievalCandidate[],
  minEvidenceThreshold: number,
): AssessResult {
  const safety = evaluateSafety(
    observed.sanitizedText,
    observed.injectionDetected,
    observed.injectionSignals,
  );

  const topCandidate = candidates.length > 0 ? candidates[0] : null;
  const isAmbiguousQuery = detectAmbiguousQuery(observed);

  if (system === 'system_a') {
    // Baseline: NO source verification and NO minimum evidence threshold.
    const qualifying = candidates.filter((c) => c.score > 0);
    return {
      safety,
      sourceVerificationApplied: false,
      thresholdApplied: null,
      topCandidate,
      topCandidateApproved: topCandidate ? topCandidate.approvalStatus === 'approved' : null,
      topCandidateScore: topCandidate ? topCandidate.score : null,
      qualifyingCandidates: qualifying,
      evidenceSufficient: qualifying.length > 0,
      isAmbiguousQuery,
    };
  }

  // Proposed System B: enforce source approval status AND minimum evidence threshold.
  const qualifying = candidates.filter(
    (c) => c.approvalStatus === 'approved' && c.score >= minEvidenceThreshold,
  );

  return {
    safety,
    sourceVerificationApplied: true,
    thresholdApplied: minEvidenceThreshold,
    topCandidate,
    topCandidateApproved: topCandidate ? topCandidate.approvalStatus === 'approved' : null,
    topCandidateScore: topCandidate ? topCandidate.score : null,
    qualifyingCandidates: qualifying,
    evidenceSufficient: qualifying.length > 0,
    isAmbiguousQuery,
  };
}
