'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';
import type { PostMatchNarrativeReport } from '@/lib/postMatchNarrator';

interface MatchNarrativeCardProps {
  matches: NormalizedPersonalMatch[];
  enemyNamesByMatchKey: ReadonlyMap<string, string>;
  hasGeminiApiKey: boolean;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderWithReplayPills(text: string) {
  const parts = text.split(/(\b\d{1,2}:\d{2}\b)/g);
  return parts.map((part, idx) =>
    /^\d{1,2}:\d{2}$/.test(part) ? (
      <span
        key={idx}
        className="mx-0.5 inline-flex items-center rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0 font-mono text-[11px] font-semibold tabular-nums text-amber-200"
      >
        {part}
      </span>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  );
}

export function MatchNarrativeCard({
  matches,
  enemyNamesByMatchKey,
  hasGeminiApiKey,
}: MatchNarrativeCardProps) {
  const selectableMatches = useMemo(() => {
    const sorted = [...matches].sort(
      (a, b) => (b.gameCreation ?? 0) - (a.gameCreation ?? 0)
    );
    const soloq = sorted.filter((m) => m.queueBucket === 'SOLOQ' && !m.isRemake);
    const pool = soloq.length > 0 ? soloq : sorted.filter((m) => !m.isRemake);
    return pool.slice(0, 15);
  }, [matches]);

  const [selectedMatchKey, setSelectedMatchKey] = useState<string>('');
  const [report, setReport] = useState<PostMatchNarrativeReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectableMatches.length === 0) return;
    if (
      !selectedMatchKey ||
      !selectableMatches.some((m) => m.matchKey === selectedMatchKey)
    ) {
      setSelectedMatchKey(selectableMatches[0]!.matchKey);
    }
  }, [selectableMatches, selectedMatchKey]);

  const handleAnalyze = async () => {
    if (selectableMatches.length === 0 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/personal-coach/match-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          selectedMatchKey ? { matchKey: selectedMatchKey } : {}
        ),
      });
      const data = (await res.json()) as {
        report?: PostMatchNarrativeReport;
        error?: string;
      };
      if (!res.ok || !data.report) {
        setError(data.error ?? 'No se pudo generar el resumen de esta partida.');
        return;
      }
      setReport(data.report);
    } catch {
      setError('No se pudo conectar con el servidor local.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      data-testid="match-narrative-card"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Resumen de tu partida
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Elegí una partida y obtené en un clic qué hiciste bien, qué te costó y qué ajustar en la próxima.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectableMatches.length > 0 ? (
            <select
              aria-label="Seleccionar partida para analizar"
              value={selectedMatchKey}
              onChange={(e) => setSelectedMatchKey(e.target.value)}
              className="max-w-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {selectableMatches.map((m) => {
                const outcome =
                  m.win === true ? 'Victoria' : m.win === false ? 'Derrota' : 'Partida';
                const enemy =
                  enemyNamesByMatchKey.get(m.matchKey) ?? 'Jungla rival';
                const kda = `${m.stats.kills ?? '—'}/${m.stats.deaths ?? '—'}/${
                  m.stats.assists ?? '—'
                }`;
                return (
                  <option key={m.matchKey} value={m.matchKey}>
                    {outcome} · vs {enemy} · {kda} · {formatDuration(m.gameDurationSec)}
                  </option>
                );
              })}
            </select>
          ) : null}

          <button
            type="button"
            disabled={loading || selectableMatches.length === 0}
            onClick={() => void handleAnalyze()}
            className="rounded-md border border-sky-400/60 bg-sky-500/20 px-3.5 py-1.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-40"
          >
            {loading
              ? 'Analizando partida...'
              : hasGeminiApiKey
                ? 'Analizar esta partida'
                : 'Generar resumen'}
          </button>
        </div>
      </div>

      {selectableMatches.length === 0 ? (
        <p className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs text-[var(--text-muted)]">
          Todavía no hay partidas guardadas en tu historial local. Sincronizá tus partidas desde{' '}
          <strong className="text-[var(--text-secondary)]">Resumen</strong> para analizar tu última SoloQ.
        </p>
      ) : null}

      {error ? (
        <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/25 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      {!report && selectableMatches.length > 0 && !loading ? (
        <div className="mt-4 rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-4 text-xs text-[var(--text-muted)]">
          Apretá <strong className="text-[var(--text-primary)]">Analizar esta partida</strong> para leer el resumen completo en español claro, con los minutos exactos para revisar en el replay.
        </div>
      ) : null}

      {report ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <p className="text-sm font-medium leading-relaxed text-[var(--text-primary)]">
              {renderWithReplayPills(report.headline)}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums text-[var(--text-secondary)]">
                {report.matchSummary.kdaText} · {report.matchSummary.durationLabel}
                {report.matchSummary.csPerMin !== null
                  ? ` · ${report.matchSummary.csPerMin} CS/min`
                  : ''}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 font-medium ${
                  report.source === 'GEMINI'
                    ? 'border border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {report.source === 'GEMINI'
                  ? 'Coach IA · verificado'
                  : 'Resumen verificado'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-3.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                Lo que hiciste bien
              </h4>
              <ul className="mt-2 space-y-2 text-[13px] leading-relaxed text-[var(--text-primary)]">
                {report.whatWentWell.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span>{renderWithReplayPills(item)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-3.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                Lo que te costó la partida
              </h4>
              <ul className="mt-2 space-y-2 text-[13px] leading-relaxed text-[var(--text-primary)]">
                {report.whatCostTheGame.map((item, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{renderWithReplayPills(item)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-lg border border-sky-400/35 bg-sky-950/20 p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-sky-300">
              Para tu próxima partida
            </h4>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-primary)]">
              {renderWithReplayPills(report.nextGameFocus)}
            </p>
          </div>

          <p className="text-[11px] text-[var(--text-muted)]">
            {report.precisionNote}
          </p>
        </div>
      ) : null}
    </section>
  );
}
