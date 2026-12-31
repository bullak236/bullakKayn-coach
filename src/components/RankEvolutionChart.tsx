'use client';

import { useState } from 'react';
import type { RankedQueueType, RankSnapshot } from '@/lib/personalCoachSchemas';

interface RankEvolutionChartProps {
  soloq: readonly RankSnapshot[];
  flex: readonly RankSnapshot[];
  hasRiotApiKey: boolean;
  onCaptureNow: () => Promise<void>;
}

export function RankEvolutionChart({
  soloq,
  flex,
  hasRiotApiKey,
  onCaptureNow,
}: RankEvolutionChartProps) {
  const [queue, setQueue] = useState<RankedQueueType>('RANKED_SOLO_5x5');
  const [capturing, setCapturing] = useState(false);

  const series = queue === 'RANKED_SOLO_5x5' ? soloq : flex;
  const latest = series.length > 0 ? series[series.length - 1]! : null;
  const first = series.length > 0 ? series[0]! : null;
  const deltaLp =
    latest && first ? latest.totalLpIndex - first.totalLpIndex : null;

  const width = 560;
  const height = 136;
  const padX = 28;
  const padY = 20;

  const minY = series.length
    ? Math.min(...series.map((s) => s.totalLpIndex)) - 25
    : 0;
  const maxY = series.length
    ? Math.max(...series.map((s) => s.totalLpIndex)) + 25
    : 100;
  const rangeY = Math.max(50, maxY - minY);

  const points = series.map((snap, idx) => {
    const x =
      series.length === 1
        ? width / 2
        : padX + (idx / (series.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((snap.totalLpIndex - minY) / rangeY) * (height - padY * 2);
    return { x, y, snap };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <section
      data-testid="rank-evolution-chart"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Evolución de Rango y LP
          </h3>
          {latest ? (
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              Actual: <strong className="text-[var(--text-primary)]">{latest.tier} {latest.rank} · {latest.leaguePoints} LP</strong> ({latest.wins}W / {latest.losses}L)
              {deltaLp !== null && series.length > 1
                ? ` · Δ ${deltaLp >= 0 ? `+${deltaLp}` : deltaLp} LP`
                : ''}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Sin fotos de LP todavía para esta cola.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setQueue('RANKED_SOLO_5x5')}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
              queue === 'RANKED_SOLO_5x5'
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            SoloQ ({soloq.length})
          </button>
          <button
            type="button"
            onClick={() => setQueue('RANKED_FLEX_SR')}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
              queue === 'RANKED_FLEX_SR'
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            Flex ({flex.length})
          </button>
          <button
            type="button"
            disabled={!hasRiotApiKey || capturing}
            onClick={() => {
              setCapturing(true);
              void onCaptureNow().finally(() => setCapturing(false));
            }}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            {capturing ? 'Guardando...' : 'Foto LP ahora'}
          </button>
        </div>
      </div>

      {points.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {hasRiotApiKey
            ? 'Tocá "Foto LP ahora" o sincronizá con Riot API para empezar a graficar tu curva de LP.'
            : 'Requiere RIOT_API_KEY en Conexiones para capturar fotos desde league-v4.'}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-36 w-full min-w-[320px]"
            aria-label="Gráfico de evolución de LP"
          >
            <line
              x1={padX}
              y1={height - padY}
              x2={width - padX}
              y2={height - padY}
              stroke="rgba(148,163,184,0.2)"
              strokeWidth="1"
            />
            {points.length >= 2 ? (
              <polyline
                points={polyline}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {points.map((pt) => (
              <g key={pt.snap.id}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4.5"
                  fill="#0b0f17"
                  stroke="#38bdf8"
                  strokeWidth="2"
                >
                  <title>
                    {`${pt.snap.tier} ${pt.snap.rank} · ${pt.snap.leaguePoints} LP (${pt.snap.wins}W/${pt.snap.losses}L) · ${new Date(pt.snap.capturedAt).toLocaleString('es-AR')}`}
                  </title>
                </circle>
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
