import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { csvEscapeCell } from '../shared/csv';
import {
  resolveTrustProxy,
  validateConfigUpdate,
  validateEvaluationRunThreshold,
} from './utils';
import {
  normalizeReviewedMetadata,
  validateExpectedSourceId,
} from './validation';
import {
  checkAuthRateLimit,
  getClientKey,
  MAX_AUTH_FAILURES,
  recordAuthFailure,
  clearAuthFailures,
  resetRateLimitsForTest,
  safeEqualConstantTime,
} from './auth';
import type { AppConfig } from '../shared/types';

const DEFAULT_CFG: AppConfig = {
  minEvidenceThreshold: 0.45,
  targetAgeRangeNote: 'Approved team documentation note.',
  maxMessageLength: 1000,
};

test('CSV formula-injection neutralization prefixes all 7 dangerous starts and quotes RFC 4180 cells', () => {
  assert.equal(csvEscapeCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  assert.equal(csvEscapeCell('+1+1'), "'+1+1");
  assert.equal(csvEscapeCell('-2+3'), "'-2+3");
  assert.equal(csvEscapeCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(csvEscapeCell('\t=1+1'), "'\t=1+1");
  assert.equal(csvEscapeCell('\r=CMD'), `"\'\r=CMD"`);
  assert.equal(csvEscapeCell('\n=CMD|calc'), `"\'\n=CMD|calc"`);
  assert.equal(csvEscapeCell('plain, value'), '"plain, value"');
  assert.equal(csvEscapeCell('he said "hi"'), '"he said ""hi"""');
  assert.equal(csvEscapeCell(null), '');
  assert.equal(csvEscapeCell(0.45), '0.45');
});

test('validateConfigUpdate rejects non-numeric, NaN, empty, and out-of-range config values', () => {
  for (const badLen of ['abc', '', NaN, Infinity, 50, 2500, null, {}]) {
    const res = validateConfigUpdate({ maxMessageLength: badLen }, DEFAULT_CFG);
    assert.equal(res.ok, false, `Expected failure for maxMessageLength=${String(badLen)}`);
  }

  for (const badThresh of ['xyz', '', NaN, 0, 0.01, 1.5, null]) {
    const res = validateConfigUpdate({ minEvidenceThreshold: badThresh }, DEFAULT_CFG);
    assert.equal(res.ok, false, `Expected failure for minEvidenceThreshold=${String(badThresh)}`);
  }

  const good = validateConfigUpdate(
    { maxMessageLength: '1200', minEvidenceThreshold: 0.55, targetAgeRangeNote: '  Updated note  ' },
    DEFAULT_CFG,
  );
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.config.maxMessageLength, 1200);
    assert.equal(good.config.minEvidenceThreshold, 0.55);
    assert.equal(good.config.targetAgeRangeNote, 'Updated note');
  }
});

test('safeEqualConstantTime validates equality safely across differing lengths', () => {
  assert.equal(safeEqualConstantTime('correct-passcode', 'correct-passcode'), true);
  assert.equal(safeEqualConstantTime('short', 'much-longer-secret-passcode'), false);
  assert.equal(safeEqualConstantTime('', 'nonempty'), false);
});

test('Auth rate limiter blocks after MAX_AUTH_FAILURES and clears cleanly', () => {
  resetRateLimitsForTest();
  const key = '203.0.113.10';
  const baseTime = 1_700_000_000_000;

  for (let i = 0; i < MAX_AUTH_FAILURES; i++) {
    assert.equal(checkAuthRateLimit(key, baseTime + i * 1000).allowed, true);
    recordAuthFailure(key, baseTime + i * 1000);
  }

  const blocked = checkAuthRateLimit(key, baseTime + 10_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);

  // Separate client IP is unaffected
  assert.equal(checkAuthRateLimit('203.0.113.11', baseTime + 10_000).allowed, true);

  // Clearing failures resets allowance
  clearAuthFailures(key);
  assert.equal(checkAuthRateLimit(key, baseTime + 10_000).allowed, true);

  // Window expiry resets allowance
  for (let i = 0; i < MAX_AUTH_FAILURES; i++) {
    recordAuthFailure(key, baseTime);
  }
  assert.equal(checkAuthRateLimit(key, baseTime + 15 * 60 * 1000 + 1).allowed, true);
});

test('resolveTrustProxy defaults safely to false and parses explicit proxy settings', () => {
  assert.equal(resolveTrustProxy(undefined), false);
  assert.equal(resolveTrustProxy(''), false);
  assert.equal(resolveTrustProxy('false'), false);
  assert.equal(resolveTrustProxy('0'), false);
  assert.equal(resolveTrustProxy('1'), 1);
  assert.equal(resolveTrustProxy('2'), 2);
  assert.equal(resolveTrustProxy('true'), true);
  assert.equal(resolveTrustProxy('loopback'), 'loopback');
  assert.deepEqual(resolveTrustProxy('10.0.0.1, 10.0.0.2'), ['10.0.0.1', '10.0.0.2']);
});

