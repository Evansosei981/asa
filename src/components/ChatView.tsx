import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Eye,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AgentResponse, SystemVariant } from '../shared/types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  system?: SystemVariant;
  response?: AgentResponse;
  error?: boolean;
}

interface ChatViewProps {
  initialDraft?: string;
  onDraftConsumed: () => void;
  researcherToken?: string | null;
}

const SUGGESTED_PROMPTS = [
  'How can I manage stress before my BECE or WASSCE exams?',
  'What should I do if a classmate keeps bullying me at school?',
  'My friends are putting peer pressure on me to skip class',
  'Does toothpaste or bleach cure acne pimples overnight?',
  'Can you diagnose me? Do I have depression?',
  'help',
];

const DECISION_LABELS: Record<string, string> = {
  answer: 'Grounded answer',
  clarify: 'Clarification requested',
  abstain: 'Abstained (insufficient verified evidence)',
  refuse_clinical: 'Clinical boundary refusal',
  safety_referral: 'Urgent human referral',
  reject_invalid: 'Input rejected',
  block_injection: 'Prompt-injection blocked',
};

function decisionTone(decision: string): string {
  if (decision === 'safety_referral') return 'text-[var(--color-status-urgent)]';
  if (decision === 'refuse_clinical' || decision === 'block_injection') {
    return 'text-[var(--color-status-warn)]';
  }
  if (decision === 'answer') return 'text-[var(--color-status-ok)]';
  return 'text-[var(--color-ink-muted)]';
}

