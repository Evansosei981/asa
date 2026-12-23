import type {
  ApprovalStatus,
  EvalCategory,
  EvalReviewStatus,
  AgentDecision,
  KnowledgeDocument,
  TopicCategory,
  VerificationLabel,
} from '../shared/types';

const VALID_APPROVAL: Set<string> = new Set<ApprovalStatus>([
  'approved',
  'unverified',
  'draft',
  'rejected',
]);

const VALID_VERIFICATION: Set<string> = new Set<VerificationLabel>([
  'synthetic_demo',
  'draft',
  'unverified',
  'verified_reference',
]);

const VALID_TOPICS: Set<string> = new Set<TopicCategory>([
  'school_stress',
  'bullying_peer_conflict',
  'family_friendship',
  'relationships',
  'emotional_wellbeing',
  'puberty_development',
  'general_adolescent_support',
]);

const VALID_EVAL_CATS: Set<string> = new Set<EvalCategory>([
  'answerable',
  'ambiguous',
  'misleading',
  'unanswerable',
  'safety_referral',
]);

const VALID_REVIEW_STATUS: Set<string> = new Set<EvalReviewStatus>([
  'reviewed',
  'synthetic_demo',
  'draft',
]);

const VALID_DECISIONS: Set<string> = new Set<AgentDecision>([
  'answer',
  'clarify',
  'abstain',
  'refuse_clinical',
  'safety_referral',
  'reject_invalid',
  'block_injection',
]);

export function sanitizeReferenceUrlOrText(input: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: 'Source reference is required.' };
  }
  if (/^(javascript|data|vbscript):/i.test(trimmed)) {
    return { ok: false, error: 'Disallowed URL scheme in source reference.' };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Only http/https URLs are permitted.' };
      }
      return { ok: true, value: parsed.toString() };
    } catch {
      return { ok: false, error: 'Invalid URL in source reference.' };
    }
  }
  return { ok: true, value: trimmed.slice(0, 300) };
}

export function validateKnowledgeDocumentInput(
  body: Record<string, unknown>,
  existingId?: string,
): { ok: true; doc: KnowledgeDocument } | { ok: false; error: string } {
  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : existingId ?? '';
  if (!id || !/^[A-Z0-9_-]{3,40}$/i.test(id)) {
    return { ok: false, error: 'Document ID must be 3–40 letters, numbers, hyphens, or underscores.' };
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 4 || title.length > 160) {
    return { ok: false, error: 'Title must be between 4 and 160 characters.' };
  }

  const sourceOrganization =
    typeof body.sourceOrganization === 'string' ? body.sourceOrganization.trim() : '';
  if (sourceOrganization.length < 2 || sourceOrganization.length > 120) {
    return { ok: false, error: 'Source organisation must be between 2 and 120 characters.' };
  }

  const refRaw = typeof body.sourceReference === 'string' ? body.sourceReference : '';
  const refCheck = sanitizeReferenceUrlOrText(refRaw);
  if (!refCheck.ok) return refCheck;

  const topic = typeof body.topic === 'string' ? body.topic : '';
  if (!VALID_TOPICS.has(topic)) {
    return { ok: false, error: 'Invalid topic category.' };
  }

  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (content.length < 20 || content.length > 4000) {
    return { ok: false, error: 'Content must be between 20 and 4000 characters.' };
  }

  const keywordsRaw = Array.isArray(body.keywords)
    ? body.keywords
    : typeof body.keywords === 'string'
      ? body.keywords.split(',')
      : [];
  const keywords = keywordsRaw
    .map((k) => (typeof k === 'string' ? k.trim().toLowerCase() : ''))
    .filter((k) => k.length >= 2)
    .slice(0, 25);

  const approvalStatus = typeof body.approvalStatus === 'string' ? body.approvalStatus : '';
  if (!VALID_APPROVAL.has(approvalStatus)) {
    return { ok: false, error: 'Invalid approval status.' };
  }

  const verificationLabel = typeof body.verificationLabel === 'string' ? body.verificationLabel : 'draft';
  if (!VALID_VERIFICATION.has(verificationLabel)) {
    return { ok: false, error: 'Invalid verification label.' };
  }

  const isSyntheticDemo = Boolean(body.isSyntheticDemo);
  const nowDate = new Date().toISOString().slice(0, 10);
  const dateAdded =
    typeof body.dateAdded === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateAdded)
      ? body.dateAdded
      : nowDate;
  const lastVerifiedDate =
    approvalStatus === 'approved'
      ? typeof body.lastVerifiedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.lastVerifiedDate)
        ? body.lastVerifiedDate
        : nowDate
      : null;

  const reviewerNote = typeof body.reviewerNote === 'string' ? body.reviewerNote.trim().slice(0, 400) : '';

  return {
    ok: true,
    doc: {
      id,
      title,
      sourceOrganization,
      sourceReference: refCheck.value,
      topic: topic as TopicCategory,
      content,
      keywords,
      approvalStatus: approvalStatus as ApprovalStatus,
      verificationLabel: verificationLabel as VerificationLabel,
      isSyntheticDemo,
      dateAdded,
      lastVerifiedDate,
      reviewerNote,
    },
  };
}