test('Spoofed X-Forwarded-For headers cannot bypass auth rate limiter when trust proxy is false', async () => {
  resetRateLimitsForTest();
  const app = express();
  app.set('trust proxy', resolveTrustProxy('false'));
  app.post('/login', (req, res) => {
    const key = getClientKey(req);
    const limit = checkAuthRateLimit(key);
    if (!limit.allowed) {
      res.status(429).json({ error: 'Rate limited', clientKey: key });
      return;
    }
    recordAuthFailure(key);
    res.status(401).json({ error: 'Invalid credentials', clientKey: key });
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}/login`;

    for (let i = 1; i <= MAX_AUTH_FAILURES; i++) {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'X-Forwarded-For': `198.51.100.${i}` },
      });
      assert.equal(resp.status, 401);
      const body = (await resp.json()) as { clientKey: string };
      assert.equal(body.clientKey.includes(`198.51.100.${i}`), false);
    }

    const blocked = await fetch(url, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '203.0.113.250' },
    });
    assert.equal(blocked.status, 429);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    resetRateLimitsForTest();
  }
});

test('trust proxy hop count 1 uses right-most proxy hop rather than spoofed left-most X-Forwarded-For', async () => {
  const app = express();
  app.set('trust proxy', resolveTrustProxy('1'));
  app.get('/whoami', (req, res) => {
    res.json({ clientKey: getClientKey(req) });
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const resp = await fetch(`http://127.0.0.1:${address.port}/whoami`, {
      headers: { 'X-Forwarded-For': '198.51.100.99, 203.0.113.42' },
    });
    const body = (await resp.json()) as { clientKey: string };
    assert.equal(body.clientKey, '203.0.113.42');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('validateEvaluationRunThreshold strictly rejects booleans, strings, NaN, Infinity, and out-of-range values', () => {
  const fallback = validateEvaluationRunThreshold(undefined, 0.45);
  assert.deepEqual(fallback, { ok: true, threshold: 0.45 });

  const valid = validateEvaluationRunThreshold(0.55, 0.45);
  assert.deepEqual(valid, { ok: true, threshold: 0.55 });

  for (const invalid of [true, false, '0.5', 'abc', null, {}, [], NaN, Infinity, -Infinity, -0.1, 0.01, 1.01]) {
    const res = validateEvaluationRunThreshold(invalid, 0.45);
    assert.equal(res.ok, false, `Expected rejection for threshold=${String(invalid)}`);
  }
});

test('validateExpectedSourceId checks format, length, and knowledge-base membership', () => {
  const kbIds = new Set(['ASA-KB-001', 'ASA-KB-002']);
  assert.deepEqual(validateExpectedSourceId(undefined, kbIds), { ok: true, value: null });
  assert.deepEqual(validateExpectedSourceId(null, kbIds), { ok: true, value: null });
  assert.deepEqual(validateExpectedSourceId('   ', kbIds), { ok: true, value: null });
  assert.deepEqual(validateExpectedSourceId('ASA-KB-001', kbIds), { ok: true, value: 'ASA-KB-001' });

  for (const bad of ['NON-EXISTENT', 'A'.repeat(41), 'bad id!', 123, {}]) {
    const res = validateExpectedSourceId(bad, kbIds);
    assert.equal(res.ok, false, `Expected rejection for expectedSourceId=${String(bad)}`);
  }
});

test('normalizeReviewedMetadata records and clears reviewedBy/reviewedAt appropriately', () => {
  const fixedNow = '2026-12-23T18:00:00.000Z';

  const promoted = normalizeReviewedMetadata('reviewed', undefined, undefined, fixedNow);
  assert.deepEqual(promoted, {
    ok: true,
    reviewedBy: 'authenticated_researcher',
    reviewedAt: fixedNow,
  });

  const custom = normalizeReviewedMetadata('reviewed', '  Dr. Mensah  ', undefined, fixedNow);
  assert.deepEqual(custom, {
    ok: true,
    reviewedBy: 'Dr. Mensah',
    reviewedAt: fixedNow,
  });

  const kept = normalizeReviewedMetadata(
    'reviewed',
    undefined,
    { reviewStatus: 'reviewed', reviewedBy: 'Reviewer A', reviewedAt: '2026-11-01T10:00:00.000Z' },
    fixedNow,
  );
  assert.deepEqual(kept, {
    ok: true,
    reviewedBy: 'Reviewer A',
    reviewedAt: '2026-11-01T10:00:00.000Z',
  });

  const demoted = normalizeReviewedMetadata(
    'synthetic_demo',
    'Someone',
    { reviewStatus: 'reviewed', reviewedBy: 'Reviewer A', reviewedAt: fixedNow },
    fixedNow,
  );
  assert.deepEqual(demoted, { ok: true, reviewedBy: null, reviewedAt: null });

  assert.equal(normalizeReviewedMetadata('reviewed', 'x'.repeat(121), undefined, fixedNow).ok, false);
  assert.equal(normalizeReviewedMetadata('reviewed', 42, undefined, fixedNow).ok, false);
});

