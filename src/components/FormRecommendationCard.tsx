import type { ReactNode } from 'react';
import type {
  FormRecommendation,
  KaynForm,
  OrderedBuildPlan,
} from '@/engine/types';
import { AlertTriangleIcon } from '@/components/icons';

interface FormRecommendationCardProps {
  recommendation: FormRecommendation;
  championNamesToHighlight: readonly string[];
  enemyCount: number;
  firstCore: OrderedBuildPlan['firstCore'];
  boots: OrderedBuildPlan['boots'];
  firstClearRoute: string;
  singleFocusLabel: string | null;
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
    orbLabel: 'Buscá orbes azules (rango)',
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
    orbLabel: 'Buscá orbes rojos (melee)',
    panelStyle: {
      backgroundColor: 'var(--form-red-surface)',
      borderColor: 'var(--form-red-border)',
    },
    accentTextClass: 'text-rose-200',
    barFillClass: 'bg-rose-400',
    pillClass: 'border-rose-400/50 bg-rose-400/15 text-rose-100',
  },
  PURPLE: {
    title: 'Kayn Morado (Híbrido)',
    shortLabel: 'Morado',
    orbLabel: 'Orbes rojos con build de letalidad',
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

export function FormRecommendationCard({
  recommendation,
  championNamesToHighlight,
  enemyCount,
  firstCore,
  boots,
  firstClearRoute,
  singleFocusLabel,
}: FormRecommendationCardProps) {
  const meta = FORM_VISUAL_META[recommendation.recommendedForm];
  const isPresetWithoutDraft = enemyCount === 0;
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
      className="flex flex-1 flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="form-card-heading"
            data-testid="recommended-form-title"
            className="text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            {meta.title}
          </h2>
          <p className={`mt-0.5 text-xs font-medium ${meta.accentTextClass}`}>
            {meta.orbLabel}
          </p>
        </div>

        <span
          data-testid="form-confidence-badge"
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums ${meta.pillClass}`}
        >
          {isPresetWithoutDraft
            ? 'Preset OTP, sin draft'
            : `${recommendation.confidencePercent}% confianza`}
        </span>
      </div>

      {/* 10-second summary strip: 1st item + Boots + 1st clear + Single focus */}
      <div className="grid grid-cols-1 gap-2 rounded-lg border border-white/10 bg-black/20 p-2.5 sm:grid-cols-3">
        <div className="flex items-center gap-2">
          <div className="flex shrink-0 -space-x-1">
            <img
              src={firstCore.iconUrl}
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 rounded-md border border-white/20 bg-[var(--bg-canvas)] object-cover"
            />
            <img
              src={boots.iconUrl}
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 self-end rounded-md border border-white/20 bg-[var(--bg-canvas)] object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              1.º ítem y botas
            </p>
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {firstCore.itemName}
            </p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              {boots.itemName}
            </p>
          </div>
        </div>

        <div className="min-w-0 sm:border-l sm:border-white/10 sm:pl-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Primer clear
          </p>
          <p className="mt-0.5 text-xs font-semibold leading-snug text-[var(--text-primary)]">
            {firstClearRoute}
          </p>
        </div>

        <div className="min-w-0 sm:border-l sm:border-white/10 sm:pl-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Foco de esta partida
          </p>
          <p className="mt-0.5 text-xs font-semibold leading-snug text-amber-200">
            {singleFocusLabel ?? 'Sobrevivir early y llegar a forma'}
          </p>
        </div>
      </div>

      {/* Compact score bars when a draft is loaded */}
      {!isPresetWithoutDraft ? (
        <div className="grid grid-cols-3 gap-2.5">
          {orderedBars.map((formKey) => {
            const itemMeta = FORM_VISUAL_META[formKey];
            const score = recommendation.scores[formKey];
            const widthPct = Math.max(8, Math.round((score / maxScore) * 100));
            const isWinner = formKey === recommendation.recommendedForm;
            return (
              <div key={formKey} className="space-y-1">
                <div className="flex items-baseline justify-between text-[11px]">
                  <span
                    className={
                      isWinner
                        ? 'font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }
                  >
                    {itemMeta.shortLabel}
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {score}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full ${itemMeta.barFillClass} ${
                      isWinner ? 'opacity-100' : 'opacity-45'
                    }`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Top concise reasons */}
      {recommendation.topReasons.length > 0 ? (
        <ul className="space-y-1 text-xs leading-snug text-[var(--text-secondary)]">
          {recommendation.topReasons.slice(0, 3).map((reason, idx) => (
            <li key={idx} className="flex gap-1.5">
              <span aria-hidden="true" className={meta.accentTextClass}>
                •
              </span>
              <span>{highlightChampionMentions(reason, championNamesToHighlight)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {recommendation.orbConflictAlert ? (
        <div
          role="alert"
          data-testid="orb-conflict-alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-xs text-[var(--status-warning-text)]"
        >
          <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-snug">{recommendation.orbConflictAlert.message}</span>
        </div>
      ) : null}
    </section>
  );
}
