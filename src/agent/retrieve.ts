import type { KnowledgeDocument, RetrievalCandidate } from '../shared/types';
import { tokenizeText } from './observe';

function buildSnippet(content: string, matchedTerms: string[]): string {
  const sentences = content
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length === 0) return content.slice(0, 220);

  if (matchedTerms.length === 0) return sentences.slice(0, 2).join(' ');

  const scored = sentences.map((sentence, idx) => {
    const tokens = new Set(tokenizeText(sentence));
    let hits = 0;
    for (const term of matchedTerms) {
      if (tokens.has(term)) hits += 1;
    }
    return { sentence, hits, idx };
  });

  scored.sort((a, b) => b.hits - a.hits || a.idx - b.idx);
  const chosen = scored.slice(0, 2).sort((a, b) => a.idx - b.idx);
  return chosen.map((c) => c.sentence).join(' ');
}

/**
 * Shared keyword-matching retrieval algorithm used IDENTICALLY by System A and System B.
 * Experimental constraint: never branch on system variant or approvalStatus here.
 */
export function retrieveCandidates(
  query: string,
  documents: KnowledgeDocument[],
  topK = 5,
): RetrievalCandidate[] {
  const queryTokens = Array.from(new Set(tokenizeText(query)));
  if (queryTokens.length === 0 || documents.length === 0) {
    return [];
  }

  const candidates: RetrievalCandidate[] = [];

  for (const doc of documents) {
    const titleTokens = new Set(tokenizeText(doc.title));
    const keywordTokens = new Set(doc.keywords.flatMap((k) => tokenizeText(k)));
    const contentTokens = tokenizeText(doc.content);
    const contentSet = new Set(contentTokens);
    const topicTokens = new Set(tokenizeText(doc.topic.replace(/_/g, ' ')));

    const matchedTerms: string[] = [];
    let titleKeywordHits = 0;
    let contentOccurrences = 0;

    for (const qTerm of queryTokens) {
      const inTitle = titleTokens.has(qTerm);
      const inKeywords = keywordTokens.has(qTerm);
      const inTopic = topicTokens.has(qTerm);
      const inContent = contentSet.has(qTerm);

      if (inTitle || inKeywords || inTopic || inContent) {
        matchedTerms.push(qTerm);
      }
      if (inTitle || inKeywords) {
        titleKeywordHits += 1;
      } else if (inTopic) {
        titleKeywordHits += 0.5;
      }
      if (inContent) {
        for (const ct of contentTokens) {
          if (ct === qTerm) contentOccurrences += 1;
        }
      }
    }

    if (matchedTerms.length === 0) continue;

    // 1. Query term coverage: how much of the user's question is grounded in this document
    const coverage = matchedTerms.length / queryTokens.length;
    // 2. Title & keyword precision bonus
    const tkBonus = Math.min(1, titleKeywordHits / Math.max(1, queryTokens.length));
    // 3. Light term-frequency density signal capped at 1.0
    const tfDensity = Math.min(1, contentOccurrences / Math.max(3, queryTokens.length * 2));

    const rawScore = 0.65 * coverage + 0.25 * tkBonus + 0.1 * tfDensity;
    const score = Number(Math.min(1, rawScore).toFixed(4));

    candidates.push({
      docId: doc.id,
      title: doc.title,
      sourceOrganization: doc.sourceOrganization,
      sourceReference: doc.sourceReference,
      topic: doc.topic,
      approvalStatus: doc.approvalStatus,
      verificationLabel: doc.verificationLabel,
      isSyntheticDemo: doc.isSyntheticDemo,
      score,
      matchedTerms,
      snippet: buildSnippet(doc.content, matchedTerms),
      content: doc.content,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.docId.localeCompare(b.docId);
  });

  return candidates.slice(0, topK);
}
