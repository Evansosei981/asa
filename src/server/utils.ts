import type { AppConfig } from '../shared/types';
export { csvEscapeCell } from '../shared/csv';

/**
 * Parses ASA_TRUST_PROXY into an explicit Express `trust proxy` setting.
 * Defaults to `false` so client-supplied X-Forwarded-For headers are ignored
 * unless the deployment explicitly configures a trusted proxy hop or subnet.
 */
export function resolveTrustProxy(raw?: string): boolean | number | string | string[] {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'false' || trimmed === '0') return false;
  if (trimmed.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    return Number.isSafeInteger(hops) && hops > 0 ? hops : false;
  }
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return trimmed;
}

/**
 * Strictly validates the optional `minEvidenceThreshold` body field for
 * POST /api/researcher/evaluations/run.
 * Rejects booleans, strings, null, objects, NaN, Infinity, and out-of-range numbers.
 */
export function validateEvaluationRunThreshold(
  raw: unknown,
  fallback: number,
): { ok: true; threshold: number } | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, threshold: fallback };
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0.05 || raw > 1) {
    return {
      ok: false,
      error: 'minEvidenceThreshold must be a finite number between 0.05 and 1.0.',
    };
  }
  return { ok: true, threshold: Number(raw.toFixed(2)) };
}

export function validateConfigUpdate(
  body: unknown,
  current: AppConfig,
): { ok: true; config: AppConfig } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Configuration body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;

  let minEvidenceThreshold = current.minEvidenceThreshold;
  if (record.minEvidenceThreshold !== undefined) {
    if (
      typeof record.minEvidenceThreshold !== 'number' &&
      typeof record.minEvidenceThreshold !== 'string'
    ) {
      return { ok: false, error: 'minEvidenceThreshold must be a number between 0.05 and 1.0.' };
    }
    const rawStr =
      typeof record.minEvidenceThreshold === 'string'
        ? record.minEvidenceThreshold.trim()
        : String(record.minEvidenceThreshold);
    if (!rawStr) {
      return { ok: false, error: 'minEvidenceThreshold must be a number between 0.05 and 1.0.' };
    }
    const parsed = Number(rawStr);
    if (!Number.isFinite(parsed) || parsed < 0.05 || parsed > 1) {
      return { ok: false, error: 'minEvidenceThreshold must be a number between 0.05 and 1.0.' };
    }
    minEvidenceThreshold = Number(parsed.toFixed(2));
  }

  let maxMessageLength = current.maxMessageLength;
  if (record.maxMessageLength !== undefined) {
    if (
      typeof record.maxMessageLength !== 'number' &&
      typeof record.maxMessageLength !== 'string'
    ) {
      return { ok: false, error: 'maxMessageLength must be a finite integer between 100 and 2000.' };
    }
    const rawStr =
      typeof record.maxMessageLength === 'string'
        ? record.maxMessageLength.trim()
        : String(record.maxMessageLength);
    if (!rawStr) {
      return { ok: false, error: 'maxMessageLength must be a finite integer between 100 and 2000.' };
    }
    const parsed = Number(rawStr);
    if (!Number.isFinite(parsed) || parsed < 100 || parsed > 2000) {
      return { ok: false, error: 'maxMessageLength must be a finite integer between 100 and 2000.' };
    }
    maxMessageLength = Math.floor(parsed);
  }

  let targetAgeRangeNote = current.targetAgeRangeNote;
  if (record.targetAgeRangeNote !== undefined) {
    if (typeof record.targetAgeRangeNote !== 'string') {
      return { ok: false, error: 'targetAgeRangeNote must be a text string.' };
    }
    const trimmed = record.targetAgeRangeNote.trim();
    if (!trimmed) {
      return { ok: false, error: 'targetAgeRangeNote cannot be empty.' };
    }
    targetAgeRangeNote = trimmed.slice(0, 300);
  }

  return {
    ok: true,
    config: {
      minEvidenceThreshold,
      maxMessageLength,
      targetAgeRangeNote,
    },
  };
}
