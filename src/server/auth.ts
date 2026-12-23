import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AuthStatus } from '../shared/types';
import { getStoredResearcherAuth, saveStoredResearcherAuth } from './store';

interface SessionInfo {
  token: string;
  createdAt: number;
  expiresAt: number;
}

export const MAX_AUTH_FAILURES = 5;
export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const activeSessions = new Map<string, SessionInfo>();
const authFailureBuckets = new Map<string, number[]>();

function getEnvPasscode(): string | null {
  const val = process.env.RESEARCHER_PASSCODE;
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  return null;
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

/**
 * Compares two strings in constant time by SHA-256 hashing both sides first so
 * neither value's length leaks through timing or early return.
 */
export function safeEqualConstantTime(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getClientKey(req: Request): string {
  // Rely strictly on Express req.ip, governed by explicit `trust proxy` configuration.
  // Never trust arbitrary client-supplied X-Forwarded-For headers directly.
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function checkAuthRateLimit(
  clientKey: string,
  now = Date.now(),
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const cutoff = now - AUTH_RATE_LIMIT_WINDOW_MS;
  const recent = (authFailureBuckets.get(clientKey) ?? []).filter((ts) => ts > cutoff);
  authFailureBuckets.set(clientKey, recent);

  if (recent.length >= MAX_AUTH_FAILURES) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + AUTH_RATE_LIMIT_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: MAX_AUTH_FAILURES - recent.length,
  };
}

export function recordAuthFailure(clientKey: string, now = Date.now()): void {
  const cutoff = now - AUTH_RATE_LIMIT_WINDOW_MS;
  const recent = (authFailureBuckets.get(clientKey) ?? []).filter((ts) => ts > cutoff);
  recent.push(now);
  authFailureBuckets.set(clientKey, recent);
}

export function clearAuthFailures(clientKey: string): void {
  authFailureBuckets.delete(clientKey);
}

export function resetRateLimitsForTest(): void {
  authFailureBuckets.clear();
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, info] of activeSessions.entries()) {
    if (info.expiresAt <= now) {
      activeSessions.delete(token);
    }
  }
}

export function isValidSession(req: Request): boolean {
  pruneExpiredSessions();
  const token = extractBearerToken(req);
  if (!token) return false;
  const session = activeSessions.get(token);
  return Boolean(session && session.expiresAt > Date.now());
}

export function issueSession(): string {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  activeSessions.set(token, {
    token,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function revokeSession(req: Request): void {
  const token = extractBearerToken(req);
  if (token) {
    activeSessions.delete(token);
  }
}

export function getAuthStatus(req: Request): AuthStatus {
  const envConfigured = getEnvPasscode() !== null;
  const stored = getStoredResearcherAuth();
  const claimed = stored !== null;
  const mode = envConfigured ? 'env_passcode' : claimed ? 'claimed_password' : 'unclaimed';
  return {
    envConfigured,
    claimed,
    authenticated: isValidSession(req),
    mode,
  };
}

export function claimFirstRunPassword(
  password: string,
): { ok: true; token: string } | { ok: false; error: string } {
  if (getEnvPasscode() !== null) {
    return {
      ok: false,
      error: 'A server-side RESEARCHER_PASSCODE is already configured. Please sign in with that passcode.',
    };
  }
  if (getStoredResearcherAuth() !== null) {
    return {
      ok: false,
      error: 'Researcher access has already been claimed. Please sign in with your password.',
    };
  }
  if (password.length < 8) {
    return {
      ok: false,
      error: 'Please choose a researcher password with at least 8 characters.',
    };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  saveStoredResearcherAuth({
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  });
  return { ok: true, token: issueSession() };
}

export function verifyResearcherPassword(password: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass !== null) {
    return safeEqualConstantTime(password, envPass);
  }
  const stored = getStoredResearcherAuth();
  if (!stored) return false;
  const computed = hashPassword(password, stored.salt);
  return safeEqualConstantTime(computed, stored.hash);
}

export function requireResearcherAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isValidSession(req)) {
    res.status(401).json({ error: 'Researcher authentication required.' });
    return;
  }
  next();
}
