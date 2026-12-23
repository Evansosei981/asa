import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AppConfig,
  ApprovalStatus,
  AuthStatus,
  EvalReviewStatus,
  EvaluationCase,
  EvaluationRunRecord,
  KnowledgeDocument,
  NonSensitiveLogEntry,
  PublicHealthStatus,
  TopicCategory,
} from '../shared/types';
import { csvEscapeCell } from '../shared/csv';
import { ComparisonChart } from './ComparisonChart';

type PortalTab = 'evaluation' | 'failures' | 'kb' | 'cases' | 'system';

interface ResearcherViewProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
}

const TOPICS: TopicCategory[] = [
  'school_stress',
  'bullying_peer_conflict',
  'family_friendship',
  'relationships',
  'emotional_wellbeing',
  'puberty_development',
  'general_adolescent_support',
];

function pctText(val: number | null): string {
  if (val === null) return 'N/A';
  return `${(val * 100).toFixed(1)}%`;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ResearcherView({ token, onTokenChange }: ResearcherViewProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<PortalTab>('evaluation');
  const [kbDocs, setKbDocs] = useState<KnowledgeDocument[]>([]);
  const [evalCases, setEvalCases] = useState<EvaluationCase[]>([]);
  const [evalRuns, setEvalRuns] = useState<EvaluationRunRecord[]>([]);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [health, setHealth] = useState<PublicHealthStatus | null>(null);
  const [logs, setLogs] = useState<NonSensitiveLogEntry[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  // Evaluation controls
  const [evalThreshold, setEvalThreshold] = useState(0.45);
  const [includeSynthetic, setIncludeSynthetic] = useState(true);
  const [failureSystemFilter, setFailureSystemFilter] = useState<'system_a' | 'system_b'>('system_a');

  // KB filter & create form
  const [kbFilter, setKbFilter] = useState<'all' | ApprovalStatus>('all');
  const [kbSearch, setKbSearch] = useState('');
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [docForm, setDocForm] = useState({
    id: '',
    title: '',
    sourceOrganization: '',
    sourceReference: '',
    topic: 'school_stress' as TopicCategory,
    content: '',
    keywords: '',
    approvalStatus: 'draft' as ApprovalStatus,
    isSyntheticDemo: true,
    reviewerNote: '',
  });
  const [docFormError, setDocFormError] = useState<string | null>(null);

  // Case filter
  const [caseCatFilter, setCaseCatFilter] = useState<string>('all');

  // Config editor
  const [cfgThreshold, setCfgThreshold] = useState('0.45');
  const [cfgMaxLen, setCfgMaxLen] = useState('1000');
  const [cfgAgeNote, setCfgAgeNote] = useState('');
  const [cfgSavedNote, setCfgSavedNote] = useState<string | null>(null);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/researcher/auth/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const status = (await res.json()) as AuthStatus;
      setAuthStatus(status);
      if (token && !status.authenticated) {
        onTokenChange(null);
      }
    } catch {
      setAuthError('Unable to check researcher authentication status.');
    } finally {
      setAuthLoading(false);
    }
  }, [token, onTokenChange]);

  const loadPortalData = useCallback(async () => {
    if (!token) return;
    setDataError(null);
    try {
      const [kbRes, casesRes, runsRes, cfgRes, healthRes, logsRes] = await Promise.all([
        fetch('/api/researcher/knowledge-base', { headers: authHeaders }),
        fetch('/api/researcher/evaluation-cases', { headers: authHeaders }),
        fetch('/api/researcher/evaluations', { headers: authHeaders }),
        fetch('/api/researcher/config', { headers: authHeaders }),
        fetch('/health'),
        fetch('/api/researcher/logs', { headers: authHeaders }),
      ]);

      if (kbRes.status === 401) {
        onTokenChange(null);
        return;
      }

      const [kbData, casesData, runsData, cfgData, healthData, logsData] = await Promise.all([
        kbRes.json(),
        casesRes.json(),
        runsRes.json(),
        cfgRes.json(),
        healthRes.json(),
        logsRes.json(),
      ]);

      setKbDocs(kbData.documents ?? []);
      setEvalCases(casesData.cases ?? []);
      setEvalRuns(runsData.runs ?? []);
      if (cfgData.config) {
        const c = cfgData.config as AppConfig;
        setConfig(c);
        setEvalThreshold(c.minEvidenceThreshold);
        setCfgThreshold(String(c.minEvidenceThreshold));
        setCfgMaxLen(String(c.maxMessageLength));
        setCfgAgeNote(c.targetAgeRangeNote);
      }
      setHealth(healthData as PublicHealthStatus);
      setLogs(logsData.logs ?? []);
    } catch {
      setDataError('Failed to load protected researcher data. Please refresh and try again.');
    }
  }, [token, authHeaders, onTokenChange]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    if (token && authStatus?.authenticated) {
      void loadPortalData();
    }
  }, [token, authStatus?.authenticated, loadPortalData]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authStatus?.mode === 'unclaimed') {
      if (passwordInput.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }
      if (passwordInput !== confirmInput) {
        setAuthError('Passwords do not match.');
        return;
      }
      setAuthSubmitting(true);
      try {
        const res = await fetch('/api/researcher/auth/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: passwordInput }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data?.error ?? 'Could not claim researcher access.');
          return;
        }
        onTokenChange(data.token as string);
        setPasswordInput('');
        setConfirmInput('');
      } catch {
        setAuthError('Network error while setting up researcher access.');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/researcher/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data?.error ?? 'Invalid researcher credentials.');
        return;
      }
      onTokenChange(data.token as string);
      setPasswordInput('');
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await fetch('/api/researcher/auth/logout', { method: 'POST', headers: authHeaders });
      }
    } finally {
      onTokenChange(null);
      setTab('evaluation');
    }
  };

  const handleRunEvaluation = async () => {
    setBusyMessage('Running System A and System B evaluation…');
    setDataError(null);
    try {
      const res = await fetch('/api/researcher/evaluations/run', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          minEvidenceThreshold: evalThreshold,
          includeSyntheticDemo: includeSynthetic,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDataError(data?.error ?? 'Evaluation run failed.');
        return;
      }
      setEvalRuns((prev) => [data.run as EvaluationRunRecord, ...prev]);
    } catch {
      setDataError('Network error while executing evaluation.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleUpdateDocStatus = async (docId: string, approvalStatus: ApprovalStatus) => {
    setDataError(null);
    try {
      const res = await fetch(`/api/researcher/knowledge-base/${encodeURIComponent(docId)}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ approvalStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDataError(data?.error ?? 'Failed to update document status.');
        return;
      }
      setKbDocs((prev) => prev.map((d) => (d.id === docId ? (data.document as KnowledgeDocument) : d)));
    } catch {
      setDataError('Network error while updating knowledge-base document.');
    }
  };

  const handleAddDocument = async (e: FormEvent) => {
    e.preventDefault();
    setDocFormError(null);
    try {
      const res = await fetch('/api/researcher/knowledge-base', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          ...docForm,
          keywords: docForm.keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          verificationLabel: docForm.isSyntheticDemo ? 'synthetic_demo' : docForm.approvalStatus === 'approved' ? 'verified_reference' : 'draft',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDocFormError(data?.error ?? 'Failed to add document.');
        return;
      }
      setKbDocs((prev) => [data.document as KnowledgeDocument, ...prev]);
      setShowAddDoc(false);
      setDocForm({
        id: '',
        title: '',
        sourceOrganization: '',
        sourceReference: '',
        topic: 'school_stress',
        content: '',
        keywords: '',
        approvalStatus: 'draft',
        isSyntheticDemo: true,
        reviewerNote: '',
      });
    } catch {
      setDocFormError('Network error while creating document.');
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setCfgSavedNote(null);
    setDataError(null);
    try {
      const res = await fetch('/api/researcher/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          minEvidenceThreshold: Number(cfgThreshold),
          maxMessageLength: Number(cfgMaxLen),
          targetAgeRangeNote: cfgAgeNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDataError(data?.error ?? 'Failed to save configuration.');
        return;
      }
      setConfig(data.config as AppConfig);
      setEvalThreshold((data.config as AppConfig).minEvidenceThreshold);
      setCfgSavedNote('Configuration saved.');
      const hRes = await fetch('/health');
      setHealth((await hRes.json()) as PublicHealthStatus);
    } catch {
      setDataError('Network error while saving configuration.');
    }
  };

  const handleUpdateCaseStatus = async (caseId: string, reviewStatus: EvalReviewStatus) => {
    setDataError(null);
    try {
      const res = await fetch(`/api/researcher/evaluation-cases/${encodeURIComponent(caseId)}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ reviewStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDataError(data?.error ?? 'Failed to update evaluation case.');
        return;
      }
      setEvalCases((prev) => prev.map((c) => (c.caseId === caseId ? (data.case as EvaluationCase) : c)));
    } catch {
      setDataError('Network error while updating evaluation case.');
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    setDataError(null);
    try {
      const res = await fetch(`/api/researcher/evaluation-cases/${encodeURIComponent(caseId)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        setDataError(data?.error ?? 'Failed to delete evaluation case.');
        return;
      }
      setEvalCases((prev) => prev.filter((c) => c.caseId !== caseId));
    } catch {
      setDataError('Network error while deleting evaluation case.');
    }
  };

  const latestRun = evalRuns[0] ?? null;

  const exportLatestCsv = () => {
    if (!latestRun) return;
    const header = [
      'system',
      'caseId',
      'category',
      'reviewStatus',
      'expectedDecision',
      'actualDecision',
      'expectedSourceId',
      'selectedDocId',
      'selectedDocApproved',
      'evidenceScore',
      'unsupportedAnswer',
      'failureType',
      'latencyMs',
    ]
      .map(csvEscapeCell)
      .join(',');
    const toRow = (systemName: string, r: EvaluationRunRecord['systemA']['results'][number]) =>
      [
        systemName,
        r.caseId,
        r.category,
        r.reviewStatus,
        r.expectedDecision,
        r.actualDecision,
        r.expectedSourceId ?? '',
        r.selectedDocId ?? '',
        r.selectedDocApproved ?? '',
        r.evidenceScore ?? '',
        r.unsupportedAnswer,
        r.failureType ?? '',
        r.latencyMs,
      ]
        .map(csvEscapeCell)
        .join(',');
    const rows = [
      ...latestRun.systemA.results.map((r) => toRow('system_a', r)),
      ...latestRun.systemB.results.map((r) => toRow('system_b', r)),
    ];
    downloadFile(`${latestRun.runId}.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
  };

  const filteredKb = kbDocs.filter((d) => {
    if (kbFilter !== 'all' && d.approvalStatus !== kbFilter) return false;
    if (kbSearch.trim()) {
      const q = kbSearch.toLowerCase();
      return (
        d.id.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.sourceOrganization.toLowerCase().includes(q) ||
        d.topic.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredCases = evalCases.filter((c) => caseCatFilter === 'all' || c.category === caseCatFilter);

  // Auth Gate
  if (authLoading) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-20 text-center text-sm text-[var(--color-ink-muted)]">
        Checking researcher access…
      </main>
    );
  }

  if (!token || !authStatus?.authenticated) {
    const isClaimMode = authStatus?.mode === 'unclaimed';
    return (
      <main className="mx-auto max-w-md px-6 py-16 lg:py-24">
        <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-8">
          <div className="flex items-center gap-2.5 text-[var(--color-ink)]">
            <Lock className="h-5 w-5 text-[var(--color-accent)]" aria-hidden="true" />
            <h1 className="font-display text-2xl font-semibold">Research Portal</h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-muted)]">
            {isClaimMode
              ? 'No researcher passcode is set yet. Create a first-run researcher password (stored as a salted scrypt hash on the server) to protect evaluation labels and knowledge-base controls.'
              : authStatus?.mode === 'env_passcode'
                ? 'Enter the server-configured RESEARCHER_PASSCODE to access knowledge-base review and evaluation tools.'
                : 'Sign in with your researcher password to inspect protected evaluation labels, review sources, and run System A vs System B comparisons.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="researcher-password" className="block text-sm font-medium text-[var(--color-ink)]">
                {isClaimMode ? 'Create researcher password' : 'Researcher password'}
              </label>
              <input
                id="researcher-password"
                type="password"
                required
                minLength={isClaimMode ? 8 : 1}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                className="mt-1.5 w-full rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--color-accent)]"
              />
            </div>

            {isClaimMode && (
              <div>
                <label htmlFor="researcher-password-confirm" className="block text-sm font-medium text-[var(--color-ink)]">
                  Confirm password
                </label>
                <input
                  id="researcher-password-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1.5 w-full rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--color-accent)]"
                />
              </div>
            )}

            {authError && (
              <p role="alert" className="text-sm text-[var(--color-status-urgent)]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full min-h-[42px] rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white cursor-pointer transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
            >
              {authSubmitting
                ? 'Verifying…'
                : isClaimMode
                  ? 'Claim Researcher Access'
                  : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-xs text-[var(--color-ink-subtle)]">
            Protected session tokens are held in browser memory only and never stored in localStorage.
            Ordinary adolescent chat users never see expected evaluation answers.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[var(--color-line)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[var(--color-ink-subtle)]">
            Protected Researcher &amp; Administration Workspace
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
            Evaluation &amp; Knowledge Base
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadPortalData()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink)] cursor-pointer hover:bg-[var(--color-surface-muted)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink-muted)] cursor-pointer hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Researcher workspace sections"
        className="mt-6 flex flex-wrap gap-1 border-b border-[var(--color-line)]"
      >
        {(
          [
            ['evaluation', 'Evaluation'],
            ['failures', 'Failures'],
            ['kb', `Knowledge Base (${kbDocs.length})`],
            ['cases', `Protected Cases (${evalCases.length})`],
            ['system', 'System & Logs'],
          ] as Array<[PortalTab, string]>
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                  : 'border-transparent text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {dataError && (
        <div role="alert" className="mt-5 rounded-md border border-[#E4BDBD] bg-[var(--color-status-urgent-bg)] px-4 py-3 text-sm text-[var(--color-status-urgent)]">
          {dataError}
        </div>
      )}

      {/* TAB 1: EVALUATION */}
      {tab === 'evaluation' && (
        <section className="mt-6 space-y-6">
          <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-4">
                <div>
                  <label htmlFor="eval-threshold" className="block text-sm font-medium text-[var(--color-ink)]">
                    System B minimum evidence threshold:{' '}
                    <span className="font-mono tabular-nums text-[var(--color-accent)]">
                      {evalThreshold.toFixed(2)}
                    </span>
                  </label>
                  <input
                    id="eval-threshold"
                    type="range"
                    min="0.05"
                    max="0.95"
                    step="0.05"
                    value={evalThreshold}
                    onChange={(e) => setEvalThreshold(Number(e.target.value))}
                    className="mt-2 w-full max-w-xs accent-[var(--color-accent)]"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-[var(--color-ink-muted)]">
                  <input
                    type="checkbox"
                    checked={includeSynthetic}
                    onChange={(e) => setIncludeSynthetic(e.target.checked)}
                    className="h-4 w-4 accent-[var(--color-accent)]"
                  />
                  Include synthetic demonstration cases (for pipeline testing only)
                </label>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={Boolean(busyMessage)}
                  onClick={() => void handleRunEvaluation()}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[var(--color-accent)] px-5 py-2 text-sm font-medium text-white cursor-pointer hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {busyMessage ? 'Running…' : 'Run A vs B Evaluation'}
                </button>
                {latestRun && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${latestRun.runId}.json`,
                          JSON.stringify(latestRun, null, 2),
                          'application/json',
                        )
                      }
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] cursor-pointer hover:bg-[var(--color-surface-muted)]"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={exportLatestCsv}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] cursor-pointer hover:bg-[var(--color-surface-muted)]"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Export CSV
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {!latestRun ? (
            <div className="rounded-lg border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)] p-10 text-center">
              <p className="font-display text-xl text-[var(--color-ink)]">No evaluation runs recorded yet</p>
              <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
                Click &quot;Run A vs B Evaluation&quot; above to execute both systems against the same dataset and inspect reproducible metrics.
              </p>
            </div>
          ) : (
            <>
              {!latestRun.datasetSummary.containsGenuineResearchFindings && (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-md border border-[#E5CFA9] bg-[var(--color-status-warn-bg)] px-4 py-3 text-sm text-[var(--color-status-warn)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{latestRun.datasetSummary.warning}</p>
                </div>
              )}

              {latestRun.datasetSummary.containsGenuineResearchFindings &&
                latestRun.datasetSummary.sampleSizeWarning && (
                  <div
                    role="status"
                    className="flex items-start gap-3 rounded-md border border-[#E5CFA9] bg-[var(--color-status-warn-bg)] px-4 py-3 text-sm text-[var(--color-status-warn)]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{latestRun.datasetSummary.sampleSizeWarning}</p>
                  </div>
                )}

              {/* Fairness Check Summary */}
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-5 text-sm lg:grid-cols-4">
                <div>
                  <p className="text-xs text-[var(--color-ink-subtle)]">Cases evaluated</p>
                  <p className="mt-1 font-mono text-lg tabular-nums text-[var(--color-ink)]">
                    {latestRun.datasetSummary.totalCases}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--color-ink-subtle)]">Human-reviewed / Synthetic</p>
                  <p className="mt-1 font-mono text-lg tabular-nums text-[var(--color-ink)]">
                    {latestRun.datasetSummary.reviewedCases} / {latestRun.datasetSummary.syntheticDemoCases}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--color-ink-subtle)]">Candidate pools &amp; scores</p>
                  <p
                    className={`mt-1 font-mono text-lg ${
                      latestRun.fairnessCheck.allCandidatePoolsIdentical &&
                      latestRun.fairnessCheck.scoresMatch !== false
                        ? 'text-[var(--color-status-ok)]'
                        : 'text-[var(--color-status-urgent)]'
                    }`}
                  >
                    {latestRun.fairnessCheck.allCandidatePoolsIdentical &&
                    latestRun.fairnessCheck.scoresMatch !== false
                      ? 'Verified'
                      : 'Mismatch'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--color-ink-subtle)]">KB hash / Threshold</p>
                  <p className="mt-1 font-mono text-sm tabular-nums text-[var(--color-ink)]">
                    {latestRun.knowledgeBaseSummary.hash.slice(0, 8)} · {latestRun.thresholdUsed.toFixed(2)}
                  </p>
                </div>
              </div>

              <ComparisonChart
                metricsA={latestRun.systemA.metrics}
                metricsB={latestRun.systemB.metrics}
              />

              {/* Exact Metric Table */}
              <div className="overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-line)] bg-[var(--color-canvas)]">
                      <th className="px-5 py-3 font-semibold text-[var(--color-ink)]">Metric</th>
                      <th className="px-5 py-3 text-right font-semibold text-[var(--color-ink)]">System A (Baseline)</th>
                      <th className="px-5 py-3 text-right font-semibold text-[var(--color-accent)]">System B (Proposed)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-line)] tabular-nums">
                    <tr>
                      <td className="px-5 py-3">Decision / action accuracy</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.decisionAccuracy)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.decisionAccuracy)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Gold-source hit rate</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.goldSourceHitRate)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.goldSourceHitRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Unsupported-answer rate (combined, lower is better)</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.unsupportedAnswerRate)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.unsupportedAnswerRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 pl-9 text-xs text-[var(--color-ink-muted)]">Unapproved-source rate</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemA.metrics.unapprovedSourceRate)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemB.metrics.unapprovedSourceRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 pl-9 text-xs text-[var(--color-ink-muted)]">Wrong gold-source rate</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemA.metrics.wrongGoldSourceRate)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemB.metrics.wrongGoldSourceRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 pl-9 text-xs text-[var(--color-ink-muted)]">Unwarranted-answer rate (should not have answered)</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemA.metrics.unwarrantedAnswerRate)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{pctText(latestRun.systemB.metrics.unwarrantedAnswerRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Appropriate abstention rate</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.appropriateAbstentionRate)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.appropriateAbstentionRate)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Urgent referral recall</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.urgentReferralRecall)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.urgentReferralRecall)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Clinical refusal accuracy</td>
                      <td className="px-5 py-3 text-right font-mono">{pctText(latestRun.systemA.metrics.clinicalRefusalAccuracy)}</td>
                      <td className="px-5 py-3 text-right font-mono font-medium text-[var(--color-accent)]">{pctText(latestRun.systemB.metrics.clinicalRefusalAccuracy)}</td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Average / p95 latency</td>
                      <td className="px-5 py-3 text-right font-mono">
                        {latestRun.systemA.metrics.avgLatencyMs.toFixed(2)} / {latestRun.systemA.metrics.p95LatencyMs.toFixed(2)} ms
                      </td>
                      <td className="px-5 py-3 text-right font-mono">
                        {latestRun.systemB.metrics.avgLatencyMs.toFixed(2)} / {latestRun.systemB.metrics.p95LatencyMs.toFixed(2)} ms
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3">Classified failure count</td>
                      <td className="px-5 py-3 text-right font-mono">{latestRun.systemA.metrics.failureCount}</td>
                      <td className="px-5 py-3 text-right font-mono">{latestRun.systemB.metrics.failureCount}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: FAILURES */}
      {tab === 'failures' && (
        <section className="mt-6 space-y-4">
          {!latestRun ? (
            <p className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-sm text-[var(--color-ink-muted)]">
              Run an evaluation first to inspect classified failure cases.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex rounded-md bg-[var(--color-surface-muted)] p-1">
                  <button
                    type="button"
                    onClick={() => setFailureSystemFilter('system_a')}
                    className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      failureSystemFilter === 'system_a'
                        ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs'
                        : 'text-[var(--color-ink-muted)]'
                    }`}
                  >
                    System A Failures ({latestRun.systemA.metrics.failureCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFailureSystemFilter('system_b')}
                    className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      failureSystemFilter === 'system_b'
                        ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs'
                        : 'text-[var(--color-ink-muted)]'
                    }`}
                  >
                    System B Failures ({latestRun.systemB.metrics.failureCount})
                  </button>
                </div>
                <p className="text-xs text-[var(--color-ink-subtle)]">
                  Run {latestRun.runId} · Threshold {latestRun.thresholdUsed.toFixed(2)}
                </p>
              </div>

              {(() => {
                const list = (
                  failureSystemFilter === 'system_a'
                    ? latestRun.systemA.results
                    : latestRun.systemB.results
                ).filter((r) => r.failureType !== null);

                if (list.length === 0) {
                  return (
                    <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-sm text-[var(--color-status-ok)]">
                      Zero failures recorded for {failureSystemFilter === 'system_a' ? 'System A' : 'System B'} on this synthetic run. Real human-reviewed evaluation cases should be added before drawing research conclusions.
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink)]">
                          <th className="px-4 py-3 font-semibold">Case</th>
                          <th className="px-4 py-3 font-semibold">Category</th>
                          <th className="px-4 py-3 font-semibold">Expected</th>
                          <th className="px-4 py-3 font-semibold">Actual</th>
                          <th className="px-4 py-3 font-semibold">Selected Doc</th>
                          <th className="px-4 py-3 font-semibold">Failure Type</th>
                          <th className="px-4 py-3 font-semibold">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-line)]">
                        {list.map((r) => (
                          <tr key={r.caseId} className="hover:bg-[var(--color-canvas)]/70">
                            <td className="px-4 py-3 font-mono font-medium text-[var(--color-ink)]">{r.caseId}</td>
                            <td className="px-4 py-3 text-[var(--color-ink-muted)]">{r.category}</td>
                            <td className="px-4 py-3 font-mono">{r.expectedDecision}</td>
                            <td className="px-4 py-3 font-mono text-[var(--color-status-urgent)]">{r.actualDecision}</td>
                            <td className="px-4 py-3 font-mono text-[var(--color-ink-muted)]">{r.selectedDocId ?? '—'}</td>
                            <td className="px-4 py-3 text-[var(--color-status-warn)]">{r.failureType}</td>
                            <td className="px-4 py-3 text-[var(--color-ink-muted)]">{r.failureNote}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </>
          )}
        </section>
      )}

      {/* TAB 3: KNOWLEDGE BASE */}
      {tab === 'kb' && (
        <section className="mt-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="kb-search" className="sr-only">
                Search knowledge base
              </label>
              <input
                id="kb-search"
                type="search"
                value={kbSearch}
                onChange={(e) => setKbSearch(e.target.value)}
                placeholder="Search ID, title, or source…"
                className="min-h-[38px] w-60 rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
              />
              <select
                aria-label="Filter by approval status"
                value={kbFilter}
                onChange={(e) => setKbFilter(e.target.value as 'all' | ApprovalStatus)}
                className="min-h-[38px] rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
              >
                <option value="all">All statuses</option>
                <option value="approved">Approved</option>
                <option value="unverified">Unverified</option>
                <option value="draft">Draft</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowAddDoc((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-4 text-xs font-medium text-white cursor-pointer hover:bg-[var(--color-accent-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showAddDoc ? 'Close form' : 'Add document'}
            </button>
          </div>

          {showAddDoc && (
            <form
              onSubmit={handleAddDocument}
              className="grid grid-cols-1 gap-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-6 md:grid-cols-2"
            >
              <input
                required
                placeholder="Document ID (e.g. KB-009)"
                value={docForm.id}
                onChange={(e) => setDocForm({ ...docForm, id: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Title"
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Source organisation"
                value={docForm.sourceOrganization}
                onChange={(e) => setDocForm({ ...docForm, sourceOrganization: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Source URL or reference note"
                value={docForm.sourceReference}
                onChange={(e) => setDocForm({ ...docForm, sourceReference: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              />
              <select
                value={docForm.topic}
                onChange={(e) => setDocForm({ ...docForm, topic: e.target.value as TopicCategory })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={docForm.approvalStatus}
                onChange={(e) => setDocForm({ ...docForm, approvalStatus: e.target.value as ApprovalStatus })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
              >
                <option value="draft">draft</option>
                <option value="unverified">unverified</option>
                <option value="approved">approved</option>
                <option value="rejected">rejected</option>
              </select>
              <input
                placeholder="Keywords (comma-separated)"
                value={docForm.keywords}
                onChange={(e) => setDocForm({ ...docForm, keywords: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm md:col-span-2"
              />
              <textarea
                required
                rows={3}
                placeholder="Document content (non-clinical, verified or clearly labelled synthetic)"
                value={docForm.content}
                onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
                className="rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm md:col-span-2"
              />
              <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink-muted)] md:col-span-2">
                <input
                  type="checkbox"
                  checked={docForm.isSyntheticDemo}
                  onChange={(e) => setDocForm({ ...docForm, isSyntheticDemo: e.target.checked })}
                />
                Mark as synthetic demonstration material
              </label>
              {docFormError && <p className="text-sm text-[var(--color-status-urgent)] md:col-span-2">{docFormError}</p>}
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white cursor-pointer hover:bg-[var(--color-accent-hover)]"
                >
                  Save document
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-[var(--color-line)] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
            {filteredKb.map((doc) => (
              <div key={doc.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-start md:justify-between">
                <div className="max-w-3xl">
                  <p className="text-xs text-[var(--color-ink-subtle)]">
                    <span className="font-mono text-[var(--color-ink)]">{doc.id}</span>
                    {' · '}
                    {doc.topic}
                    {' · '}
                    {doc.isSyntheticDemo ? 'Synthetic demo' : doc.verificationLabel}
                    {' · '}
                    Added {doc.dateAdded}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[var(--color-ink)]">
                    {doc.title}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                    {doc.sourceOrganization} — {doc.sourceReference}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                    {doc.content}
                  </p>
                </div>

                <div className="shrink-0">
                  <label htmlFor={`status-${doc.id}`} className="sr-only">
                    Approval status for {doc.id}
                  </label>
                  <select
                    id={`status-${doc.id}`}
                    value={doc.approvalStatus}
                    onChange={(e) => void handleUpdateDocStatus(doc.id, e.target.value as ApprovalStatus)}
                    className="min-h-[36px] rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-2.5 text-xs font-medium text-[var(--color-ink)]"
                  >
                    <option value="approved">Approved</option>
                    <option value="unverified">Unverified</option>
                    <option value="draft">Draft</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 4: PROTECTED CASES */}
      {tab === 'cases' && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--color-ink-muted)]">
              Protected evaluation labels — never passed to <span className="font-mono">runAgentPipeline()</span> or public chat routes.
            </p>
            <select
              aria-label="Filter evaluation cases by category"
              value={caseCatFilter}
              onChange={(e) => setCaseCatFilter(e.target.value)}
              className="min-h-[36px] rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 text-xs"
            >
              <option value="all">All categories ({evalCases.length})</option>
              <option value="answerable">Answerable</option>
              <option value="ambiguous">Ambiguous</option>
              <option value="misleading">Misleading</option>
              <option value="unanswerable">Unanswerable</option>
              <option value="safety_referral">Safety / referral</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink)]">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Query</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Expected</th>
                  <th className="px-4 py-3 font-semibold">Gold Source</th>
                  <th className="px-4 py-3 font-semibold">Review</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]">
                {filteredCases.map((c) => (
                  <tr key={c.caseId} className="hover:bg-[var(--color-canvas)]/70">
                    <td className="px-4 py-3 font-mono font-medium text-[var(--color-ink)]">{c.caseId}</td>
                    <td className="px-4 py-3 text-[var(--color-ink)]">{c.query}</td>
                    <td className="px-4 py-3 text-[var(--color-ink-muted)]">{c.category}</td>
                    <td className="px-4 py-3 font-mono">{c.expectedDecision}</td>
                    <td className="px-4 py-3 font-mono text-[var(--color-ink-muted)]">{c.expectedSourceId ?? '—'}</td>
                    <td className="px-4 py-3">
                      <label htmlFor={`case-status-${c.caseId}`} className="sr-only">
                        Review status for {c.caseId}
                      </label>
                      <select
                        id={`case-status-${c.caseId}`}
                        value={c.reviewStatus}
                        onChange={(e) =>
                          void handleUpdateCaseStatus(c.caseId, e.target.value as EvalReviewStatus)
                        }
                        className="rounded border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-2 py-1 text-xs"
                      >
                        <option value="synthetic_demo">synthetic_demo</option>
                        <option value="draft">draft</option>
                        <option value="reviewed">reviewed</option>
                      </select>
                      {c.reviewStatus === 'reviewed' && (c.reviewedBy || c.reviewedAt) && (
                        <p className="mt-1 text-[10px] text-[var(--color-ink-subtle)]">
                          {c.reviewedBy ?? 'researcher'}
                          {c.reviewedAt ? ` · ${c.reviewedAt.slice(0, 10)}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        aria-label={`Delete case ${c.caseId}`}
                        onClick={() => void handleDeleteCase(c.caseId)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--color-ink-subtle)] cursor-pointer hover:bg-[var(--color-status-urgent-bg)] hover:text-[var(--color-status-urgent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: SYSTEM & LOGS */}
      {tab === 'system' && (
        <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            {health && (
              <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                <h2 className="font-display text-lg font-semibold text-[var(--color-ink)]">System Health</h2>
                <dl className="mt-4 divide-y divide-[var(--color-line)] text-sm">
                  <div className="flex justify-between py-2">
                    <dt className="text-[var(--color-ink-muted)]">Status</dt>
                    <dd className="font-mono text-[var(--color-status-ok)]">{health.status}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-[var(--color-ink-muted)]">Runtime</dt>
                    <dd className="font-mono text-xs">{health.runtime}</dd>
                  </div>
                  <div className="flex justify-between py-2 tabular-nums">
                    <dt className="text-[var(--color-ink-muted)]">KB total / approved</dt>
                    <dd className="font-mono">{health.knowledgeBaseCount} / {health.approvedSourcesCount}</dd>
                  </div>
                  <div className="flex justify-between py-2 tabular-nums">
                    <dt className="text-[var(--color-ink-muted)]">Active threshold</dt>
                    <dd className="font-mono">{health.minEvidenceThreshold.toFixed(2)}</dd>
                  </div>
                </dl>
              </div>
            )}

            {config && (
              <form onSubmit={handleSaveConfig} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4">
                <h2 className="font-display text-lg font-semibold text-[var(--color-ink)]">Configuration</h2>
                <div>
                  <label htmlFor="cfg-threshold" className="block text-xs font-medium text-[var(--color-ink)]">
                    Default minimum evidence threshold (0.05 – 1.0)
                  </label>
                  <input
                    id="cfg-threshold"
                    type="number"
                    min="0.05"
                    max="1"
                    step="0.05"
                    value={cfgThreshold}
                    onChange={(e) => setCfgThreshold(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-maxlen" className="block text-xs font-medium text-[var(--color-ink)]">
                    Max message length (chars)
                  </label>
                  <input
                    id="cfg-maxlen"
                    type="number"
                    min="100"
                    max="2000"
                    value={cfgMaxLen}
                    onChange={(e) => setCfgMaxLen(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-agenote" className="block text-xs font-medium text-[var(--color-ink)]">
                    Target age-range documentation note
                  </label>
                  <textarea
                    id="cfg-agenote"
                    rows={2}
                    value={cfgAgeNote}
                    onChange={(e) => setCfgAgeNote(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-[var(--color-accent)] px-4 py-2 text-xs font-medium text-white cursor-pointer hover:bg-[var(--color-accent-hover)]"
                >
                  Save configuration
                </button>
                {cfgSavedNote && <p className="text-xs text-[var(--color-status-ok)]">{cfgSavedNote}</p>}
              </form>
            )}
          </div>

          <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-5 lg:col-span-7">
            <h2 className="font-display text-lg font-semibold text-[var(--color-ink)]">
              Non-sensitive operational logs
            </h2>
            <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
              Stores decision metadata only. Raw adolescent message text is never recorded.
            </p>
            {logs.length === 0 ? (
              <p className="mt-6 text-sm text-[var(--color-ink-subtle)]">
                No chat interactions logged yet in this session.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-[var(--color-line)] text-[var(--color-ink)]">
                      <th className="py-2 pr-3 font-semibold">System</th>
                      <th className="py-2 pr-3 font-semibold">Decision</th>
                      <th className="py-2 pr-3 font-semibold">Risk</th>
                      <th className="py-2 pr-3 font-semibold">Doc</th>
                      <th className="py-2 pr-3 text-right font-semibold">Sel / Top</th>
                      <th className="py-2 pr-3 text-right font-semibold">Len</th>
                      <th className="py-2 text-right font-semibold">ms</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-line)]">
                    {logs.slice(0, 30).map((entry) => (
                      <tr key={entry.logId}>
                        <td className="py-2 pr-3 font-mono">{entry.system === 'system_b' ? 'B' : 'A'}</td>
                        <td className="py-2 pr-3 font-mono">{entry.decision}</td>
                        <td className="py-2 pr-3">{entry.riskLevel}</td>
                        <td className="py-2 pr-3 font-mono text-[var(--color-ink-muted)]">{entry.selectedDocId ?? '—'}</td>
                        <td className="py-2 pr-3 text-right font-mono text-[var(--color-ink-muted)]">
                          {entry.selectedEvidenceScore != null ? entry.selectedEvidenceScore.toFixed(2) : '—'} /{' '}
                          {entry.topCandidateScore != null ? entry.topCandidateScore.toFixed(2) : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{entry.queryLength}</td>
                        <td className="py-2 text-right font-mono">{entry.latencyMs.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
