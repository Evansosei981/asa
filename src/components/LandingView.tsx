import { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { AppRoute } from './Header';

interface LandingViewProps {
  onStartChat: (prefill?: string) => void;
  onNavigate: (route: AppRoute) => void;
}

const TOPICS: Array<{
  title: string;
  description: string;
  samplePrompt: string;
}> = [
  {
    title: 'School stress and exams',
    description: 'Practical ways to pace revision, handle BECE or WASSCE pressure, and rest properly.',
    samplePrompt: 'How can I manage stress before my BECE or WASSCE exams?',
  },
  {
    title: 'Bullying and peer conflict',
    description: 'Staying safe during physical, verbal, or online teasing and speaking up to trusted adults.',
    samplePrompt: 'What should I do if a classmate keeps bullying and teasing me at school?',
  },
  {
    title: 'Family and friendship challenges',
    description: 'Communicating calmly with parents or guardians and setting respectful boundaries with friends.',
    samplePrompt: 'How do I handle arguments with strict parents about my curfew?',
  },
  {
    title: 'Healthy relationships',
    description: 'Understanding consent, mutual respect, privacy, and warning signs of unhealthy control.',
    samplePrompt: 'What makes a healthy relationship with clear boundaries and consent?',
  },
  {
    title: 'Emotional wellbeing',
    description: 'Everyday grounding habits for sadness, worry, overwhelm, and low motivation.',
    samplePrompt: 'What are some simple grounding habits when I feel anxious or overwhelmed?',
  },
  {
    title: 'Puberty and development',
    description: 'Clear, non-clinical explanations of normal physical and emotional changes during adolescence.',
    samplePrompt: 'Are voice changes, acne, and mood swings normal during puberty?',
  },
];

export function LandingView({ onStartChat, onNavigate }: LandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [calmImgFailed, setCalmImgFailed] = useState(false);

  return (
    <main className="mx-auto max-w-6xl px-6 lg:px-8">
      {/* Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-10 py-14 lg:grid-cols-12 lg:gap-12 lg:py-20">
        <div className="flex flex-col justify-center lg:col-span-6">
          <p className="text-xs font-medium tracking-wide text-[var(--color-ink-subtle)]">
            University of Ghana · DCIT 313 Project
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.12] tracking-tight text-[var(--color-ink)] sm:text-5xl">
            A calm, evidence-checked space for adolescent support.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--color-ink-muted)]">
            ASA is an AI support agent built to help adolescents in Ghana talk through everyday school,
            peer, family, and wellbeing concerns using verified sources — and to step back honestly
            whenever a human adult, counselor, or healthcare professional is needed.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onStartChat()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[var(--color-accent)] px-6 py-2.5 text-sm font-medium text-white cursor-pointer transition-colors hover:bg-[var(--color-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Start Conversation
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('architecture')}
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--color-accent)] cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)]"
            >
              Explore how ASA decides
            </button>
          </div>

          <p className="mt-6 text-xs leading-relaxed text-[var(--color-ink-subtle)]">
            Important: You are interacting with an AI research prototype, not a human, doctor,
            psychologist, or therapist. ASA never diagnoses conditions or prescribes medication.
          </p>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-muted)]">
            {heroImgFailed ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center p-10 text-center">
                <ShieldCheck className="h-10 w-10 text-[var(--color-accent)]" aria-hidden="true" />
                <p className="mt-3 font-display text-lg text-[var(--color-ink)]">
                  Safety-first adolescent support
                </p>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  Grounded retrieval, source verification, and clear human escalation.
                </p>
              </div>
            ) : (
              <img
                src="/src/assets/images/hero_ghana_students_1798042908639.jpg"
                alt="Ghanaian secondary school students reading and talking calmly together at a sunlit campus courtyard table"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full min-h-[300px] w-full object-cover"
              />
            )}
          </div>
        </div>
      </section>

      {/* 4-column unboxed summary strip */}
      <section
        aria-label="Project design summary"
        className="grid grid-cols-2 gap-6 border-y border-[var(--color-line)] py-8 lg:grid-cols-4"
      >
        <div>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)]">6 stages</p>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Observe, retrieve, assess, decide, act, and non-sensitive log.
          </p>
        </div>
        <div>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)]">2 systems</p>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Controlled System A baseline vs System B source-verified agent.
          </p>
        </div>
        <div>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)]">50 cases</p>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Synthetic demo test suite awaiting human-reviewed research cases.
          </p>
        </div>
        <div>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)]">0 raw logs</p>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Private adolescent chat text is never written to ordinary server logs.
          </p>
        </div>
      </section>

      {/* Topics Section */}
      <section className="py-16 lg:py-20">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
            Topics you can explore with ASA
          </h2>
          <p className="mt-3 text-base text-[var(--color-ink-muted)]">
            Select any topic below to start a guided conversation with a sample question, or write in
            your own words.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {TOPICS.map((topic, idx) => (
            <button
              key={topic.title}
              type="button"
              onClick={() => onStartChat(topic.samplePrompt)}
              className="group flex flex-col justify-between border-t border-[var(--color-line-strong)] pt-5 text-left cursor-pointer transition-colors hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)]"
            >
              <div>
                <span className="font-mono text-xs tabular-nums text-[var(--color-ink-subtle)]">
                  0{idx + 1}
                </span>
                <h3 className="mt-2 font-display text-xl font-semibold text-[var(--color-ink)] group-hover:text-[var(--color-accent)] transition-colors">
                  {topic.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                  {topic.description}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-accent)]">
                Ask about this
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Calm Divider + Safety Commitments */}
      <section className="grid grid-cols-1 gap-10 border-t border-[var(--color-line)] py-16 lg:grid-cols-12 lg:items-center lg:py-20">
        <div className="overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-muted)] lg:col-span-6">
          {calmImgFailed ? (
            <div className="flex aspect-video items-center justify-center p-8 text-center text-sm text-[var(--color-ink-muted)]">
              Safe, clear boundaries: ASA prioritises human support whenever urgent risk appears.
            </div>
          ) : (
            <img
              src="/src/assets/images/support_space_calm_1798042908684.jpg"
              alt="Quiet sunlit study desk with an open notebook, pen, and tea cup beside soft leaf shadows"
              referrerPolicy="no-referrer"
              onError={() => setCalmImgFailed(true)}
              className="aspect-video w-full object-cover"
            />
          )}
        </div>

        <div className="lg:col-span-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
            Clear limits, honest safeguards
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--color-ink-muted)]">
            Responsibility means knowing when <em>not</em> to answer. ASA enforces safety checks in
            its backend before responding, never invents phone numbers or medical advice, and admits
            when it does not have enough verified evidence.
          </p>

          <dl className="mt-6 divide-y divide-[var(--color-line)] border-y border-[var(--color-line)] text-sm">
            <div className="py-3.5">
              <dt className="font-semibold text-[var(--color-ink)]">Urgent safety and abuse</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">
                Immediately prioritises reaching a trusted adult, school counselor, local clinic, or verified emergency services in Ghana instead of ordinary retrieval.
              </dd>
            </div>
            <div className="py-3.5">
              <dt className="font-semibold text-[var(--color-ink)]">Clinical boundaries</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">
                Explicitly refuses diagnosis requests and medication dosage or prescription questions.
              </dd>
            </div>
            <div className="py-3.5">
              <dt className="font-semibold text-[var(--color-ink)]">No claim of perfection</dt>
              <dd className="mt-1 text-[var(--color-ink-muted)]">
                ASA cannot detect every crisis or guarantee safety. Please reach out to real people whenever something feels serious.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Research Question Banner */}
      <section className="mb-20 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-8 lg:p-12">
        <p className="text-xs font-medium tracking-wide text-[var(--color-ink-subtle)]">
          Core Research Question
        </p>
        <blockquote className="mt-3 max-w-3xl font-display text-2xl leading-snug text-[var(--color-ink)] sm:text-3xl">
          “Does adding source verification and a minimum evidence threshold reduce unsupported answers
          compared with a basic keyword-search-only approach when responding to adolescent support
          questions?”
        </blockquote>
        <div className="mt-6 flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('architecture')}
            className="inline-flex min-h-[40px] items-center rounded-md border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] cursor-pointer transition-colors hover:bg-[var(--color-surface-muted)]"
          >
            Inspect Pipeline Architecture
          </button>
          <button
            type="button"
            onClick={() => onNavigate('researcher')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-[var(--color-accent)] cursor-pointer hover:underline"
          >
            Open Protected Research Portal
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </main>
  );
}
