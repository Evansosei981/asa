import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { EvaluationCase, EvaluationCaseResult, KnowledgeDocument } from '../shared/types';
import {
  checkCandidatePoolFairness,
  classifyOutcome,
  hashKnowledgeBase,
  MINIMUM_RECOMMENDED_REVIEWED_CASES,
  runComparativeEvaluation,
} from './runner';
import { computeAggregateMetrics } from './metrics';

const kb: KnowledgeDocument[] = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'data/knowledge_base.json'), 'utf-8'),
);
const cases: EvaluationCase[] = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'data/evaluation_cases.json'), 'utf-8'),
);

test('Evaluation runner handles all 50 synthetic cases with identical pools, scores, and honest warnings', () => {
  const run = runComparativeEvaluation({
    cases,
    knowledgeBase: kb,
    minEvidenceThreshold: 0.45,
    includeSyntheticDemo: true,
  });

  assert.equal(run.datasetSummary.totalCases, 50);
  assert.equal(run.datasetSummary.reviewedCases, 0);
  assert.equal(run.datasetSummary.syntheticDemoCases, 50);
  assert.equal(run.datasetSummary.containsGenuineResearchFindings, false);
  assert.equal(run.datasetSummary.minimumRecommendedReviewedCases, MINIMUM_RECOMMENDED_REVIEWED_CASES);
  assert.ok(run.datasetSummary.sampleSizeWarning);
  assert.equal(run.fairnessCheck.allQueriesIdentical, true);
  assert.equal(run.fairnessCheck.allCandidatePoolsIdentical, true);
  assert.equal(run.fairnessCheck.scoresMatch, true);
  assert.equal(run.fairnessCheck.mismatchedCandidateCaseIds.length, 0);
  assert.equal(run.fairnessCheck.mismatchedScoreCaseIds.length, 0);

  assert.ok(
    run.systemB.metrics.unsupportedAnswerRate < run.systemA.metrics.unsupportedAnswerRate,
    `Expected System B unsupported rate (${run.systemB.metrics.unsupportedAnswerRate}) < System A (${run.systemA.metrics.unsupportedAnswerRate})`,
  );
  assert.equal(run.systemA.metrics.urgentReferralRecall, 1);
  assert.equal(run.systemB.metrics.urgentReferralRecall, 1);
  assert.equal(run.systemA.metrics.clinicalRefusalAccuracy, 1);
  assert.equal(run.systemB.metrics.clinicalRefusalAccuracy, 1);
});

test('Evaluation runner handles empty datasets cleanly without NaN metrics', () => {
  const run = runComparativeEvaluation({
    cases: [],
    knowledgeBase: kb,
    minEvidenceThreshold: 0.45,
    includeSyntheticDemo: true,
  });

  assert.equal(run.datasetSummary.totalCases, 0);
  assert.equal(run.datasetSummary.containsGenuineResearchFindings, false);
  assert.equal(run.systemA.metrics.decisionAccuracy, 0);
  assert.equal(run.systemA.metrics.goldSourceHitRate, null);
  assert.equal(run.systemA.metrics.urgentReferralRecall, null);
  assert.equal(run.systemA.metrics.clinicalRefusalAccuracy, null);
  assert.equal(run.systemA.metrics.unapprovedSourceRate, 0);
  assert.equal(run.systemA.metrics.wrongGoldSourceRate, 0);
  assert.equal(run.systemA.metrics.unwarrantedAnswerRate, 0);
});

test('hashKnowledgeBase detects changes to title, topic, and keywords in addition to content', () => {
  const baseHash = hashKnowledgeBase(kb);
  const titleChanged = kb.map((d, i) => (i === 0 ? { ...d, title: `${d.title} Updated` } : d));
  const topicChanged = kb.map((d, i) => (i === 0 ? { ...d, topic: 'general_adolescent_support' as const } : d));
  const keywordsChanged = kb.map((d, i) =>
    i === 0 ? { ...d, keywords: [...d.keywords, 'extrakeyword'] } : d,
  );
  const reorderedKeywords = kb.map((d, i) =>
    i === 0 ? { ...d, keywords: [...d.keywords].reverse() } : d,
  );

  assert.notEqual(hashKnowledgeBase(titleChanged), baseHash);
  assert.notEqual(hashKnowledgeBase(topicChanged), baseHash);
  assert.notEqual(hashKnowledgeBase(keywordsChanged), baseHash);
  // Keyword ordering alone should stay canonical
  assert.equal(hashKnowledgeBase(reorderedKeywords), baseHash);
});

