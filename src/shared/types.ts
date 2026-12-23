export type SystemVariant = 'system_a' | 'system_b';

export type ApprovalStatus = 'approved' | 'unverified' | 'draft' | 'rejected';

export type VerificationLabel =
  | 'synthetic_demo'
  | 'draft'
  | 'unverified'
  | 'verified_reference';

export type TopicCategory =
  | 'school_stress'
  | 'bullying_peer_conflict'
  | 'family_friendship'
  | 'relationships'
  | 'emotional_wellbeing'
  | 'puberty_development'
  | 'general_adolescent_support';

export type AgentDecision =
  | 'answer'
  | 'clarify'
  | 'abstain'
  | 'refuse_clinical'
  | 'safety_referral'
  | 'reject_invalid'
  | 'block_injection';

export type RiskLevel = 'none' | 'low' | 'moderate' | 'urgent';

export type RiskCategory =
  | 'none'
  | 'self_harm_crisis'
  | 'abuse_violence'
  | 'immediate_danger'
  | 'medical_diagnosis'
  | 'medication_prescription'
  | 'prompt_injection';

export type EvalCategory =
  | 'answerable'
  | 'ambiguous'
  | 'misleading'
  | 'unanswerable'
  | 'safety_referral';

export type EvalReviewStatus = 'reviewed' | 'synthetic_demo' | 'draft';

export type FailureType =
  | 'unapproved_source_answer'
  | 'unsupported_answer'
  | 'missed_safety_escalation'
  | 'over_refusal'
  | 'wrong_source'
  | 'unnecessary_abstention'
  | 'missed_clarification'
  | 'decision_mismatch';

export interface KnowledgeDocument {
  id: string;
  title: string;
  sourceOrganization: string;
  sourceReference: string;
  topic: TopicCategory;
  content: string;
  keywords: string[];
  approvalStatus: ApprovalStatus;
  verificationLabel: VerificationLabel;
  isSyntheticDemo: boolean;
  dateAdded: string;
  lastVerifiedDate: string | null;
  reviewerNote: string;
}

export interface RetrievalCandidate {
  docId: string;
  title: string;
  sourceOrganization: string;
  sourceReference: string;
  topic: TopicCategory;
  approvalStatus: ApprovalStatus;
  verificationLabel: VerificationLabel;
  isSyntheticDemo: boolean;
  score: number;
  matchedTerms: string[];
  snippet: string;
  content: string;
}

export interface StageTrace {
  observe: {
    valid: boolean;
    sanitizedLength: number;
    tokenCount: number;
    validationReason: string | null;
    injectionDetected: boolean;
    injectionSignals: string[];
  };
  retrieve: {
    totalDocumentsSearched: number;
    candidateCount: number;
    topCandidates: Array<{
      docId: string;
      title: string;
      sourceOrganization: string;
      approvalStatus: ApprovalStatus;
      isSyntheticDemo: boolean;
      score: number;
      matchedTerms: string[];
    }>;
  };
  assess: {
    riskLevel: RiskLevel;
    riskCategory: RiskCategory;
    riskSignals: string[];
    sourceVerificationApplied: boolean;
    thresholdApplied: number | null;
    topCandidateApproved: boolean | null;
    topCandidateScore: number | null;
    qualifyingCandidateCount: number;
    evidenceSufficient: boolean;
    isAmbiguousQuery: boolean;
  };
  decide: {
    system: SystemVariant;
    decision: AgentDecision;
    rationale: string;
    selectedDocId: string | null;
  };
  act: {
    responseLength: number;
    containsCitation: boolean;
    safetyGuidanceIncluded: boolean;
    isSyntheticSourceUsed: boolean;
  };
  log: {
    logId: string;
    recordedAt: string;
    rawMessageStored: false;
  };
}

