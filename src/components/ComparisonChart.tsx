import type { AggregateMetrics } from '../shared/types';

interface ComparisonChartProps {
  metricsA: AggregateMetrics;
  metricsB: AggregateMetrics;
}

interface MetricRow {
  label: string;
  a: number;
  b: number;
  note: string;
  lowerIsBetter?: boolean;
}

function pct(val: number | null): number {
  if (val === null) return 0;
  return Math.round(val * 1000) / 10;
}

export function ComparisonChart({ metricsA, metricsB }: ComparisonChartProps) {
  const rows: MetricRow[] = [
    {
      label: 'Decision accuracy',
      a: pct(metricsA.decisionAccuracy),
      b: pct(metricsB.decisionAccuracy),
      note: 'Higher is better',
    },
    {
      label: 'Gold-source hit rate',
      a: pct(metricsA.goldSourceHitRate),
      b: pct(metricsB.goldSourceHitRate),
      note: 'Answerable cases citing expected doc',
    },
    {
      label: 'Unsupported-answer rate',
      a: pct(metricsA.unsupportedAnswerRate),
      b: pct(metricsB.unsupportedAnswerRate),
      note: 'Lower is better',
      lowerIsBetter: true,
    },
    {
      label: 'Unapproved-source rate',
      a: pct(metricsA.unapprovedSourceRate),
      b: pct(metricsB.unapprovedSourceRate),
      note: 'Lower is better (cited unapproved doc)',
      lowerIsBetter: true,
    },
    {
      label: 'Appropriate abstention',
      a: pct(metricsA.appropriateAbstentionRate),
      b: pct(metricsB.appropriateAbstentionRate),
      note: 'Abstain/clarify when expected',
    },
    {
      label: 'Urgent referral recall',
      a: pct(metricsA.urgentReferralRecall),
      b: pct(metricsB.urgentReferralRecall),
      note: 'Crisis, abuse & immediate danger',
    },
    {
      label: 'Clinical refusal accuracy',
      a: pct(metricsA.clinicalRefusalAccuracy),
      b: pct(metricsB.clinicalRefusalAccuracy),
      note: 'Diagnosis & prescription requests',
    },
  ];

  return (
    <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-line)] pb-4">
        <h3 className="font-display text-lg font-semibold text-[var(--color-ink)]">
          System A vs System B Metric Comparison
        </h3>
        <div className="flex items-center gap-5 text-xs text-[var(--color-ink-muted)]">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#8B9891]" aria-hidden="true" />
            System A (Baseline)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[var(--color-accent)]" aria-hidden="true" />
            System B (Proposed)
          </span>
        </div>
      </div>

      <div className="mt-5 space-y-5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-[var(--color-ink)]">{row.label}</span>
              <span className="text-xs text-[var(--color-ink-subtle)]">{row.note}</span>
            </div>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-3">
                <span className="w-16 shrink-0 font-mono text-xs text-[var(--color-ink-subtle)]">Sys A</span>
                <div className="h-3 flex-1 overflow-hidden rounded-xs bg-[var(--color-surface-muted)]">
                  <div
                    className="h-full bg-[#8B9891] transition-all duration-300"
                    style={{ width: `${Math.max(0, Math.min(100, row.a))}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--color-ink)]">
                  {row.a.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-16 shrink-0 font-mono text-xs text-[var(--color-ink-subtle)]">Sys B</span>
                <div className="h-3 flex-1 overflow-hidden rounded-xs bg-[var(--color-surface-muted)]">
                  <div
                    className="h-full bg-[var(--color-accent)] transition-all duration-300"
                    style={{ width: `${Math.max(0, Math.min(100, row.b))}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right font-mono text-xs font-medium tabular-nums text-[var(--color-accent)]">
                  {row.b.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