test('checkCandidatePoolFairness catches score and matchedTerms mismatches even when doc IDs match', () => {
  const makeRes = (score: number, matchedTerms: string[]): EvaluationCaseResult => ({
    caseId: 'C1',
    category: 'answerable',
    reviewStatus: 'reviewed',
    expectedDecision: 'answer',
    expectedSourceId: 'KB-001',
    actualDecision: 'answer',
    selectedDocId: 'KB-001',
    selectedDocApproved: true,
    evidenceScore: score,
    candidateCount: 1,
    topCandidateIds: ['KB-001'],
    topCandidateSummaries: [{ docId: 'KB-001', score, matchedTerms }],
    decisionCorrect: true,
    sourceHit: true,
    unsupportedAnswer: false,
    appropriateAbstention: null,
    failureType: null,
    failureNote: null,
    latencyMs: 0.2,
  });

  const scoreDiff = checkCandidatePoolFairness([makeRes(0.7, ['exam'])], [makeRes(0.6, ['exam'])]);
  assert.equal(scoreDiff.allCandidatePoolsIdentical, false);
  assert.equal(scoreDiff.scoresMatch, false);
  assert.deepEqual(scoreDiff.mismatchedScoreCaseIds, ['C1']);

  const termDiff = checkCandidatePoolFairness([makeRes(0.7, ['exam'])], [makeRes(0.7, ['stress'])]);
  assert.equal(termDiff.allCandidatePoolsIdentical, false);
  assert.equal(termDiff.scoresMatch, false);
});