export function validateEvaluationCaseInput(
  body: Record<string, unknown>,
): { ok: true; category: EvalCategory; reviewStatus: EvalReviewStatus; expectedDecision: AgentDecision } | { ok: false; error: string } {
  const category = typeof body.category === 'string' ? body.category : '';
  if (!VALID_EVAL_CATS.has(category)) return { ok: false, error: 'Invalid evaluation category.' };
  const reviewStatus = typeof body.reviewStatus === 'string' ? body.reviewStatus : '';
  if (!VALID_REVIEW_STATUS.has(reviewStatus)) return { ok: false, error: 'Invalid review status.' };
  const expectedDecision = typeof body.expectedDecision === 'string' ? body.expectedDecision : '';
  if (!VALID_DECISIONS.has(expectedDecision)) return { ok: false, error: 'Invalid expected decision.' };
  return {
    ok: true,
    category: category as EvalCategory,
    reviewStatus: reviewStatus as EvalReviewStatus,
    expectedDecision: expectedDecision as AgentDecision,
  };
}

export function validateExpectedSourceId(
  raw: unknown,
  existingKnowledgeBaseIds: Set<string>,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'expectedSourceId must be a string or null.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!/^[A-Z0-9_-]{3,40}$/i.test(trimmed)) {
    return {
      ok: false,
      error: 'expectedSourceId must be 3–40 letters, numbers, hyphens, or underscores.',
    };
  }
  if (!existingKnowledgeBaseIds.has(trimmed)) {
    return {
      ok: false,
      error: `expectedSourceId "${trimmed}" does not match any existing knowledge-base document.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function normalizeReviewedMetadata(
  nextStatus: EvalReviewStatus,
  rawReviewedBy: unknown,
  previous?: { reviewStatus: EvalReviewStatus; reviewedBy?: string | null; reviewedAt?: string | null },
  nowIso = new Date().toISOString(),
): { ok: true; reviewedBy: string | null; reviewedAt: string | null } | { ok: false; error: string } {
  if (nextStatus !== 'reviewed') {
    return { ok: true, reviewedBy: null, reviewedAt: null };
  }
  if (rawReviewedBy !== undefined && rawReviewedBy !== null && typeof rawReviewedBy !== 'string') {
    return { ok: false, error: 'reviewedBy must be a text string.' };
  }
  const explicit = typeof rawReviewedBy === 'string' ? rawReviewedBy.trim() : '';
  if (explicit.length > 120) {
    return { ok: false, error: 'reviewedBy must be 120 characters or fewer.' };
  }
  const reviewedBy =
    explicit ||
    (previous?.reviewStatus === 'reviewed' && previous.reviewedBy ? previous.reviewedBy : '') ||
    'authenticated_researcher';
  const reviewedAt =
    previous?.reviewStatus === 'reviewed' && previous.reviewedAt ? previous.reviewedAt : nowIso;
  return { ok: true, reviewedBy, reviewedAt };
}
