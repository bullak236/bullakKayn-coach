'use client';

import type { DailyDuelComparison } from '@/engine/warmup/dailyDuel';
import type { WarmupPhase, WarmupSessionSummary } from '@/engine/warmup/types';
import {
  WARMUP_TIER_DISCLAIMER,
  type WarmupCoachFeedback,
} from '@/engine/warmupCoachEngine';

interface WarmupSummaryCardProps {
  mode: 'PAUSED' | 'GAME_OVER';
  summary: WarmupSessionSummary;
  feedback: WarmupCoachFeedback | null;
  dailyComparison?: DailyDuelComparison | null;
  saving: boolean;
  onResume?: () => void;
  onRestart: () => void;
  onSelectPhase: (phase: WarmupPhase) => void;
}

const CATEGORY_BADGE_CLASSES: Readonly<Record<string, string>> = {
  DECISION_TIMING:
    'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
  EXECUTION_REACTION:
    'border-[var(--form-red-border)] bg-[var(--form-red-surface)] text-[var(--form-red-text)]',
  MIXED:
    'border-[var(--form-purple-border)] bg-[var(--form-purple-surface)] text-[var(--form-purple-text)]',
  CLEAN:
    'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
};

export function WarmupSummaryCard({
  mode,
  summary,
  feedback,
  dailyComparison = null,
  saving,
  onResume,
  onRestart,
  onSelectPhase,
}: WarmupSummaryCardProps) {
  return (
    <section
      data-testid="warmup-summary-card"
      className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {mode === 'PAUSED'
              ? 'Tu pulso actual (Tanda en pausa)'
              : feedback?.headline ?? `Tanda finalizada · ${summary.score} pts`}
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {feedback?.tierDisclaimer ?? WARMUP_TIER_DISCLAIMER}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {feedback ? (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                CATEGORY_BADGE_CLASSES[feedback.failureCategory] ?? ''
              }`}
            >
              {feedback.failureCategoryLabel}
            </span>
          ) : null}
          {saving ? (
            <span className="text-[11px] text-[var(--text-muted)]">Guardando récord...</span>
          ) : null}
        </div>
      </div>

      <div
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5"
        style={{ fontFamily: 'var(--font-mono), monospace' }}
      >
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <span className="font-sans text-[10px] text-[var(--text-muted)]">Puntaje</span>
          <p className="mt-1 text-base font-semibold tabular-nums text-[var(--text-primary)]">
            {Math.round(summary.score)}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <span className="font-sans text-[10px] text-[var(--text-muted)]">Supervivencia</span>
          <p className="mt-1 text-base font-semibold tabular-nums text-[var(--text-primary)]">
            {summary.survivalSec}s
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <span className="font-sans text-[10px] text-[var(--text-muted)]">Reacción med.</span>
          <p className="mt-1 text-base font-semibold tabular-nums text-[var(--form-blue-accent)]">
            {summary.avgReactionMs !== null ? `${summary.avgReactionMs} ms` : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <span className="font-sans text-[10px] text-[var(--text-muted)]">Esquive</span>
          <p className="mt-1 text-base font-semibold tabular-nums text-[var(--status-success-text)]">
            {summary.dodgeRate}%
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <span className="font-sans text-[10px] text-[var(--text-muted)]">Smite err.</span>
          <p className="mt-1 text-base font-semibold tabular-nums text-[var(--status-warning-text)]">
            {summary.avgSmiteErrorAbsHp !== null ? `±${summary.avgSmiteErrorAbsHp}` : '—'}
          </p>
        </div>
      </div>

      {feedback ? (
        <>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)]/45 p-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--status-success-text)]">
                En qué estuviste fino
              </h4>
              <ul className="mt-1.5 space-y-1 text-[12px] text-[var(--text-primary)]">
                {feedback.whatWentWell.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45 p-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--status-warning-text)]">
                Qué te falta pulir
              </h4>
              <ul className="mt-1.5 space-y-1 text-[12px] text-[var(--text-primary)]">
                {feedback.whatToImprove.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[var(--form-blue-border)] bg-[var(--form-blue-surface)]/65 p-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--form-blue-text)]">
                Siguiente paso sugerido
              </h4>
              <p className="mt-1.5 text-[12px] text-[var(--text-primary)]">
                {feedback.recommendedPhaseReason}
              </p>
              {feedback.recommendedPhase !== summary.phase ? (
                <button
                  type="button"
                  onClick={() => onSelectPhase(feedback.recommendedPhase)}
                  className="mt-2 rounded border border-[var(--form-blue-border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--form-blue-text)] hover:brightness-110"
                >
                  Ir a {feedback.recommendedPhase.replace('PHASE_', 'Fase ')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--text-primary)]">
                Tier de referencia actual: {feedback.tierProgress.currentTier.label}
              </span>
              {feedback.tierProgress.nextTier ? (
                <span className="tabular-nums text-[var(--text-secondary)]">
                  Próximo ({feedback.tierProgress.nextTier.label}):{' '}
                  {feedback.tierProgress.reactionGapMs !== null
                    ? `${feedback.tierProgress.reactionGapMs} ms · `
                    : ''}
                  {feedback.tierProgress.survivalGapSec}s
                  {feedback.tierProgress.smiteGapHp !== null
                    ? ` · ±${feedback.tierProgress.smiteGapHp} HP`
                    : ''}
                </span>
              ) : (
                <span className="text-[var(--form-blue-accent)]">Techo alcanzado</span>
              )}
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div
                className="h-full rounded-full bg-[var(--form-blue-accent)] transition-all"
                style={{ width: `${Math.max(4, feedback.tierProgress.progressPercent)}%` }}
              />
            </div>
          </div>
        </>
      ) : null}

      {dailyComparison ? (
        <div
          data-testid="warmup-daily-comparison"
          className="mt-3 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--status-warning-text)]">
              Duelo del día · Hoy vs Ayer
            </h4>
            <span
              className="text-[10px] tabular-nums text-[var(--text-muted)]"
              style={{ fontFamily: 'var(--font-mono), monospace' }}
            >
              {dailyComparison.todayKey} · semilla #{dailyComparison.todaySeed}
            </span>
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-primary)]">
            {dailyComparison.headline}
          </p>
          <div
            className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"
            style={{ fontFamily: 'var(--font-mono), monospace' }}
          >
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]">
              <span className="font-sans text-[10px] text-[var(--text-muted)]">
                Hoy ({dailyComparison.todayKey})
              </span>
              <p className="mt-0.5 text-[var(--text-primary)]">
                {dailyComparison.todayRecord
                  ? `${Math.round(dailyComparison.todayRecord.bestScore)} pts · ${dailyComparison.todayRecord.bestSurvivalSec}s${
                      dailyComparison.todayRecord.bestReactionMs !== null
                        ? ` · ${dailyComparison.todayRecord.bestReactionMs} ms`
                        : ''
                    }`
                  : 'Sin intentos todavía'}
              </p>
            </div>
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]">
              <span className="font-sans text-[10px] text-[var(--text-muted)]">
                Ayer ({dailyComparison.yesterdayKey})
              </span>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                {dailyComparison.yesterdayRecord
                  ? `${Math.round(dailyComparison.yesterdayRecord.bestScore)} pts · ${dailyComparison.yesterdayRecord.bestSurvivalSec}s${
                      dailyComparison.yesterdayRecord.bestReactionMs !== null
                        ? ` · ${dailyComparison.yesterdayRecord.bestReactionMs} ms`
                        : ''
                    }`
                  : 'Sin registro de ayer'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {mode === 'PAUSED' && onResume ? (
          <button
            type="button"
            onClick={onResume}
            className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)]"
          >
            Reanudar tanda
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRestart}
          className="rounded-md border border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] px-3.5 py-1.5 font-semibold text-[var(--form-blue-text)] hover:brightness-110"
        >
          Reintentar (R)
        </button>
      </div>
    </section>
  );
}
