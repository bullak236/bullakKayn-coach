import type { ReactNode } from 'react';
import type {
  FormRecommendation,
  KaynForm,
} from '@/engine/types';
import { AlertTriangleIcon } from '@/components/icons';

interface FormRecommendationCardProps {
  recommendation: FormRecommendation;
  championNamesToHighlight: readonly string[];
  computeTimeMs: number;
}

const FORM_VISUAL_META: Readonly<
  Record<
    KaynForm,
    {
      title: string;
      shortLabel: string;
      orbLabel: string;
      panelStyle: {
        backgroundColor: string;
        borderColor: string;
      };
      accentTextClass: string;
      barFillClass: string;
      pillClass: string;
    }
  >
> = {
  BLUE: {
    title: 'Asesino Sombrío (Azul)',
    shortLabel: 'Azul',
    orbLabel: 'Buscá Orbes Azules (Rango)',
    panelStyle: {
      backgroundColor: 'var(--form-blue-surface)',
      borderColor: 'var(--form-blue-border)',
    },
    accentTextClass: 'text-sky-200',
    barFillClass: 'bg-sky-400',
    pillClass: 'border-sky-400/50 bg-sky-400/15 text-sky-100',
  },
  RED: {
    title: 'Rhaast Bruiser (Rojo)',
    shortLabel: 'Rojo',
    orbLabel: 'Buscá Orbes Rojos (Melee)',
    panelStyle: {
      backgroundColor: 'var(--form-red-surface)',
      borderColor: 'var(--form-red-border)',
    },
    accentTextClass: 'text-rose-200',
    barFillClass: 'bg-rose-400',
    pillClass: 'border-rose-400/50 bg-rose-400/15 text-rose-100',
  },
  PURPLE: {
    title: 'Kayn Morado (Rhaast Letalidad / Híbrido)',
    shortLabel: 'Morado',
    orbLabel: 'Buscá Orbes Rojos + Build Híbrida',
    panelStyle: {
      backgroundColor: 'var(--form-purple-surface)',
      borderColor: 'var(--form-purple-border)',
    },
    accentTextClass: 'text-purple-200',
    barFillClass: 'bg-purple-400',
    pillClass: 'border-purple-400/50 bg-purple-400/15 text-purple-100',
  },
};

function highlightChampionMentions(
  text: string,
  names: readonly string[]
): ReactNode {
  const validNames = names
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  if (validNames.length === 0) return text;

  const escaped = validNames.map((n) =>
    n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const pattern = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = text.split(pattern);
  const nameSet = new Set(validNames);

  return parts.map((part, idx) =>
    nameSet.has(part) ? (
      <strong
        key={idx}
        translate="no"
        className="font-semibold text-[var(--text-primary)]"
      >
        {part}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

const msFormatter = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function FormRecommendationCard({
  recommendation,
  championNamesToHighlight,
  computeTimeMs,
}: FormRecommendationCardProps) {
  const meta = FORM_VISUAL_META[recommendation.recommendedForm];
  const maxScore = Math.max(
    1,
    recommendation.scores.BLUE,
    recommendation.scores.PURPLE,
    recommendation.scores.RED
  );

  const orderedBars: readonly KaynForm[] = ['BLUE', 'PURPLE', 'RED'];

  return (
    <section
      data-testid="form-recommendation-card"
      data-recommended-form={recommendation.recommendedForm}
      aria-labelledby="form-card-heading"
      style={meta.panelStyle}
      className="flex h-full flex-col justify-between rounded-xl border p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="form-card-heading"
            data-testid="recommended-form-title"
            className="text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl"
          >
            {meta.title}
          </h2>
          <p className={`mt-1 text-xs font-medium ${meta.accentTextClass}`}>
            {meta.orbLabel} · Calculado en{' '}
            <span className="tabular-nums">{msFormatter.format(computeTimeMs)} ms</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid="form-confidence-badge"
            className={`rounded-lg border px-3 py-1.5 text-sm font-bold tabular-nums ${meta.pillClass}`}
          >
            {recommendation.confidencePercent}% confianza
          </span>
        </div>
      </div>

      {/* Score Breakdown Strip */}
      <div className="mt-4 grid grid-cols-3 gap-3 border-y border-white/10 py-3">
        {orderedBars.map((formKey) => {
          const itemMeta = FORM_VISUAL_META[formKey];
          const score = recommendation.scores[formKey];
          const widthPct = Math.max(6, Math.round((score / maxScore) * 100));
          const isWinner = formKey === recommendation.recommendedForm;

          return (
            <div key={formKey} className="min-w-0">
              <div className="flex items-baseline justify-between gap-1 text-xs">
                <span
                  className={
                    isWinner
                      ? 'font-semibold text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }
                >
                  {itemMeta.shortLabel}
                </span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {score} pts
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/35">
                <div
                  style={{ width: `${widthPct}%` }}
                  className={`h-full rounded-full ${
                    isWinner ? itemMeta.barFillClass : 'bg-slate-400/45'
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Top 3 Tactical Reasons */}
      <ul
        aria-label="Razones tácticas principales"
        className="mt-4 space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]"
      >
        {recommendation.topReasons.map((reason, idx) => (
          <li key={idx} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${meta.barFillClass}`}
            />
            <span className="max-w-[72ch]">
              {highlightChampionMentions(reason, championNamesToHighlight)}
            </span>
          </li>
        ))}
      </ul>

      {/* Unmissable Orb Conflict Alert */}
      {recommendation.orbConflictAlert ? (
        <div
          role="alert"
          data-testid="orb-conflict-alert"
          className="mt-4 flex items-start gap-3 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3.5 text-xs leading-relaxed text-[var(--status-warning-text)]"
        >
          <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p className="max-w-[74ch]">
            {highlightChampionMentions(
              recommendation.orbConflictAlert.message,
              championNamesToHighlight
            )}
          </p>
        </div>
      ) : null}
    </section>
  );
}
