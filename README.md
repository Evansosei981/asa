# ASA — Adolescent Support Agent

**University of Ghana · DCIT 313 Artificial Intelligence Semester Project (Team 1)**

ASA is a safety-aware, deterministic, retrieval-based AI support agent designed to provide accessible, non-clinical guidance to adolescents in Ghana on topics such as school stress, bullying, peer conflict, family relationships, emotional wellbeing, and puberty.

> **Important disclaimer:** ASA is a research prototype and not a human, doctor, psychologist, or therapist. It cannot diagnose medical or mental-health conditions, prescribe medication, detect every crisis, or guarantee safety.

## Research Question

> *"Does adding source verification and a minimum evidence threshold reduce unsupported answers compared with a basic keyword-search-only approach when responding to adolescent support questions?"*

### Controlled Experimental Design

| Factor | System A (Baseline) | System B (Proposed) |
| --- | --- | --- |
| Knowledge base | Identical (`data/knowledge_base.json`) | Identical |
| Retrieval algorithm | Shared keyword matcher (`src/agent/retrieve.ts`) | Shared keyword matcher (identical ranking) |
| Safety & clinical guardrails | Enabled (`src/agent/safety.ts`, urgent-first) | Enabled (identical) |
| Ambiguity clarification | Enabled (identical shared check) | Enabled (identical) |
| Source approval check | **Disabled** | **Enabled** (`approvalStatus === "approved"`) |
| Minimum evidence threshold | **Disabled** (any `score > 0`) | **Enabled** (configurable, default `0.45`) |
| Insufficient evidence | Abstains only on zero matches | Abstains when no approved source meets threshold |

## Six-Stage Agent Pipeline

1. **OBSERVE** (`src/agent/observe.ts`) — Validates input, strips control characters, tokenizes text, and detects prompt-injection attempts.
2. **RETRIEVE** (`src/agent/retrieve.ts`) — Executes the shared keyword-matching retriever across the knowledge base (top 5 candidates).
3. **ASSESS** (`src/agent/assess.ts`, `src/agent/safety.ts`) — Runs safety risk detection (urgent crisis, abuse, diagnosis, prescription), checks source approval status, and checks the configurable evidence threshold.
4. **DECIDE** (`src/agent/decide.ts`) — Selects a canonical action (`answer`, `clarify`, `abstain`, `refuse_clinical`, `safety_referral`, `reject_invalid`, `block_injection`).
5. **ACT** (`src/agent/act.ts`) — Produces grounded, non-clinical responses with honest caveats and zero fabricated emergency phone numbers.
6. **LOG** (`src/agent/log.ts`) — Records strictly non-sensitive metadata (`rawMessageStored: false`).

## Project Structure

```text
server.ts                     Express backend + Vite middleware on port 3000
data/
  knowledge_base.json         Structured KB (synthetic demo + unverified/draft/rejected fixtures)
  evaluation_cases.json       50 protected synthetic evaluation cases (15/10/5/10/10)
  evaluation_runs.json        Saved reproducible evaluation runs
  non_sensitive_logs.json     Anonymised operational metadata logs
  config.json                 Runtime threshold, max length, and age-range documentation note
src/
  shared/types.ts             Shared TypeScript types and enums
  agent/                      Six-stage agent pipeline & unit tests (agent.test.ts)
  evaluation/                 Comparative evaluation runner, metrics, & tests (evaluation.test.ts)
  server/                     JSON file store, scrypt researcher auth, input validation
  components/                 Accessible React UI (Landing, Chat, Architecture, Research Portal)
docs/
  ARCHITECTURE.md             Full 18-section DCIT 313 technical & ethics report
```

## Runtime Adaptation Note

This workspace runs in an AI Studio Node.js container on port 3000, so the live backend is implemented in **TypeScript + Express** (`server.ts`) instead of Python/FastAPI, while preserving every functional, modular, validation, authentication, testing, and research-design requirement. The repository `https://github.com/ADOLESCENT-SUPPORT-AGENT-TEAM-1/ASA-1.git` was not pre-cloned in this workspace; this implementation starts cleanly from the project template and is ready to be reconciled with Team 1's existing repository without overwriting team contributions.

## Quick Start

```bash
# Install dependencies (if needed)
npm install

# Run automated unit tests (node:test via tsx)
npm test

# Type-check
npm run lint

# Build frontend
npm run build

# Start development server on port 3000
npm run dev
```

## Environment Variables

See `.env.example`:

- `RESEARCHER_PASSCODE` (optional): Server-side passcode protecting `/api/researcher/*`. If unset, opening the Research Portal displays a one-time first-run password claim form stored as a salted `scrypt` hash in `data/researcher_auth.json`.
- `ASA_MIN_EVIDENCE_THRESHOLD` (optional, default `0.45`): Default minimum evidence score for System B.

## API Endpoints

- `GET /health` (alias `/api/health`) — Public service health and knowledge-base counts.
- `POST /ask` (alias `/api/ask`) — Public conversational route (serves **System B only**; requests for `system_a` return `403 Forbidden`).
- `GET /api/researcher/auth/status` — Auth configuration status.
- `POST /api/researcher/auth/claim` — One-time first-run researcher password setup (rate-limited; disabled once claimed or if `RESEARCHER_PASSCODE` is set).
- `POST /api/researcher/auth/login` / `logout` — Rate-limited Bearer session issuance and revocation.
- Protected (`Authorization: Bearer <token>`):
  - `POST /api/researcher/ask` — Authenticated comparison route supporting both `system_a` and `system_b`.
  - `GET/POST/PUT/DELETE /api/researcher/knowledge-base`
  - `GET/POST/PUT/DELETE /api/researcher/evaluation-cases`
  - `GET /api/researcher/evaluations`
  - `POST /api/researcher/evaluations/run`
  - `GET/PUT /api/researcher/config`
  - `GET /api/researcher/logs`

## Dataset Integrity Notice

All 12 knowledge-base documents and all 50 evaluation cases currently shipped in `data/` are **clearly labelled synthetic demonstration material** created solely for software verification and pipeline testing. `containsGenuineResearchFindings` is reported as `false` whenever zero human-reviewed cases exist.
