'use client';

import { useEffect, useState } from 'react';
import type {
  CoachBriefingResponse,
  DraftAnalysisResult,
  EarlyGameTempo,
  KaynForm,
  LaneId,
  MacroPlan,
} from '@/engine/types';
import { SwordsIcon } from '@/components/icons';

interface MacroBriefingPanelProps {
  macroPlan: MacroPlan;
  recommendedForm: KaynForm;
  analysis?: DraftAnalysisResult;
  hasGeminiApiKey?: boolean;
}

const FORM_ACCENT_CLASSES: Readonly<
  Record<KaynForm, { text: string; bar: string; dot: string }>
> = {
  BLUE: { text: 'text-sky-300', bar: 'bg-sky-400', dot: 'bg-sky-400' },
  RED: { text: 'text-rose-300', bar: 'bg-rose-400', dot: 'bg-rose-400' },
  PURPLE: {
    text: 'text-purple-300',
    bar: 'bg-purple-400',
    dot: 'bg-purple-400',
  },
};

const TEMPO_META: Readonly<
  Record<EarlyGameTempo, { label: string; badgeClass: string }>
> = {
  PERMA_GANK: {
    label: 'Ritmo: Presión / Ganks Frecuentes',
    badgeClass: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
  },
  BALANCED_TEMPO: {
    label: 'Ritmo: Full Clear + Ventanas',
    badgeClass: 'border-slate-500/50 bg-slate-800 text-slate-200',
  },
  POWER_FARM: {
    label: 'Ritmo: Power-Farm a Ítem / Nivel 6',
    badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  },
};

