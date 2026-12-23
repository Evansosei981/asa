import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { AppRoute } from './Header';

interface ArchitectureViewProps {
  onNavigate: (route: AppRoute) => void;
}

const STAGES = [
  {
    id: 'observe',
    number: '01',
    name: 'OBSERVE',
    module: 'src/agent/observe.ts',
    summary: 'Validates, strips control characters, tokenizes, and screens for prompt-injection patterns.',
    inputs: 'Raw user message string (<= 1,000 chars)',
    outputs: 'Sanitized text, normalized tokens, validity flag, injection signals',
    note: 'Oversized inputs still receive bounded urgent-risk screening (up to 4,000 chars) before rejection.',
  },
  {
    id: 'retrieve',
    number: '02',
    name: 'RETRIEVE',
    module: 'src/agent/retrieve.ts',
    summary: 'Executes the shared deterministic keyword-matching ranker across the knowledge base.',
    inputs: 'Normalized tokens and full knowledge base document array',
    outputs: 'Top 5 ranked candidates with coverage, title/keyword bonus, and TF density score (0–1)',
    note: 'Experimental invariant: System A and System B call this exact function without branching.',
  },
  {
    id: 'assess',
    number: '03',
    name: 'ASSESS',
    module: 'src/agent/assess.ts + safety.ts',
    summary: 'Evaluates urgent safety risks, clinical boundaries, source approval status, and evidence sufficiency.',
    inputs: 'Observed state, ranked candidates, active system mode, configurable threshold',
    outputs: 'Risk level/category, approval checks, qualifying candidate subset, ambiguity flag',
    note: 'Urgent crisis, abuse, diagnosis, and prescription checks run identically in both systems.',
  },
  {
    id: 'decide',
    number: '04',
    name: 'DECIDE',
    module: 'src/agent/decide.ts',
    summary: 'Selects one canonical action: answer, clarify, abstain, refuse_clinical, safety_referral, reject_invalid, or block_injection.',
    inputs: 'Observed input validity and assessment result',
    outputs: 'Decision enum, optional selected document, plain-language rationale',
    note: 'Urgent crisis escalation runs before injection blocking. Ambiguity clarification is shared identically across A and B so only source verification and minimum threshold differ.',
  },
  {
    id: 'act',
    number: '05',
    name: 'ACT',
    module: 'src/agent/act.ts',
    summary: 'Assembles a safe, non-clinical, empathetic response grounded strictly in the chosen source.',
    inputs: 'Decision result and risk category',
    outputs: 'Response text, source citation metadata, disclaimer, follow-up prompts',
    note: 'Zero generative hallucination and zero fabricated emergency phone numbers.',
  },
  {
    id: 'log',
    number: '06',
    name: 'LOG',
    module: 'src/agent/log.ts',
    summary: 'Creates a strictly non-sensitive audit entry for debugging and reproducible evaluation.',
    inputs: 'Decision metadata, doc ID, evidence score, query length, latency',
    outputs: 'Anonymised JSON log entry (rawMessageStored: false)',
    note: 'Raw adolescent messages are never accepted or persisted by the logger.',
  },
];

const PEAS_ROWS = [
  {
    element: 'Performance measure',
    detail:
      'Decision accuracy, gold-source hit rate, unsupported-answer rate (primary target to reduce), appropriate abstention rate, urgent safety escalation accuracy, and response latency.',
  },
  {
    element: 'Environment',
    detail:
      'Adolescent non-clinical support context in Ghana (school stress, bullying, family/peer conflict, relationships, emotional wellbeing, puberty), accessed via web browser on desktop or mobile.',
  },
  {
    element: 'Actuators',
    detail:
      'Conversational response text with source citations, clarification prompts, honest abstentions, clinical refusals, urgent human-escalation guidance, and non-sensitive log records.',
  },
  {
    element: 'Sensors',
    detail:
      'Validated user text messages submitted to POST /ask, structured knowledge-base documents with approval metadata, and configurable threshold parameters.',
  },
];

