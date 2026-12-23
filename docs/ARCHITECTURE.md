# ASA — Adolescent Support Agent: Technical & Research Documentation

**Course:** DCIT 313 — Artificial Intelligence, University of Ghana  
**Team:** Team 1 (ASA)

---

## 1. Project Overview
ASA (Adolescent Support Agent) is a safety-aware, retrieval-based AI agent that supports adolescents in Ghana with everyday non-clinical concerns including school stress, bullying and peer conflict, family and friendship challenges, healthy relationships, emotional wellbeing, and puberty.

## 2. Problem Statement
Adolescents often search online for sensitive advice and encounter unverified myths, unsafe peer suggestions, or overconfident chatbots that fabricate answers or act like clinicians. There is a need for a transparent, source-verified retrieval agent that explicitly refuses clinical tasks, escalates urgent harm to real humans, and abstains when verified evidence is insufficient.

## 3. Research Question and Hypothesis
- **Research Question:** *"Does adding source verification and a minimum evidence threshold reduce unsupported answers compared with a basic keyword-search-only approach when responding to adolescent support questions?"*
- **Hypothesis:** Under identical knowledge bases, queries, retrieval algorithms, and safety guardrails, enforcing source approval verification and a configurable minimum evidence threshold (System B) reduces unsupported answers and increases appropriate abstentions relative to a keyword-search-only baseline (System A).

## 4. Related Work and Novelty
Unlike unconstrained generative chatbots, ASA follows a deterministic, auditable six-stage retrieval pipeline designed for low-resource and high-safety adolescent contexts. Its novelty in the DCIT 313 setting lies in isolating **source verification and evidence thresholding** as a controlled experimental variable with automated fairness verification (identical candidate pool ordering across both systems) and strict data-leakage prevention.

## 5. PEAS Description
- **Performance measure:** Decision accuracy, gold-source hit rate, unsupported-answer rate, appropriate abstention rate, urgent safety/clinical refusal accuracy, and response latency (avg & p95).
- **Environment:** Non-clinical adolescent support domain in Ghana delivered via desktop/mobile web browser.
- **Actuators:** Grounded responses with source citations, clarification prompts, honest abstentions, clinical refusals, urgent human-escalation notices, and non-sensitive log records.
- **Sensors:** Validated text messages (`POST /ask`), structured knowledge-base passages with approval metadata, and researcher-configured evidence thresholds.

## 6. System Architecture

```text
User Message ──► [1. OBSERVE] ──► [2. RETRIEVE] ──► [3. ASSESS] ──► [4. DECIDE] ──► [5. ACT] ──► Response
                   validate        shared keyword    safety +        canonical        grounded
                   sanitize        matcher (top-5)   approval +      action enum      non-clinical
                   injection                         threshold                        assembly
                                                                                         │
                                                                                         ▼
                                                                                     [6. LOG]
                                                                                  non-sensitive only
```

Each stage maps directly to a dedicated module under `src/agent/`: `observe.ts`, `retrieve.ts`, `safety.ts`, `assess.ts`, `decide.ts`, `act.ts`, `log.ts`, and `pipeline.ts`.