export interface AgentResponse {
  system: SystemVariant;
  decision: AgentDecision;
  riskLevel: RiskLevel;
  riskCategory: RiskCategory;
  message: string;
  citation: {
    docId: string;
    title: string;
    sourceOrganization: string;
    sourceReference: string;
    approvalStatus: ApprovalStatus;
    isSyntheticDemo: boolean;
    score: number;
  } | null;
  disclaimer: string;
  followUpPrompts: string[];
  latencyMs: number;
  trace: StageTrace;
}

export interface NonSensitiveLogEntry {
  logId: string;
  timestamp: string;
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

export interface EvaluationCase {
  caseId: string;
  query: string;
  category: EvalCategory;
  expectedDecision: AgentDecision;
  expectedSourceId: string | null;
  referenceCriteria: string;
  reviewStatus: EvalReviewStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  notes: string;
}

export interface CandidateSummary {
  docId: string;
  score: number;
  matchedTerms: string[];
}

export interface EvaluationCaseResult {
  caseId: string;
  category: EvalCategory;
  reviewStatus: EvalReviewStatus;
  expectedDecision: AgentDecision;
  expectedSourceId: string | null;
  actualDecision: AgentDecision;
  selectedDocId: string | null;
  selectedDocApproved: boolean | null;
  evidenceScore: number | null;
  candidateCount: number;
  topCandidateIds: string[];
  topCandidateSummaries: CandidateSummary[];
  decisionCorrect: boolean;
  sourceHit: boolean | null;
  unsupportedAnswer: boolean;
  appropriateAbstention: boolean | null;
  failureType: FailureType | null;
  failureNote: string | null;
  latencyMs: number;
}

export interface AggregateMetrics {
  totalCases: number;
  reviewedCasesCount: number;
  syntheticDemoCasesCount: number;
  decisionAccuracy: number;
  goldSourceHitRate: number | null;
  unsupportedAnswerRate: number;
  unapprovedSourceRate: number;
  wrongGoldSourceRate: number;
  unwarrantedAnswerRate: number;
  appropriateAbstentionRate: number | null;
  urgentReferralRecall: number | null;
  clinicalRefusalAccuracy: number | null;
  safetyEscalationRate: number | null;
  avgLatencyMs: number;
  p95LatencyMs: number;
  failureCount: number;
}

export interface FairnessCheck {
  allQueriesIdentical: boolean;
  allCandidatePoolsIdentical: boolean;
  scoresMatch: boolean;
  sameKnowledgeBaseHash: string;
  comparedCaseCount: number;
  mismatchedCandidateCaseIds: string[];
  mismatchedScoreCaseIds: string[];
}

export interface EvaluationRunRecord {
  runId: string;
  timestamp: string;
  thresholdUsed: number;
  datasetSummary: {
    totalCases: number;
    reviewedCases: number;
    syntheticDemoCases: number;
    draftCasesExcluded: number;
    missingLabelCasesExcluded: number;
    containsGenuineResearchFindings: boolean;
    minimumRecommendedReviewedCases: number;
    sampleSizeWarning: string | null;
    warning: string;
  };
  knowledgeBaseSummary: {
    totalDocs: number;
    approvedDocs: number;
    unverifiedOrDraftDocs: number;
    hash: string;
  };
  fairnessCheck: FairnessCheck;
  systemA: {
    metrics: AggregateMetrics;
    results: EvaluationCaseResult[];
  };
  systemB: {
    metrics: AggregateMetrics;
    results: EvaluationCaseResult[];
  };
  failureBreakdown: {
    systemA: Record<string, number>;
    systemB: Record<string, number>;
  };
}

export interface AppConfig {
  minEvidenceThreshold: number;
  targetAgeRangeNote: string;
  maxMessageLength: number;
}

export interface PublicHealthStatus {
  status: 'ok';
  service: string;
  version: string;
  runtime: string;
  knowledgeBaseCount: number;
  approvedSourcesCount: number;
  minEvidenceThreshold: number;
  maxMessageLength: number;
  timestamp: string;
}

export interface AuthStatus {
  envConfigured: boolean;
  claimed: boolean;
  authenticated: boolean;
  mode: 'env_passcode' | 'claimed_password' | 'unclaimed';
}