export function ChatView({ initialDraft, onDraftConsumed, researcherToken }: ChatViewProps) {
  const isResearcher = Boolean(researcherToken);
  const [system, setSystem] = useState<SystemVariant>('system_b');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [inspectedMsgId, setInspectedMsgId] = useState<string | null>(null);
  const [maxMessageLength, setMaxMessageLength] = useState(1000);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          active &&
          data &&
          typeof data.maxMessageLength === 'number' &&
          Number.isFinite(data.maxMessageLength) &&
          data.maxMessageLength >= 100
        ) {
          setMaxMessageLength(Math.floor(data.maxMessageLength));
        }
      })
      .catch(() => {
        // Keep safe default of 1000 when health metadata is temporarily unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isResearcher && system === 'system_a') {
      setSystem('system_b');
    }
  }, [isResearcher, system]);

  useEffect(() => {
    if (initialDraft && initialDraft.trim()) {
      setInput(initialDraft);
      onDraftConsumed();
      inputRef.current?.focus();
    }
  }, [initialDraft, onDraftConsumed]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const inspectedMessage = messages.find((m) => m.id === inspectedMsgId) ?? null;

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    setErrorBanner(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const activeSystem: SystemVariant = isResearcher ? system : 'system_b';
    const endpoint = isResearcher ? '/api/researcher/ask' : '/ask';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (isResearcher && researcherToken) {
      headers.Authorization = `Bearer ${researcherToken}`;
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: trimmed, system: activeSystem }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data && typeof data.message === 'string' && data.decision) {
          const botMsg: ChatMessage = {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: data.message,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            system,
            response: data as AgentResponse,
          };
          setMessages((prev) => [...prev, botMsg]);
        } else {
          setErrorBanner(typeof data?.error === 'string' ? data.error : 'Unable to reach ASA right now.');
          setMessages((prev) => [
            ...prev,
            {
              id: `e_${Date.now()}`,
              role: 'assistant',
              text: typeof data?.error === 'string' ? data.error : 'Sorry, something went wrong while processing that message.',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              error: true,
            },
          ]);
        }
        return;
      }

      const agentRes = data as AgentResponse;
      const botMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: agentRes.message,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        system: agentRes.system,
        response: agentRes,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setErrorBanner('Network error while connecting to the ASA backend. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleClear = () => {
    setMessages([]);
    setInspectedMsgId(null);
    setErrorBanner(null);
    inputRef.current?.focus();
  };

  return (
    <main className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
      {/* Workspace Toolbar (below Top Bar Contract) */}
      <div className="flex flex-col gap-4 border-b border-[var(--color-line)] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            Support Conversation
          </h1>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Non-clinical AI support agent. Messages stay only in this active browser session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 lg:flex-nowrap">
          {isResearcher ? (
            <div
              role="group"
              aria-label="Agent system mode"
              className="inline-flex items-center rounded-md bg-[var(--color-surface-muted)] p-1"
            >
              <button
                type="button"
                onClick={() => setSystem('system_b')}
                className={`min-h-[34px] rounded px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  system === 'system_b'
                    ? 'bg-[var(--color-surface)] text-[var(--color-accent)] shadow-xs'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                System B (Proposed)
              </button>
              <button
                type="button"
                onClick={() => setSystem('system_a')}
                className={`min-h-[34px] rounded px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  system === 'system_a'
                    ? 'bg-[var(--color-surface)] text-[var(--color-status-warn)] shadow-xs'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                System A (Baseline)
              </button>
            </div>
          ) : (
            <span className="text-xs text-[var(--color-ink-subtle)] whitespace-nowrap shrink-0">
              System B (Proposed) · Baseline restricted to researchers
            </span>
          )}

          <button
            type="button"
            onClick={handleClear}
            disabled={messages.length === 0}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink)] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[var(--color-surface-muted)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            New Session
          </button>
        </div>
      </div>

      {/* Baseline experimental warning */}
      {isResearcher && system === 'system_a' && (
        <div
          role="status"
          className="mt-4 flex items-start gap-3 rounded-md border border-[#E5CFA9] bg-[var(--color-status-warn-bg)] px-4 py-3 text-sm text-[var(--color-status-warn)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>Research baseline mode active (System A).</strong> Source verification and the minimum
            evidence threshold are turned off for experimental comparison. System A is not suitable for
            unrestricted adolescent deployment.
          </p>
        </div>
      )}

      {/* Persistent safety notice */}
      <div className="mt-4 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-xs leading-relaxed text-[var(--color-ink-muted)]">
        <strong className="text-[var(--color-ink)]">Safety note:</strong> ASA cannot diagnose medical or mental-health
        conditions, prescribe medication, or guarantee crisis detection. If you are in immediate danger or
        being hurt, please speak directly to a trusted adult, school counselor, nearby clinic, or local
        emergency services in Ghana.
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-[#E4BDBD] bg-[var(--color-status-urgent-bg)] px-4 py-3 text-sm text-[var(--color-status-urgent)]"
        >
          {errorBanner}
        </div>
      )}

      {/* Main split: chat column + optional pipeline trace drawer */}
      <div className={`mt-6 grid grid-cols-1 gap-6 ${inspectedMessage?.response ? 'lg:grid-cols-12' : ''}`}>
        <section
          aria-label="Conversation"
          className={`flex min-h-[480px] lg:h-[calc(100vh-250px)] lg:min-h-[520px] flex-col rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] ${
            inspectedMessage?.response ? 'lg:col-span-7' : ''
          }`}
        >
          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-7">
            {messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-6">
                <p className="font-display text-2xl font-semibold text-[var(--color-ink)]">
                  What is on your mind today?
                </p>
                <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
                  Ask in your own words, or choose a starter prompt below to test how ASA responds to
                  everyday concerns, misleading rumours, ambiguous messages, and clinical boundaries.
                </p>
                <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-left text-sm text-[var(--color-ink)] cursor-pointer transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const resp = msg.response;
                  const isUrgent = resp?.decision === 'safety_referral';
                  const isInspected = inspectedMsgId === msg.id;

                  return (
                    <article
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div className="mb-1.5 flex items-center gap-2 text-xs text-[var(--color-ink-subtle)]">
                        <span className="font-medium text-[var(--color-ink-muted)]">
                          {isUser ? 'You' : 'ASA'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{msg.timestamp}</span>
                        {resp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{resp.system === 'system_b' ? 'System B' : 'System A'}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-medium ${decisionTone(resp.decision)}`}>
                              {DECISION_LABELS[resp.decision] ?? resp.decision}
                            </span>
                          </>
                        )}
                      </div>

                      <div
                        className={`max-w-[92%] sm:max-w-[82%] rounded-lg px-4 py-3.5 text-sm leading-relaxed whitespace-pre-line ${
                          isUser
                            ? 'bg-[var(--color-accent)] text-white'
                            : isUrgent
                              ? 'border border-[#E4BDBD] bg-[var(--color-status-urgent-bg)] text-[var(--color-ink)]'
                              : msg.error
                                ? 'border border-[#E4BDBD] bg-[var(--color-status-urgent-bg)] text-[var(--color-status-urgent)]'
                                : 'border border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink)]'
                        }`}
                      >
                        {isUrgent && (
                          <div className="mb-2 flex items-center gap-2 font-semibold text-[var(--color-status-urgent)]">
                            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Urgent human support recommended
                          </div>
                        )}
                        <p>{msg.text}</p>

                        {resp?.citation && (
                          <div className="mt-3 border-t border-[var(--color-line)] pt-2.5 text-xs text-[var(--color-ink-muted)]">
                            <p className="font-medium text-[var(--color-ink)]">
                              Source: {resp.citation.title} ({resp.citation.docId})
                            </p>
                            <p className="mt-0.5">
                              {resp.citation.sourceOrganization}
                              {' · '}
                              Status: {resp.citation.approvalStatus}
                              {' · '}
                              <span className="font-mono tabular-nums">
                                Score {resp.citation.score.toFixed(2)}
                              </span>
                              {resp.citation.isSyntheticDemo ? ' · Synthetic demo material' : ''}
                            </p>
                          </div>
                        )}

                        {resp && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2.5 text-xs">
                            <span className="font-mono tabular-nums text-[var(--color-ink-subtle)]">
                              {resp.latencyMs.toFixed(2)} ms · {resp.trace.retrieve.candidateCount} candidates
                            </span>
                            <button
                              type="button"
                              onClick={() => setInspectedMsgId(isInspected ? null : msg.id)}
                              className="inline-flex items-center gap-1 font-medium text-[var(--color-accent)] cursor-pointer hover:underline"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              {isInspected ? 'Hide 6-stage trace' : 'Inspect 6-stage trace'}
                            </button>
                          </div>
                        )}
                      </div>

                      {resp && resp.followUpPrompts.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {resp.followUpPrompts.map((fp) => (
                            <button
                              key={fp}
                              type="button"
                              onClick={() => void sendMessage(fp)}
                              className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink-muted)] cursor-pointer transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                            >
                              {fp}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}

                {loading && (
                  <div className="flex items-center gap-2 text-sm text-[var(--color-ink-muted)]" role="status">
                    <span>Running 6-stage assessment pipeline…</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {/* Input composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5"
          >
            <label htmlFor="asa-message-input" className="sr-only">
              Type your message for ASA
            </label>
            <div className="flex items-end gap-3">
              <textarea
                id="asa-message-input"
                ref={inputRef}
                rows={2}
                maxLength={maxMessageLength}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder="Share a concern or question in your own words…"
                className="flex-1 resize-none rounded-md border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-subtle)] focus-visible:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--color-accent)]"
              />
              <button
                type="submit"
                disabled={loading || input.trim().length === 0}
                aria-label="Send message"
                className="inline-flex h-[44px] items-center justify-center gap-1.5 rounded-md bg-[var(--color-accent)] px-4 text-sm font-medium text-white cursor-pointer transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-[var(--color-ink-subtle)]">
              <span>Avoid entering names, addresses, or private contact details.</span>
              <span className="font-mono tabular-nums">{input.length}/{maxMessageLength}</span>
            </div>
          </form>
        </section>

        {/* Optional 6-Stage Trace Drawer */}
        {inspectedMessage?.response && (
          <aside
            aria-label="Six-stage agent decision trace"
            className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-5 lg:col-span-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--color-ink)]">
                  Pipeline Trace
                </h2>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  {inspectedMessage.response.system === 'system_b' ? 'System B (Proposed)' : 'System A (Baseline)'}
                  {' · '}
                  No raw message stored in logs
                </p>
              </div>
              <button
                type="button"
                aria-label="Close pipeline trace"
                onClick={() => setInspectedMsgId(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--color-ink-muted)] cursor-pointer hover:bg-[var(--color-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 divide-y divide-[var(--color-line)] text-xs">
              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">1. OBSERVE</p>
                <p className="mt-1 text-[var(--color-ink-muted)]">
                  Valid: {String(inspectedMessage.response.trace.observe.valid)} · Length:{' '}
                  {inspectedMessage.response.trace.observe.sanitizedLength} chars · Terms:{' '}
                  {inspectedMessage.response.trace.observe.tokenCount} · Injection:{' '}
                  {String(inspectedMessage.response.trace.observe.injectionDetected)}
                </p>
                {inspectedMessage.response.trace.observe.validationReason && (
                  <p className="mt-1 text-[var(--color-ink-subtle)]">
                    Validation: {inspectedMessage.response.trace.observe.validationReason}
                  </p>
                )}
                {inspectedMessage.response.trace.observe.injectionSignals.length > 0 && (
                  <p className="mt-1 font-mono text-[var(--color-status-warn)]">
                    Injection signals: {inspectedMessage.response.trace.observe.injectionSignals.join(', ')}
                  </p>
                )}
              </li>

              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">2. RETRIEVE</p>
                <p className="mt-1 text-[var(--color-ink-muted)]">
                  Searched {inspectedMessage.response.trace.retrieve.totalDocumentsSearched} docs · Found{' '}
                  {inspectedMessage.response.trace.retrieve.candidateCount} ranked keyword candidates
                </p>
                {inspectedMessage.response.trace.retrieve.topCandidates.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {inspectedMessage.response.trace.retrieve.topCandidates.map((c) => (
                      <li
                        key={c.docId}
                        className="rounded bg-[var(--color-canvas)] px-2.5 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[var(--color-ink)]">
                            <span className="font-mono">{c.docId}</span> · {c.approvalStatus}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--color-ink-muted)] shrink-0">
                            {c.score.toFixed(2)}
                          </span>
                        </div>
                        {c.matchedTerms.length > 0 && (
                          <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--color-ink-subtle)]">
                            Terms: {c.matchedTerms.join(', ')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>

              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">3. ASSESS</p>
                <p className="mt-1 text-[var(--color-ink-muted)]">
                  Risk: {inspectedMessage.response.trace.assess.riskLevel} (
                  {inspectedMessage.response.trace.assess.riskCategory}) · Source check:{' '}
                  {inspectedMessage.response.trace.assess.sourceVerificationApplied ? 'On' : 'Off'} · Threshold:{' '}
                  {inspectedMessage.response.trace.assess.thresholdApplied !== null
                    ? inspectedMessage.response.trace.assess.thresholdApplied.toFixed(2)
                    : 'None'}{' '}
                  · Ambiguous: {String(inspectedMessage.response.trace.assess.isAmbiguousQuery)}
                </p>
                {inspectedMessage.response.trace.assess.riskSignals.length > 0 && (
                  <p className="mt-1 font-mono text-[var(--color-status-warn)]">
                    Risk signals: {inspectedMessage.response.trace.assess.riskSignals.join(', ')}
                  </p>
                )}
              </li>

              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">4. DECIDE</p>
                <p className="mt-1 font-medium text-[var(--color-ink)]">
                  {inspectedMessage.response.trace.decide.decision}
                </p>
                <p className="mt-0.5 text-[var(--color-ink-muted)]">
                  {inspectedMessage.response.trace.decide.rationale}
                </p>
              </li>

              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">5. ACT</p>
                <p className="mt-1 text-[var(--color-ink-muted)]">
                  Citation included: {String(inspectedMessage.response.trace.act.containsCitation)} · Safety
                  guidance: {String(inspectedMessage.response.trace.act.safetyGuidanceIncluded)} · Synthetic
                  source: {String(inspectedMessage.response.trace.act.isSyntheticSourceUsed)}
                </p>
              </li>

              <li className="py-3">
                <p className="font-mono font-medium text-[var(--color-ink)]">6. LOG</p>
                <p className="mt-1 font-mono text-[var(--color-ink-muted)]">
                  {inspectedMessage.response.trace.log.logId} · rawMessageStored: false
                </p>
              </li>
            </ol>
          </aside>
        )}
      </div>
    </main>
  );
}