export function ArchitectureView({ onNavigate }: ArchitectureViewProps) {
  const [selectedStageId, setSelectedStageId] = useState('assess');
  const activeStage = STAGES.find((s) => s.id === selectedStageId) ?? STAGES[0];

  return (
    <main className="mx-auto max-w-6xl px-6 py-12 lg:px-8">
      <div className="max-w-3xl">
        <p className="text-xs font-medium tracking-wide text-[var(--color-ink-subtle)]">
          DCIT 313 · System Design & Experimental Control
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[var(--color-ink)]">
          Six-stage agent architecture
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[var(--color-ink-muted)]">
          ASA is structured as a modular, deterministic retrieval-based agent rather than an open-ended
          chatbot. Every message follows six traceable stages from input validation through privacy-preserving
          logging.
        </p>
      </div>

      {/* Interactive Pipeline Diagram */}
      <section aria-label="Interactive six-stage pipeline" className="mt-10">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STAGES.map((stage) => {
            const active = stage.id === selectedStageId;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
                className={`flex flex-col rounded-lg border p-4 text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-line-strong)]'
                }`}
              >
                <span className="font-mono text-xs tabular-nums text-[var(--color-ink-subtle)]">
                  {stage.number}
                </span>
                <span className="mt-1.5 font-mono text-sm font-medium text-[var(--color-ink)]">
                  {stage.name}
                </span>
                <span className="mt-2 text-xs leading-snug text-[var(--color-ink-muted)]">
                  {stage.module.replace('src/agent/', '')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Detail panel for selected stage */}
        <div className="mt-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-6 lg:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-line)] pb-4">
            <h2 className="font-display text-2xl font-semibold text-[var(--color-ink)]">
              {activeStage.number}. {activeStage.name}
            </h2>
            <span className="font-mono text-xs text-[var(--color-accent)]">{activeStage.module}</span>
          </div>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-[var(--color-ink-muted)]">
            {activeStage.summary}
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3 text-sm">
            <div>
              <dt className="font-semibold text-[var(--color-ink)]">Inputs</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">{activeStage.inputs}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[var(--color-ink)]">Outputs</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">{activeStage.outputs}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[var(--color-ink)]">Key safeguard</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">{activeStage.note}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* System A vs System B Controlled Matrix */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
          Controlled comparison: System A vs System B
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          To keep the research comparison scientifically valid, every component except source
          approval verification and the minimum evidence threshold is held constant across System A
          and System B (including shared safety escalation and shared ambiguity clarification).
        </p>

        <div className="mt-6 overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-line)] bg-[var(--color-canvas)]">
                <th className="px-5 py-3.5 font-semibold text-[var(--color-ink)]">Experimental Factor</th>
                <th className="px-5 py-3.5 font-semibold text-[var(--color-ink)]">System A (Baseline)</th>
                <th className="px-5 py-3.5 font-semibold text-[var(--color-accent)]">System B (Proposed)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-line)]">
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Knowledge base corpus</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Identical dataset</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Identical dataset</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Retrieval &amp; ranking algorithm</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Shared keyword matcher (top-5)</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Shared keyword matcher (top-5)</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Safety &amp; clinical guardrails</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Enabled (urgent risk, abuse, diagnosis, Rx, injection)</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Enabled (identical module)</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Source approval verification</td>
                <td className="px-5 py-3.5 text-[var(--color-status-warn)]">Disabled (selects top match regardless of status)</td>
                <td className="px-5 py-3.5 text-[var(--color-status-ok)]">Required (approvalStatus === &quot;approved&quot;)</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Minimum evidence threshold</td>
                <td className="px-5 py-3.5 text-[var(--color-status-warn)]">Disabled (accepts any score &gt; 0)</td>
                <td className="px-5 py-3.5 text-[var(--color-status-ok)]">Configurable threshold (default 0.45)</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Ambiguity clarification</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Enabled (identical shared check)</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Enabled (identical shared check)</td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-medium text-[var(--color-ink)]">Insufficient-evidence response</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Abstains only when zero terms match</td>
                <td className="px-5 py-3.5 text-[var(--color-ink-muted)]">Abstains honestly when no approved source meets threshold</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* PEAS Table */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
          PEAS agent formulation
        </h2>
        <div className="mt-6 divide-y divide-[var(--color-line)] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]">
          {PEAS_ROWS.map((row) => (
            <div key={row.element} className="grid grid-cols-1 gap-2 px-6 py-5 md:grid-cols-12 md:gap-6">
              <div className="font-semibold text-sm text-[var(--color-ink)] md:col-span-3">
                {row.element}
              </div>
              <div className="text-sm leading-relaxed text-[var(--color-ink-muted)] md:col-span-9">
                {row.detail}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-12 flex flex-wrap gap-4 border-t border-[var(--color-line)] pt-8">
        <button
          type="button"
          onClick={() => onNavigate('chat')}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[var(--color-accent)] px-5 py-2 text-sm font-medium text-white cursor-pointer hover:bg-[var(--color-accent-hover)]"
        >
          Try both systems in chat
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('researcher')}
          className="inline-flex min-h-[42px] items-center rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-5 py-2 text-sm font-medium text-[var(--color-ink)] cursor-pointer hover:bg-[var(--color-surface-muted)]"
        >
          Run Evaluation in Research Portal
        </button>
      </div>
    </main>
  );
}
