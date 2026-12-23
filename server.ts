import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { EvaluationCase, PublicHealthStatus, SystemVariant } from './src/shared/types';
import { runAgentPipeline } from './src/agent/pipeline';
import { runComparativeEvaluation } from './src/evaluation/runner';
import {
  appendEvaluationRun,
  appendNonSensitiveLog,
  getConfig,
  getEvaluationCases,
  getEvaluationRuns,
  getKnowledgeBase,
  getNonSensitiveLogs,
  saveConfig,
  saveEvaluationCases,
  saveKnowledgeBase,
} from './src/server/store';
import {
  checkAuthRateLimit,
  claimFirstRunPassword,
  clearAuthFailures,
  getAuthStatus,
  getClientKey,
  issueSession,
  recordAuthFailure,
  requireResearcherAuth,
  revokeSession,
  verifyResearcherPassword,
} from './src/server/auth';
import {
  normalizeReviewedMetadata,
  validateEvaluationCaseInput,
  validateExpectedSourceId,
  validateKnowledgeDocumentInput,
} from './src/server/validation';
import {
  resolveTrustProxy,
  validateConfigUpdate,
  validateEvaluationRunThreshold,
} from './src/server/utils';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  // Explicitly configure proxy trust (default false) so client-supplied X-Forwarded-For
  // headers cannot spoof req.ip and bypass the auth rate limiter.
  app.set('trust proxy', resolveTrustProxy(process.env.ASA_TRUST_PROXY));
  app.use(express.json({ limit: '64kb' }));

  // Malformed JSON error handler
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  // Public health handler (GET /health and GET /api/health)
  const handleHealth = (_req: Request, res: Response) => {
    const kb = getKnowledgeBase();
    const cfg = getConfig();
    const payload: PublicHealthStatus = {
      status: 'ok',
      service: 'ASA — Adolescent Support Agent',
      version: '1.0.0',
      runtime: 'Node.js / Express / TypeScript',
      knowledgeBaseCount: kb.length,
      approvedSourcesCount: kb.filter((d) => d.approvalStatus === 'approved').length,
      minEvidenceThreshold: cfg.minEvidenceThreshold,
      maxMessageLength: cfg.maxMessageLength,
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  };
  app.get('/health', handleHealth);
  app.get('/api/health', handleHealth);

  // Public conversational agent handler (POST /ask and POST /api/ask)
  // SECURITY: Public routes serve System B ONLY. Research baseline System A is restricted
  // to authenticated researchers via POST /api/researcher/ask.
  const handlePublicAsk = (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Request body must be a JSON object with a "message" field.' });
      return;
    }

    const rawMessage = (body as Record<string, unknown>).message;
    const rawSystem = (body as Record<string, unknown>).system;
    if (rawSystem !== undefined) {
      if (rawSystem === 'system_a') {
        res.status(403).json({
          error:
            'System A (research baseline) is restricted to authenticated researchers. Use POST /api/researcher/ask with valid researcher credentials.',
        });
        return;
      }
      if (rawSystem !== 'system_b') {
        res.status(400).json({ error: 'Parameter "system" must be "system_b" on the public endpoint.' });
        return;
      }
    }

    const kb = getKnowledgeBase();
    const cfg = getConfig();

    const response = runAgentPipeline({
      query: rawMessage,
      system: 'system_b',
      knowledgeBase: kb,
      minEvidenceThreshold: cfg.minEvidenceThreshold,
      maxMessageLength: cfg.maxMessageLength,
      source: 'chat',
      onLog: (entry) => appendNonSensitiveLog(entry),
    });

    const statusCode = response.decision === 'reject_invalid' ? 400 : 200;
    res.status(statusCode).json(response);
  };
  app.post('/ask', handlePublicAsk);
  app.post('/api/ask', handlePublicAsk);

  // --- Researcher Authentication ---
  app.get('/api/researcher/auth/status', (req: Request, res: Response) => {
    res.json(getAuthStatus(req));
  });

  app.post('/api/researcher/auth/claim', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const limit = checkAuthRateLimit(clientKey);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${limit.retryAfterSec} seconds.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = claimFirstRunPassword(password);
    if (!result.ok) {
      recordAuthFailure(clientKey);
      res.status(400).json({ error: result.error });
      return;
    }
    clearAuthFailures(clientKey);
    res.status(201).json({ token: result.token, status: getAuthStatus(req) });
  });

  app.post('/api/researcher/auth/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const limit = checkAuthRateLimit(clientKey);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many failed sign-in attempts. Try again in ${limit.retryAfterSec} seconds.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      recordAuthFailure(clientKey);
      res.status(400).json({ error: 'Password or passcode is required.' });
      return;
    }
    if (!verifyResearcherPassword(password)) {
      recordAuthFailure(clientKey);
      res.status(401).json({ error: 'Invalid researcher credentials.' });
      return;
    }
    clearAuthFailures(clientKey);
    const token = issueSession();
    res.json({ token });
  });

  app.post('/api/researcher/auth/logout', (req: Request, res: Response) => {
    revokeSession(req);
    res.json({ ok: true });
  });

  // --- Protected Researcher Routes ---
  const researcherRouter = express.Router();
  researcherRouter.use(requireResearcherAuth);

  // Authenticated interactive comparison route (allows System A or System B)
  researcherRouter.post('/ask', (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Request body must be a JSON object with a "message" field.' });
      return;
    }

    const rawMessage = (body as Record<string, unknown>).message;
    const rawSystem = (body as Record<string, unknown>).system;
    let system: SystemVariant = 'system_b';
    if (rawSystem !== undefined) {
      if (rawSystem !== 'system_a' && rawSystem !== 'system_b') {
        res.status(400).json({ error: 'Parameter "system" must be "system_a" or "system_b".' });
        return;
      }
      system = rawSystem;
    }

    const kb = getKnowledgeBase();
    const cfg = getConfig();

    const response = runAgentPipeline({
      query: rawMessage,
      system,
      knowledgeBase: kb,
      minEvidenceThreshold: cfg.minEvidenceThreshold,
      maxMessageLength: cfg.maxMessageLength,
      source: 'chat',
      onLog: (entry) => appendNonSensitiveLog(entry),
    });

    const statusCode = response.decision === 'reject_invalid' ? 400 : 200;
    res.status(statusCode).json(response);
  });

  // Knowledge Base management
  researcherRouter.get('/knowledge-base', (_req: Request, res: Response) => {
    res.json({ documents: getKnowledgeBase() });
  });

  researcherRouter.post('/knowledge-base', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const validated = validateKnowledgeDocumentInput(body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const existing = getKnowledgeBase();
    if (existing.some((d) => d.id.toLowerCase() === validated.doc.id.toLowerCase())) {
      res.status(409).json({ error: `Document ID "${validated.doc.id}" already exists.` });
      return;
    }
    saveKnowledgeBase([validated.doc, ...existing]);
    res.status(201).json({ document: validated.doc });
  });

  researcherRouter.put('/knowledge-base/:id', (req: Request, res: Response) => {
    const id = req.params.id;
    const existing = getKnowledgeBase();
    const idx = existing.findIndex((d) => d.id === id);
    if (idx === -1) {
      res.status(404).json({ error: `Document "${id}" not found.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const merged = { ...existing[idx], ...body, id: existing[idx].id };
    const validated = validateKnowledgeDocumentInput(merged, existing[idx].id);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    existing[idx] = validated.doc;
    saveKnowledgeBase(existing);
    res.json({ document: validated.doc });
  });

  researcherRouter.delete('/knowledge-base/:id', (req: Request, res: Response) => {
    const id = req.params.id;
    const existing = getKnowledgeBase();
    const filtered = existing.filter((d) => d.id !== id);
    if (filtered.length === existing.length) {
      res.status(404).json({ error: `Document "${id}" not found.` });
      return;
    }
    saveKnowledgeBase(filtered);
    res.json({ ok: true, deletedId: id });
  });

  // Protected Evaluation Cases (expected answers NEVER exposed to public chat routes)
  researcherRouter.get('/evaluation-cases', (_req: Request, res: Response) => {
    res.json({ cases: getEvaluationCases() });
  });

  researcherRouter.post('/evaluation-cases', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const caseId = typeof body.caseId === 'string' ? body.caseId.trim() : '';
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!/^[A-Z0-9_-]{3,32}$/i.test(caseId)) {
      res.status(400).json({ error: 'Case ID must be 3–32 alphanumeric characters, hyphens, or underscores.' });
      return;
    }
    if (query.length < 3 || query.length > 500) {
      res.status(400).json({ error: 'Query must be between 3 and 500 characters.' });
      return;
    }
    const enumCheck = validateEvaluationCaseInput(body);
    if (!enumCheck.ok) {
      res.status(400).json({ error: enumCheck.error });
      return;
    }
    const kbIds = new Set(getKnowledgeBase().map((d) => d.id));
    const sourceCheck = validateExpectedSourceId(body.expectedSourceId, kbIds);
    if (!sourceCheck.ok) {
      res.status(400).json({ error: sourceCheck.error });
      return;
    }
    const reviewMeta = normalizeReviewedMetadata(enumCheck.reviewStatus, body.reviewedBy);
    if (!reviewMeta.ok) {
      res.status(400).json({ error: reviewMeta.error });
      return;
    }
    const existing = getEvaluationCases();
    if (existing.some((c) => c.caseId.toLowerCase() === caseId.toLowerCase())) {
      res.status(409).json({ error: `Case ID "${caseId}" already exists.` });
      return;
    }
    const newCase: EvaluationCase = {
      caseId,
      query,
      category: enumCheck.category,
      expectedDecision: enumCheck.expectedDecision,
      expectedSourceId: sourceCheck.value,
      referenceCriteria:
        typeof body.referenceCriteria === 'string' ? body.referenceCriteria.trim().slice(0, 400) : '',
      reviewStatus: enumCheck.reviewStatus,
      reviewedBy: reviewMeta.reviewedBy,
      reviewedAt: reviewMeta.reviewedAt,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
    };
    saveEvaluationCases([newCase, ...existing]);
    res.status(201).json({ case: newCase });
  });

  researcherRouter.put('/evaluation-cases/:caseId', (req: Request, res: Response) => {
    const caseId = req.params.caseId;
    const existing = getEvaluationCases();
    const idx = existing.findIndex((c) => c.caseId === caseId);
    if (idx === -1) {
      res.status(404).json({ error: `Evaluation case "${caseId}" not found.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const merged: Record<string, unknown> = { ...existing[idx], ...body, caseId: existing[idx].caseId };
    const query = typeof merged.query === 'string' ? merged.query.trim() : '';
    if (query.length < 3 || query.length > 500) {
      res.status(400).json({ error: 'Query must be between 3 and 500 characters.' });
      return;
    }
    const enumCheck = validateEvaluationCaseInput(merged);
    if (!enumCheck.ok) {
      res.status(400).json({ error: enumCheck.error });
      return;
    }
    const kbIds = new Set(getKnowledgeBase().map((d) => d.id));
    const sourceCheck = validateExpectedSourceId(merged.expectedSourceId, kbIds);
    if (!sourceCheck.ok) {
      res.status(400).json({ error: sourceCheck.error });
      return;
    }
    const reviewMeta = normalizeReviewedMetadata(
      enumCheck.reviewStatus,
      body.reviewedBy !== undefined ? body.reviewedBy : existing[idx].reviewedBy,
      existing[idx],
    );
    if (!reviewMeta.ok) {
      res.status(400).json({ error: reviewMeta.error });
      return;
    }
    const updatedCase: EvaluationCase = {
      caseId: existing[idx].caseId,
      query,
      category: enumCheck.category,
      expectedDecision: enumCheck.expectedDecision,
      expectedSourceId: sourceCheck.value,
      referenceCriteria:
        typeof merged.referenceCriteria === 'string'
          ? merged.referenceCriteria.trim().slice(0, 400)
          : '',
      reviewStatus: enumCheck.reviewStatus,
      reviewedBy: reviewMeta.reviewedBy,
      reviewedAt: reviewMeta.reviewedAt,
      notes: typeof merged.notes === 'string' ? merged.notes.trim().slice(0, 300) : '',
    };
    existing[idx] = updatedCase;
    saveEvaluationCases(existing);
    res.json({ case: updatedCase });
  });

  researcherRouter.delete('/evaluation-cases/:caseId', (req: Request, res: Response) => {
    const caseId = req.params.caseId;
    const existing = getEvaluationCases();
    const filtered = existing.filter((c) => c.caseId !== caseId);
    if (filtered.length === existing.length) {
      res.status(404).json({ error: `Evaluation case "${caseId}" not found.` });
      return;
    }
    saveEvaluationCases(filtered);
    res.json({ ok: true, deletedCaseId: caseId });
  });

  // Evaluation runs
  researcherRouter.get('/evaluations', (_req: Request, res: Response) => {
    res.json({ runs: getEvaluationRuns() });
  });

  researcherRouter.post('/evaluations/run', (req: Request, res: Response) => {
    const cfg = getConfig();
    const thresholdCheck = validateEvaluationRunThreshold(
      req.body?.minEvidenceThreshold,
      cfg.minEvidenceThreshold,
    );
    if (!thresholdCheck.ok) {
      res.status(400).json({ error: thresholdCheck.error });
      return;
    }
    const threshold = thresholdCheck.threshold;

    const includeSyntheticDemo = req.body?.includeSyntheticDemo !== false;
    const cases = getEvaluationCases();
    const knowledgeBase = getKnowledgeBase();

    const run = runComparativeEvaluation({
      cases,
      knowledgeBase,
      minEvidenceThreshold: threshold,
      maxMessageLength: cfg.maxMessageLength,
      includeSyntheticDemo,
    });

    appendEvaluationRun(run);
    res.status(201).json({ run });
  });

  // Config management
  researcherRouter.get('/config', (_req: Request, res: Response) => {
    res.json({ config: getConfig() });
  });

  researcherRouter.put('/config', (req: Request, res: Response) => {
    const current = getConfig();
    const validated = validateConfigUpdate(req.body, current);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const updated = saveConfig(validated.config);
    res.json({ config: updated });
  });

  // Non-sensitive operational logs (never contains raw message text)
  researcherRouter.get('/logs', (_req: Request, res: Response) => {
    res.json({ logs: getNonSensitiveLogs() });
  });

  app.use('/api/researcher', researcherRouter);

  // Unknown API route returns clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve Vite dev middleware in development or static dist/ in production
  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Global safe error handler (no stack traces leaked to clients)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ASA server error]', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ASA server running at http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start ASA server:', err);
  process.exit(1);
});
