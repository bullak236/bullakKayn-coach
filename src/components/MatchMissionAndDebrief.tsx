'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MatchDebriefReport } from '@/engine/debriefEngine';
import type {
  MatchMissionRecord,
  MissionHistorySummary,
} from '@/engine/matchMissionEngine';

interface MissionApiResponse {
  active: MatchMissionRecord | null;
  suggested: Omit<MatchMissionRecord, 'id' | 'createdAt'>;
  history: MatchMissionRecord[];
  stats: MissionHistorySummary;
}

interface DebriefMatchOption {
  matchKey: string;
  win: boolean | null;
  enemyJunglerName: string;
  hasTimeline: boolean;
}

interface MatchMissionAndDebriefProps {
  debrief: MatchDebriefReport | null;
  availableMatches: DebriefMatchOption[];
  selectedMatchKey: string;
  onSelectMatchKey: (matchKey: string) => void;
}

export function MatchMissionAndDebrief({
  debrief,
  availableMatches,
  selectedMatchKey,
  onSelectMatchKey,
}: MatchMissionAndDebriefProps) {
  const [missionData, setMissionData] = useState<MissionApiResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMission = useCallback(async () => {
    const res = await fetch('/api/personal-coach/mission');
    if (res.ok) {
      setMissionData((await res.json()) as MissionApiResponse);
    }
  }, []);

  useEffect(() => {
    void loadMission();
  }, [loadMission]);

  const handleAction = async (action: 'accept_suggested' | 'dismiss') => {
    setBusy(true);
    try {
      const res = await fetch('/api/personal-coach/mission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        setMissionData((await res.json()) as MissionApiResponse);
      }
    } finally {
      setBusy(false);
    }
  };

  const active = missionData?.active ?? null;
  const suggested = missionData?.suggested ?? null;
  const lastGraded = missionData?.history.find(
    (m) => m.status === 'COMPLETED' || m.status === 'FAILED'
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 6.1 Misión de partida */}
      <section
        data-testid="match-mission-card"
        className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-4 text-xs lg:col-span-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-emerald-100">
            Misión de partida
          </h3>
          {missionData && missionData.stats.totalEvaluated > 0 ? (
            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-200">
              {missionData.stats.completed}/{missionData.stats.totalEvaluated} ({missionData.stats.completionRate}%) · racha {missionData.stats.currentStreak}
            </span>
          ) : null}
        </div>

        {active ? (
          <div className="mt-2.5 space-y-2">
            <p className="text-base font-bold text-[var(--text-primary)]">
              {active.title}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {active.description}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                Pendiente de tu próxima SoloQ
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAction('dismiss')}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Descartar
              </button>
            </div>
          </div>
        ) : suggested ? (
          <div className="mt-2.5 space-y-2">
            <p className="text-[11px] text-[var(--text-muted)]">
              Objetivo sugerido para tu próxima SoloQ:
            </p>
            <p className="text-base font-bold text-[var(--text-primary)]">
              {suggested.title}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {suggested.description}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('accept_suggested')}
              className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-40"
            >
              Activar misión
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[var(--text-muted)]">Cargando misión...</p>
        )}

        {lastGraded ? (
          <p className="mt-3 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-secondary)]">
            Última misión ({lastGraded.evaluatedMatchKey}):{' '}
            <strong
              className={
                lastGraded.status === 'COMPLETED'
                  ? 'text-emerald-300'
                  : 'text-rose-300'
              }
            >
              {lastGraded.status === 'COMPLETED' ? 'Cumplida' : 'No cumplida'}
            </strong>{' '}
            ({lastGraded.actualValue} vs meta {lastGraded.targetValue})
          </p>
        ) : null}
      </section>

      {/* 6.2 Debrief de 60 segundos */}
      <section
        data-testid="debrief-60s-card"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs lg:col-span-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Debrief de 60 segundos (ver en repetición)
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Las 3 muertes o decisiones más caras de la partida con su minuto exacto.
            </p>
          </div>
          {availableMatches.length > 0 ? (
            <select
              aria-label="Seleccionar partida para debrief"
              value={selectedMatchKey}
              onChange={(e) => onSelectMatchKey(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
            >
              {availableMatches.map((m) => (
                <option key={m.matchKey} value={m.matchKey}>
                  {m.matchKey} · vs {m.enemyJunglerName} · {m.win ? 'W' : m.win === false ? 'L' : '—'}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {!debrief ? (
          <p className="mt-3 text-[var(--text-muted)]">
            Todavía no hay partidas SoloQ cargadas para generar el debrief.
          </p>
        ) : debrief.status === 'REQUIRES_TIMELINE' ? (
          <p className="mt-3 rounded-md border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
            Esta partida no tiene timeline detallada (requiere Riot API).
          </p>
        ) : debrief.moments.length === 0 ? (
          <p className="mt-3 text-emerald-300">
            Partida limpia: no se detectaron muertes ni decisiones críticas en la timeline.
          </p>
        ) : (
          <ol className="mt-3 space-y-2">
            {debrief.moments.map((m) => (
              <li
                key={`${m.rank}-${m.timestampSec}`}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-rose-200">
                      {m.minuteLabel}
                    </span>
                    <strong className="text-[var(--text-primary)]">{m.title}</strong>
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    #{m.rank}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {m.evidence}
                </p>
                <p className="mt-0.5 text-[11px] text-sky-200">
                  En replay: {m.replayQuestion}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
