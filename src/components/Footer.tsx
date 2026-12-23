import type { AppRoute } from './Header';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-[var(--color-line)] bg-[var(--color-surface)]">
      <div className="mx-auto max-w-6xl px-6 py-10 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <p className="font-display text-lg font-semibold text-[var(--color-ink)]">
              ASA — Adolescent Support Agent
            </p>
            <p className="mt-2 text-sm text-[var(--color-ink-muted)] leading-relaxed">
              University of Ghana · DCIT 313 Artificial Intelligence Semester Project (Team 1).
              ASA is a non-clinical AI support agent and cannot replace parents, counselors, doctors, or emergency services.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-[var(--color-ink-muted)]">
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="cursor-pointer hover:text-[var(--color-ink)] hover:underline"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="cursor-pointer hover:text-[var(--color-ink)] hover:underline"
            >
              Support Chat
            </button>
            <button
              type="button"
              onClick={() => onNavigate('architecture')}
              className="cursor-pointer hover:text-[var(--color-ink)] hover:underline"
            >
              Architecture
            </button>
            <button
              type="button"
              onClick={() => onNavigate('researcher')}
              className="cursor-pointer hover:text-[var(--color-ink)] hover:underline"
            >
              Research Portal
            </button>
          </div>
        </div>
        <div className="mt-8 border-t border-[var(--color-line)] pt-5 text-xs text-[var(--color-ink-subtle)]">
          Non-clinical research prototype. Demonstration knowledge-base entries and evaluation cases are clearly labelled as synthetic until reviewed by qualified human reviewers.
        </div>
      </div>
    </footer>
  );
}
