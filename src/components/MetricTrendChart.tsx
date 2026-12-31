'use client';

import { useMemo, useState } from 'react';
import { buildMetricTrendSeries } from '@/engine/trendEngine';
import type {
  FocusMetricKey,
  NormalizedPersonalMatch,
  RoutinePlan,
} from '@/lib/personalCoachSchemas';

interface MetricTrendChartProps {
  matches: readonly NormalizedPersonalMatch[];
  routineHistory: RoutinePlan['history'];
  completedItemIds: ReadonlySet<number>;
}

const METRIC_OPTIONS: ReadonlyArray<{ key: FocusMetricKey; label: string }> = [
  { key: 'deaths', label: 'Muertes totales' },
  { key: 'deathsPre10', label: 'Muertes pre-10' },
  { key: 'csPerMin', label: 'CS / min' },
  { key: 'jungleCsAt10', label: 'CS jungla @10' },
  { key: 'firstItemMin', label: '1.º ítem (min)' },
  { key: 'goldDiffAt10', label: 'Dif. oro @10' },
  { key: 'killParticipation', label: 'KP %' },
];

export function MetricTrendChart({
  matches,
  routineHistory,
  completedItemIds,
}: MetricTrendChartProps) {
  const [metric, setMetric] = useState<FocusMetricKey>('deaths');
  const series = useMemo(
    () =>
      buildMetricTrendSeries({
        matches,
        metric,
        completedItemIds,
        routineHistory,
      }),
    [matches, metric, completedItemIds, routineHistory]
  );

  const width = 620;
  const height = 150;
  const padX = 28;
  const padY = 24;

  const vals = series.points.map((p) => p.value);
  const minVal = vals.length ? Math.min(...vals) : 0;
  const maxVal = vals.length ? Math.max(...vals) : 10;
  const span = Math.max(1, maxVal - minVal);

  const coords = series.points.map((pt, i) => {
    const x =
      series.points.length === 1
        ? width / 2
        : padX + (i / (series.points.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((pt.value - minVal) / span) * (height - padY * 2);
    return { x, y, pt };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <section
      data-testid="metric-trend-chart"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Tendencias en el Tiempo ({series.points.length} partidas)
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            Línea punteada ámbar = cambio de parche · Línea violeta = rotación de foco.
          </p>
        </div>
        <select
          aria-label="Métrica de tendencia"
          value={metric}
          onChange={(e) => setMetric(e.target.value as FocusMetricKey)}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
        >
          {METRIC_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {coords.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          No hay datos suficientes para graficar esta métrica.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-40 w-full min-w-[340px]"
            aria-label="Gráfico de tendencia temporal"
          >
            {series.patchChanges.map((m) => {
              const cx = coords[m.index]?.x ?? 0;
              return (
                <g key={`p-${m.index}-${m.label}`}>
                  <line
                    x1={cx}
                    y1={padY - 8}
                    x2={cx}
                    y2={height - padY}
                    stroke="#f59e0b"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                  <text x={cx + 3} y={14} fill="#fcd34d" fontSize="9">
                    v{m.label}
                  </text>
                </g>
              );
            })}
            {series.focusMarkers.map((m) => {
              const cx = coords[m.index]?.x ?? 0;
              return (
                <line
                  key={`f-${m.index}-${m.label}`}
                  x1={cx}
                  y1={padY}
                  x2={cx}
                  y2={height - padY}
                  stroke="#c084fc"
                  strokeWidth="1.5"
                  strokeDasharray="2 3"
                />
              );
            })}
            {coords.length >= 2 ? (
              <polyline
                points={polyline}
                fill="none"
                stroke="#2dd4bf"
                strokeWidth="2"
              />
            ) : null}
            {coords.map((c) => (
              <circle
                key={c.pt.matchKey}
                cx={c.x}
                cy={c.y}
                r="3.5"
                fill="#0b0f17"
                stroke="#2dd4bf"
                strokeWidth="1.8"
              >
                <title>{`${c.pt.matchKey} (${c.pt.dateLabel} · v${c.pt.patch}): ${c.pt.value}`}</title>
              </circle>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
