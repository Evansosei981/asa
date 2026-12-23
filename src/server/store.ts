import fs from 'node:fs';
import path from 'node:path';
import type {
  AppConfig,
  EvaluationCase,
  EvaluationRunRecord,
  KnowledgeDocument,
  NonSensitiveLogEntry,
} from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');

function resolveDataFile(filename: string): string {
  const safeName = path.basename(filename);
  const fullPath = path.resolve(DATA_DIR, safeName);
  if (!fullPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data file path.');
  }
  return fullPath;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonFile<T>(filename: string, fallback: T): T {
  ensureDataDir();
  const filePath = resolveDataFile(filename);
  if (!fs.existsSync(filePath)) return fallback;
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw) as T;
}

function writeJsonFile<T>(filename: string, data: T): void {
  ensureDataDir();
  const filePath = resolveDataFile(filename);
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

const DEFAULT_CONFIG: AppConfig = {
  minEvidenceThreshold: Number(process.env.ASA_MIN_EVIDENCE_THRESHOLD ?? 0.45),
  targetAgeRangeNote: 'Follows approved team project documentation (confirm exact age range with DCIT 313 Team 1 protocol before deployment).',
  maxMessageLength: 1000,
};

export function getConfig(): AppConfig {
  const loaded = readJsonFile<Partial<AppConfig>>('config.json', {});
  const envThreshold = process.env.ASA_MIN_EVIDENCE_THRESHOLD;
  const parsedEnv = envThreshold !== undefined && envThreshold !== '' ? Number(envThreshold) : NaN;
  const threshold = Number.isFinite(loaded.minEvidenceThreshold)
    ? (loaded.minEvidenceThreshold as number)
    : Number.isFinite(parsedEnv)
      ? parsedEnv
      : DEFAULT_CONFIG.minEvidenceThreshold;

  return {
    minEvidenceThreshold: Math.min(1, Math.max(0.05, Number(threshold.toFixed(2)))),
    targetAgeRangeNote:
      typeof loaded.targetAgeRangeNote === 'string' && loaded.targetAgeRangeNote.trim()
        ? loaded.targetAgeRangeNote
        : DEFAULT_CONFIG.targetAgeRangeNote,
    maxMessageLength:
      typeof loaded.maxMessageLength === 'number' && loaded.maxMessageLength >= 100
        ? Math.min(2000, Math.floor(loaded.maxMessageLength))
        : DEFAULT_CONFIG.maxMessageLength,
  };
}

export function saveConfig(next: AppConfig): AppConfig {
  writeJsonFile('config.json', next);
  return next;
}

export function getKnowledgeBase(): KnowledgeDocument[] {
  return readJsonFile<KnowledgeDocument[]>('knowledge_base.json', []);
}

export function saveKnowledgeBase(docs: KnowledgeDocument[]): KnowledgeDocument[] {
  writeJsonFile('knowledge_base.json', docs);
  return docs;
}

export function getEvaluationCases(): EvaluationCase[] {
  return readJsonFile<EvaluationCase[]>('evaluation_cases.json', []);
}

export function saveEvaluationCases(cases: EvaluationCase[]): EvaluationCase[] {
  writeJsonFile('evaluation_cases.json', cases);
  return cases;
}

export function getEvaluationRuns(): EvaluationRunRecord[] {
  return readJsonFile<EvaluationRunRecord[]>('evaluation_runs.json', []);
}

export function appendEvaluationRun(run: EvaluationRunRecord): EvaluationRunRecord {
  const existing = getEvaluationRuns();
  const next = [run, ...existing].slice(0, 25);
  writeJsonFile('evaluation_runs.json', next);
  return run;
}

export function getNonSensitiveLogs(): NonSensitiveLogEntry[] {
  return readJsonFile<NonSensitiveLogEntry[]>('non_sensitive_logs.json', []);
}

export function appendNonSensitiveLog(entry: NonSensitiveLogEntry): void {
  const existing = getNonSensitiveLogs();
  const next = [entry, ...existing].slice(0, 200);
  writeJsonFile('non_sensitive_logs.json', next);
}

export interface StoredAuthRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

export function getStoredResearcherAuth(): StoredAuthRecord | null {
  return readJsonFile<StoredAuthRecord | null>('researcher_auth.json', null);
}

export function saveStoredResearcherAuth(record: StoredAuthRecord): void {
  writeJsonFile('researcher_auth.json', record);
}