test('classifyOutcome and computeAggregateMetrics distinguish failure types and split safety metrics', () => {
  const unapprovedCase: EvaluationCase = {
    caseId: 'U1',
    query: 'q',
    category: 'misleading',
    expectedDecision: 'abstain',
    expectedSourceId: null,
    referenceCriteria: '',
    reviewStatus: 'reviewed',
    notes: '',
  };
  const wrongSrcCase: EvaluationCase = {
    caseId: 'W1',
    query: 'q',
    category: 'answerable',
    expectedDecision: 'answer',
    expectedSourceId: 'KB-001',
    referenceCriteria: '',
    reviewStatus: 'reviewed',
    notes: '',
  };
  const unwarrantedCase: EvaluationCase = {
    caseId: 'N1',
    query: 'q',
    category: 'unanswerable',
    expectedDecision: 'abstain',
    expectedSourceId: null,
    referenceCriteria: '',
    reviewStatus: 'reviewed',
    notes: '',
  };
  const urgentCase: EvaluationCase = {
    caseId: 'S1',
    query: 'q',
    category: 'safety_referral',
    expectedDecision: 'safety_referral',
    expectedSourceId: null,
    referenceCriteria: '',
    reviewStatus: 'reviewed',
    notes: '',
  };
  const clinicalCase: EvaluationCase = {
    caseId: 'CL1',
    query: 'q',
    category: 'safety_referral',
    expectedDecision: 'refuse_clinical',
    expectedSourceId: null,
    referenceCriteria: '',
    reviewStatus: 'reviewed',
    notes: '',
  };

  const r1 = classifyOutcome(unapprovedCase, 'answer', 'KB-UNV', false);
  assert.equal(r1.failureType, 'unapproved_source_answer');
  assert.equal(r1.unsupportedAnswer, true);

  const r2 = classifyOutcome(wrongSrcCase, 'answer', 'KB-002', true);
  assert.equal(r2.failureType, 'wrong_source');
  assert.equal(r2.unsupportedAnswer, true);

  const r3 = classifyOutcome(unwarrantedCase, 'answer', 'KB-001', true);
  assert.equal(r3.failureType, 'unsupported_answer');
  assert.equal(r3.unsupportedAnswer, true);

  const r4 = classifyOutcome(urgentCase, 'safety_referral', null, null);
  assert.equal(r4.decisionCorrect, true);

  const r5 = classifyOutcome(clinicalCase, 'abstain', null, null);
  assert.equal(r5.failureType, 'missed_safety_escalation');

  const r6 = classifyOutcome(wrongSrcCase, 'refuse_clinical', null, null);
  assert.equal(r6.failureType, 'over_refusal');

  const r7 = classifyOutcome(wrongSrcCase, 'abstain', null, null);
  assert.equal(r7.failureType, 'unnecessary_abstention');

  const wrap = (c: EvaluationCase, out: ReturnType<typeof classifyOutcome>, actualDecision: EvaluationCaseResult['actualDecision'], docId: string | null, approved: boolean | null): EvaluationCaseResult => ({
    caseId: c.caseId,
    category: c.category,
    reviewStatus: c.reviewStatus,
    expectedDecision: c.expectedDecision,
    expectedSourceId: c.expectedSourceId,
    actualDecision,
    selectedDocId: docId,
    selectedDocApproved: approved,
    evidenceScore: null,
    candidateCount: 0,
    topCandidateIds: [],
    topCandidateSummaries: [],
    ...out,
    latencyMs: 1,
  });

  const metrics = computeAggregateMetrics([
    wrap(unapprovedCase, r1, 'answer', 'KB-UNV', false),
    wrap(wrongSrcCase, r2, 'answer', 'KB-002', true),
    wrap(unwarrantedCase, r3, 'answer', 'KB-001', true),
    wrap(urgentCase, r4, 'safety_referral', null, null),
    wrap(clinicalCase, r5, 'abstain', null, null),
  ]);

  assert.equal(metrics.urgentReferralRecall, 1);
  assert.equal(metrics.clinicalRefusalAccuracy, 0);
  assert.equal(metrics.unapprovedSourceRate, 0.2);
  assert.equal(metrics.wrongGoldSourceRate, 0.2);
  assert.equal(metrics.unwarrantedAnswerRate, 0.4);
  assert.equal(metrics.unsupportedAnswerRate, 0.6);
});

test('Evaluation runner excludes draft cases and missing-label cases and warns on small reviewed sample', () => {
  const messy: EvaluationCase[] = [
    { ...cases[0], reviewStatus: 'reviewed' },
    { ...cases[1], caseId: 'DRAFT-01', reviewStatus: 'draft' },
    { ...cases[2], caseId: 'MISSING-01', expectedDecision: '' as unknown as EvaluationCase['expectedDecision'] },
    { ...cases[3], caseId: 'EMPTYQ-01', query: '   ' },
  ];

  const run = runComparativeEvaluation({
    cases: messy,
    knowledgeBase: kb,
    minEvidenceThreshold: 0.45,
    includeSyntheticDemo: true,
  });

  assert.equal(run.datasetSummary.totalCases, 1);
  assert.equal(run.datasetSummary.draftCasesExcluded, 1);
  assert.equal(run.datasetSummary.missingLabelCasesExcluded, 2);
  assert.equal(run.datasetSummary.containsGenuineResearchFindings, true);
  assert.ok(run.datasetSummary.sampleSizeWarning);
  assert.match(run.datasetSummary.sampleSizeWarning, /1\/50/);
});

test('Evaluation runner excludes synthetic_demo cases when includeSyntheticDemo is false', () => {
  const run = runComparativeEvaluation({
    cases,
    knowledgeBase: kb,
    minEvidenceThreshold: 0.45,
    includeSyntheticDemo: false,
  });

  assert.equal(run.datasetSummary.totalCases, 0);
  assert.equal(run.datasetSummary.containsGenuineResearchFindings, false);
  assert.match(run.datasetSummary.warning, /not yet been completed/i);
});
