'use client';

import type { BanAndPoolReport } from '@/engine/banAssistantEngine';
import type { SessionAnalysisReport } from '@/engine/sessionAnalysisEngine';

interface BanAndSessionPanelProps {
  banAssistant: BanAndPoolReport | null;
  sessionAnalysis: SessionAnalysisReport | null;
}

const STYLE_LABELS = {
  BLUE: 'Azul',
  PURPLE: 'Morado',
  RED: 'Rojo',
} as const;

export function BanAndSessionPanel({
  banAssistant,
  sessionAnalysis,
}: BanAndSessionPanelProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 6.5 Asistente de pool y bans */}
      <section
        data-testid="ban-assistant-panel"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs"
      >
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Asistente de pool y bans
        </h3>
        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
          Junglas contra los que rendís peor (ponderado por cantidad de partidas).
        </p>

        {banAssistant ? (
          <>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {banAssistant.styleBreakdown.map((s) => (
                <div
                  key={s.style}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-center"
                >
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {STYLE_LABELS[s.style]}
                  </p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {s.games > 0 ? `${s.winrate}%` : '—'}
                  </p>
                  <p className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    {s.games}p
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {banAssistant.banCandidates.slice(0, 8).map((c) => (
                <div
                  key={c.enemyJunglerId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                >
                  <div>
                    <strong className="text-[var(--text-primary)]">
                      {c.enemyJunglerName}
                    </strong>
                    {c.sampleWarning ? (
                      <p className="text-[10px] text-amber-200">
                        {c.sampleWarning}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`tabular-nums font-semibold ${
                      c.winrate < 45
                        ? 'text-rose-300'
                        : c.winrate >= 55
                          ? 'text-emerald-300'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {c.wins}W/{c.losses}L ({c.winrate}%)
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-2 text-[var(--text-muted)]">Cargando datos...</p>
        )}
      </section>

      {/* 6.6 Análisis de sesión */}
      <section
        data-testid="session-analysis-panel"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs"
      >
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Análisis de sesión (descriptivo)
        </h3>
        {sessionAnalysis ? (
          <>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {sessionAnalysis.disclaimer} ({sessionAnalysis.totalSessions} sesiones en {sessionAnalysis.totalMatches} SoloQ)
            </p>

            <h4 className="mt-3 text-[11px] font-semibold text-[var(--text-secondary)]">
              Por partidas seguidas
            </h4>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {sessionAnalysis.consecutiveBuckets.map((b) => (
                <div
                  key={b.bucket}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-center tabular-nums"
                >
                  <p className="text-[10px] text-[var(--text-muted)]">{b.bucket}</p>
                  <p className="font-bold text-[var(--text-primary)]">
                    {b.winrate !== null ? `${b.winrate}%` : '—'}
                  </p>
                  <p className="text-[10px] text-[var(--text-secondary)]">
                    {b.games}p · {b.medianDeaths ?? '—'}m
                  </p>
                </div>
              ))}
            </div>

            <h4 className="mt-3 text-[11px] font-semibold text-[var(--text-secondary)]">
              Por franja horaria (hora AR)
            </h4>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {sessionAnalysis.timeSlotBuckets.map((s) => (
                <div
                  key={s.slot}
                  className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 tabular-nums"
                >
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {s.label}
                  </span>
                  <strong className="text-[var(--text-primary)]">
                    {s.winrate !== null ? `${s.winrate}%` : '—'}{' '}
                    <span className="text-[10px] font-normal text-[var(--text-muted)]">
                      ({s.games}p)
                    </span>
                  </strong>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-2 text-[var(--text-muted)]">Cargando sesiones...</p>
        )}
      </section>
    </div>
  );
}