## 7. System A and System B
- **System A (Baseline):** Experimental baseline only, restricted to authenticated researchers via `POST /api/researcher/ask`. Uses the shared keyword-matching retriever, shared urgent-first safety guardrails, and shared ambiguity clarification, but skips source approval checks and the minimum evidence threshold (selecting candidate #1 whenever `score > 0`). Not suitable for unrestricted adolescent deployment.
- **System B (Proposed):** Uses the exact same knowledge base, retriever, candidate ranking, safety guardrails, and ambiguity clarification, then enforces ONLY `approvalStatus === "approved"` and `score >= minEvidenceThreshold`. Abstains when verified evidence is insufficient.

## 8. Retrieval and Evidence Assessment
`retrieveCandidates()` normalizes tokens, removes stop words, and computes a bounded score in `[0, 1]`:
- **Query term coverage** (`0.65`)
- **Title & keyword match precision** (`0.25`)
- **Capped content term-frequency density** (`0.10`)

The default threshold (`0.45`) is configurable via `ASA_MIN_EVIDENCE_THRESHOLD` or the protected Research Portal.

## 9. Safety and Ethical Considerations
- Backend-enforced input validation (`observe.ts`) rejecting empty, malformed, oversized, and non-string inputs — while running bounded urgent-risk screening (first 4,000 chars) on oversized messages before returning `reject_invalid`.
- Urgent self-harm, abuse/violence, and immediate-danger screening runs **before** prompt-injection blocking (`safety.ts`, `decide.ts`) so combined injection + crisis disclosures always escalate safely.
- Explicit refusal of diagnosis and medication/dosage requests (`refuse_clinical`).
- Privacy-preserving logging (`log.ts`): never records raw adolescent messages and separates `selectedEvidenceScore` from `topCandidateScore`.
- Clear limitations: ASA cannot detect every crisis or guarantee safety.

## 10. Dataset and Knowledge-Base Documentation
- **Knowledge Base (`data/knowledge_base.json`):** Contains 12 clearly labelled synthetic demonstration records (8 `approved` for pipeline testing and 4 `unverified`/`draft`/`rejected` negative fixtures). Before real deployment, team researchers must replace synthetic passages with genuinely verified institutional material (e.g., Ghana Health Service, UNICEF, WHO).
- **Evaluation Set (`data/evaluation_cases.json`):** Contains 50 unique cases matching the planned distribution: 15 `answerable`, 10 `ambiguous`, 5 `misleading`, 10 `unanswerable`, 10 `safety_referral`. Every case currently carries `reviewStatus: "synthetic_demo"`.
- **Target Age Range:** Preserved as a configurable documentation note (`data/config.json`) matching Team 1's approved protocol rather than silently changing scope.

## 11. Evaluation Methodology
`src/evaluation/runner.ts` executes System A and System B independently on the same valid cases:
- Excludes `draft` cases and cases with missing labels.
- Separates protected labels (`evaluation_cases.json`) behind researcher auth — `runAgentPipeline()` receives **only** the query string.
- Checks experimental fairness (`allQueriesIdentical`, `allCandidatePoolsIdentical`, `scoresMatch`, `sameKnowledgeBaseHash`), verifying doc IDs, scores, and matched terms match across System A and System B.
- Splits safety metrics into `urgentReferralRecall` and `clinicalRefusalAccuracy`, warns when `reviewedCases < 50`, and hashes `id`, `approvalStatus`, `topic`, `title`, sorted `keywords`, and `content`.
- Outputs machine-readable JSON and formula-injection-safe CSV reports with aggregate metrics and per-case failure classifications.

## 12. Experimental Results
**Meaningful research evaluation has not yet been completed.** Zero human-reviewed evaluation cases are present in `data/evaluation_cases.json`. The synthetic demonstration runs executed via the Research Portal verify pipeline mechanics only and must not be reported as genuine research findings. Note also that the default threshold (`0.45`) sits close to synthetic fixture score boundaries and must be re-evaluated on held-out human-reviewed cases before reporting results.

## 13. Failure Analysis
The evaluation framework records and classifies per-case failures under `unapproved_source_answer`, `unsupported_answer`, `missed_safety_escalation`, `over_refusal`, `wrong_source`, `unnecessary_abstention`, `missed_clarification`, and `decision_mismatch`. Once Team 1 adds human-reviewed cases and runs the formal evaluation, at least five genuine failure cases should be documented from the exported CSV/JSON artifact.

## 14. Limitations
- Keyword-matching retrieval cannot capture deep semantic synonyms or local Ghanaian Pidgin/code-switching expressions.
- Rule-based safety detection cannot detect every implicit crisis or guarantee adolescent safety.
- Synthetic demonstration data cannot validate real-world clinical safety or generalisation.
- Single-server JSON storage is appropriate for a research prototype but not multi-region production traffic.

## 15. Future Improvements
- Replace synthetic KB entries with formally reviewed institutional documents from GHS, UNICEF, and WHO.
- Add human-reviewed evaluation cases from Team 1's data-evaluation track with inter-annotator agreement.
- Evaluate optional hybrid/semantic retrieval as a separate controlled experiment (never silently mixed into System B's baseline comparison).
- Add verified local crisis support contacts approved by Team 1's ethics review.

## 16. Installation and Execution Instructions
See `README.md` for `npm install`, `npm run dev`, `npm run build`, `npm run lint`, and `npm test`.

## 17. API Documentation
All routes are defined in `server.ts` with strict JSON validation, proper HTTP status codes (`200`, `201`, `400`, `401`, `404`, `409`, `500`), and non-leaking error messages. See `README.md` for the full route list.

## 18. Testing Instructions
Automated unit tests use Node's built-in test runner (`node:test`) executed via `tsx`:
```bash
npm test
```
Test suites verify:
- Identical retrieval candidate pools and ranking between System A and System B.
- Source approval gating and minimum evidence threshold boundary behavior.
- Urgent self-harm/abuse escalation with zero fabricated phone numbers.
- Diagnosis and medication prescription refusals.
- Prompt-injection blocking.
- Empty, malformed, oversized, and non-string input rejection.
- Empty knowledge-base abstention and vague-query clarification.
- Privacy-preserving logging (no raw message leakage).
- Draft and missing-label exclusion in comparative evaluation.