const LANE_ORDER: readonly LaneId[] = ['TOP', 'MID', 'BOT'] as const;
const scoreFormatter = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function MacroBriefingPanel({
  macroPlan,
  recommendedForm,
  analysis,
  hasGeminiApiKey = false,
}: MacroBriefingPanelProps) {
  const [customBriefing, setCustomBriefing] =
    useState<CoachBriefingResponse | null>(null);
  const [isWritingBriefing, setIsWritingBriefing] = useState(false);

  // Reset optional custom briefing whenever draft analysis changes
  useEffect(() => {
    setCustomBriefing(null);
    setIsWritingBriefing(false);
  }, [analysis]);

  const {
    jungleMatchup,
    laneScores,
    priorityLane,
    earlyGameTempo,
    teamfightPlan,
  } = macroPlan;
  const tempoMeta = TEMPO_META[earlyGameTempo];
  const formAccent = FORM_ACCENT_CLASSES[recommendedForm];

  const jgVerdictBadge = jungleMatchup.canInvadeRaptors
    ? {
        text: 'Invade / Presión Habilitada',
        cls: 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
      }
    : !jungleMatchup.canFightEarly1v1
      ? {
          text: 'Evitar 1v1 Niveles 1–5',
          cls: 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]',
        }
      : {
          text: '1v1 Condicional por Prioridad',
          cls: 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
        };

  const maxLaneScore = Math.max(
    1,
    laneScores.TOP.score,
    laneScores.MID.score,
    laneScores.BOT.score
  );

  const handleGenerateBriefing = async () => {
    if (!analysis || !hasGeminiApiKey || isWritingBriefing) return;
    setIsWritingBriefing(true);
    try {
      const res = await fetch('/api/coach-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysis }),
      });
      if (res.ok) {
        const payload = (await res.json()) as CoachBriefingResponse;
        if (Array.isArray(payload.bullets) && payload.bullets.length === 4) {
          setCustomBriefing(payload);
        }
      }
    } catch {
      // Silently preserve deterministic bullets on network issues
    } finally {
      setIsWritingBriefing(false);
    }
  };

  const displayedBullets: readonly string[] = customBriefing
    ? customBriefing.bullets
    : teamfightPlan;

  return (
    <section
      data-testid="macro-briefing-panel"
      aria-labelledby="macro-panel-heading"
      className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <SwordsIcon className="h-4 w-4 text-rose-300" />
            <h2
              id="macro-panel-heading"
              className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
            >
              Plan de Macro y Teamfights
            </h2>
          </div>

          <span
            className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${tempoMeta.badgeClass}`}
          >
            {tempoMeta.label}
          </span>
        </div>

        {/* 1v1 Jungle Matchup Block */}
        <div className="mt-3.5 border-b border-[var(--border-subtle)] pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Duelo 1v1 vs{' '}
              <span translate="no">{jungleMatchup.enemyJunglerName}</span>
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                Amenaza {jungleMatchup.threatLevel}/3
              </span>
              <span
                data-testid="jg-1v1-verdict"
                className={`rounded border px-2 py-0.5 text-xs font-semibold ${jgVerdictBadge.cls}`}
              >
                {jgVerdictBadge.text}
              </span>
            </div>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {jungleMatchup.summary}
          </p>
        </div>

        {/* Lane Gankability Matrix */}
        <div className="mt-3.5 border-b border-[var(--border-subtle)] pb-3.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Prioridad de Gank por Línea
            </h3>
            <span
              data-testid="priority-lane-badge"
              className={`text-xs font-bold ${formAccent.text}`}
            >
              Foco Principal: {priorityLane}
            </span>
          </div>

          <div className="mt-2.5 space-y-2">
            {LANE_ORDER.map((lane) => {
              const info = laneScores[lane];
              const isPriority = lane === priorityLane;
              const barPct = Math.max(
                8,
                Math.round((info.score / maxLaneScore) * 100)
              );

              return (
                <div
                  key={lane}
                  data-testid={`lane-score-${lane}`}
                  className="rounded-lg bg-[var(--bg-canvas)] px-3 py-2"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span
                      className={
                        isPriority
                          ? 'font-bold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)]'
                      }
                    >
                      {lane} ·{' '}
                      <span translate="no" className="font-normal">
                        {info.enemyNames.join(' + ')}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums text-[var(--text-primary)]">
                      {scoreFormatter.format(info.score)} pts
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      style={{ width: `${barPct}%` }}
                      className={`h-full rounded-full ${
                        isPriority ? formAccent.bar : 'bg-slate-500'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {info.summary}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Teamfight Briefing + Optional Gemini Tactical Writer */}
      <div className="mt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Ejecución en Teamfights (5v5)
          </h3>

          {hasGeminiApiKey && analysis ? (
            customBriefing ? (
              <button
                type="button"
                onClick={() => setCustomBriefing(null)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                Ver briefing base
              </button>
            ) : (
              <button
                type="button"
                data-testid="generate-coach-briefing-btn"
                disabled={isWritingBriefing}
                onClick={handleGenerateBriefing}
                className="rounded border border-sky-400/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-wait disabled:opacity-60"
              >
                {isWritingBriefing
                  ? 'Redactando...'
                  : 'Redactar briefing táctico'}
              </button>
            )
          ) : null}
        </div>

        <ul className="mt-2 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          {displayedBullets.map((bullet, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${formAccent.dot}`}
              />
              <span className="max-w-[70ch]">{bullet}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Key Enemy Cooldown Windows */}
      {macroPlan.enemyKeyCooldowns.length > 0 ? (
        <div
          data-testid="enemy-key-cooldowns-panel"
          className="mt-3.5 border-t border-[var(--border-subtle)] pt-3.5"
        >
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Ventanas de Cooldowns a Respetar
          </h3>
          <ul className="mt-2 space-y-2">
            {macroPlan.enemyKeyCooldowns.map((cd) => (
              <li
                key={`${cd.championId}-${cd.slot}`}
                className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2"
              >
                <div className="relative shrink-0">
                  <img
                    src={cd.spellIconUrl}
                    alt=""
                    width={32}
                    height={32}
                    className="h-8 w-8 rounded border border-[var(--border-strong)] object-cover"
                  />
                  <span className="absolute -right-1 -bottom-1 rounded bg-slate-950 px-1 text-[10px] font-bold text-slate-100 ring-1 ring-slate-600">
                    {cd.slot}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      <span translate="no">{cd.championName}</span> ·{' '}
                      <span translate="no" className="font-normal text-[var(--text-secondary)]">
                        {cd.spellName}
                      </span>
                    </p>
                    <span
                      style={{ fontFamily: 'var(--font-mono), monospace' }}
                      className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200"
                    >
                      CD: {cd.cooldownRank1}s
                      {cd.cooldownMaxRank !== cd.cooldownRank1
                        ? ` → ${cd.cooldownMaxRank}s`
                        : ''}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
                    {cd.windowNote}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
