'use client';

import { useMemo, useState } from 'react';
import {
  buildMapTelemetry,
  type MapTelemetryFilters,
} from '@/engine/mapTelemetryEngine';
import type { OtpMinutePoint } from '@/engine/otpComparisonEngine';
import type { JungleMapNodesFile } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

interface MatchMapTelemetryProps {
  minimapUrl: string;
  mapNodes: JungleMapNodesFile;
  matches: readonly NormalizedPersonalMatch[];
  otpMinutePoints?: readonly OtpMinutePoint[];
}

export function MatchMapTelemetry({
  minimapUrl,
  mapNodes,
  matches,
  otpMinutePoints = [],
}: MatchMapTelemetryProps) {
  const [showOtpOverlay, setShowOtpOverlay] = useState(true);
  const [filters, setFilters] = useState<MapTelemetryFilters>({
    style: 'ALL',
    mapSide: 'ALL',
    outcome: 'ALL',
    phase: 'ALL',
  });

  const telemetry = useMemo(
    () => buildMapTelemetry(matches, mapNodes, filters),
    [matches, mapNodes, filters]
  );

  const routePath = telemetry.earlyRoutePoints
    .map((p) => `${p.svgX},${p.svgY}`)
    .join(' ');

  return (
    <section
      data-testid="match-map-telemetry"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Telemetría de Mapa ({telemetry.filteredMatchCount} partidas)
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {telemetry.earlyRouteDisclaimer} {telemetry.wardsDisclaimer}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <select
            aria-label="Filtrar por estilo"
            value={filters.style}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                style: e.target.value as MapTelemetryFilters['style'],
              }))
            }
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Todas las formas</option>
            <option value="BLUE">Azul</option>
            <option value="PURPLE">Morado</option>
            <option value="RED">Rojo</option>
          </select>

          <select
            aria-label="Filtrar por lado"
            value={filters.mapSide}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                mapSide: e.target.value as MapTelemetryFilters['mapSide'],
              }))
            }
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Ambos lados</option>
            <option value="BLUE_SIDE">Lado Azul</option>
            <option value="RED_SIDE">Lado Rojo</option>
          </select>

          <select
            aria-label="Filtrar por resultado"
            value={filters.outcome}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                outcome: e.target.value as MapTelemetryFilters['outcome'],
              }))
            }
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Wins + Losses</option>
            <option value="WIN">Victorias</option>
            <option value="LOSS">Derrotas</option>
          </select>

          <select
            aria-label="Filtrar por tramo"
            value={filters.phase}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                phase: e.target.value as MapTelemetryFilters['phase'],
              }))
            }
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Toda la partida</option>
            <option value="EARLY">Early (0–10)</option>
            <option value="MID">Mid (10–25)</option>
            <option value="LATE">Late (25+)</option>
          </select>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="relative aspect-square w-full max-w-[420px] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-slate-950 lg:col-span-6">
          <img
            src={minimapUrl}
            alt="Minimapa de la Grieta del Invocador"
            className="h-full w-full object-cover opacity-85"
          />
          <svg
            viewBox="0 0 1000 1000"
            className="absolute inset-0 h-full w-full"
            aria-label="Overlay de telemetría de partida"
          >
            {/* Heatmap ONLY when >= 10 filtered matches */}
            {telemetry.heatmapEnabled
              ? telemetry.heatmapCells.map((cell) => (
                  <rect
                    key={`${cell.gx}-${cell.gy}`}
                    x={cell.gx * 100}
                    y={cell.gy * 100}
                    width={100}
                    height={100}
                    fill="#f43f5e"
                    fillOpacity={Math.min(0.55, 0.12 + cell.intensity * 0.43)}
                  />
                ))
              : null}

            {/* Early route polyline (min 1-6) */}
            {telemetry.earlyRoutePoints.length >= 2 ? (
              <polyline
                points={routePath}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="8"
                strokeDasharray="18 14"
                strokeLinecap="round"
              />
            ) : null}

            {telemetry.earlyRoutePoints.map((pt) => (
              <g key={`er-${pt.minute}`}>
                <circle
                  cx={pt.svgX}
                  cy={pt.svgY}
                  r="22"
                  fill="#0b0f17"
                  stroke="#38bdf8"
                  strokeWidth="5"
                />
                <text
                  x={pt.svgX}
                  y={pt.svgY + 7}
                  textAnchor="middle"
                  fill="#e0f2fe"
                  fontSize="22"
                  fontWeight="700"
                >
                  {pt.minute}
                </text>
              </g>
            ))}

            {/* Discrete OTP minute markers (O1..O6) — NO polyline so we never fake the path */}
            {showOtpOverlay &&
              otpMinutePoints.map((pt) => (
                <g key={`otp-m-${pt.minute}`}>
                  <circle
                    cx={pt.svgX}
                    cy={pt.svgY}
                    r="20"
                    fill="#3b0764"
                    fillOpacity="0.9"
                    stroke="#c084fc"
                    strokeWidth="4"
                  >
                    <title>{`OTP min ${pt.minute} (muestra: ${pt.sampleSize})`}</title>
                  </circle>
                  <text
                    x={pt.svgX}
                    y={pt.svgY + 6}
                    textAnchor="middle"
                    fill="#f3e8ff"
                    fontSize="16"
                    fontWeight="700"
                  >
                    O{pt.minute}
                  </text>
                </g>
              ))}

            {/* Kills (emerald dots) */}
            {telemetry.kills.map((pt, idx) => (
              <circle
                key={`k-${pt.matchKey}-${idx}`}
                cx={pt.svgX}
                cy={pt.svgY}
                r="10"
                fill="#10b981"
                stroke="#064e3b"
                strokeWidth="3"
              >
                <title>{pt.label}</title>
              </circle>
            ))}

            {/* Objectives (amber diamonds) */}
            {telemetry.objectives.map((pt, idx) => (
              <polygon
                key={`o-${pt.matchKey}-${idx}`}
                points={`${pt.svgX},${pt.svgY - 14} ${pt.svgX + 14},${pt.svgY} ${pt.svgX},${pt.svgY + 14} ${pt.svgX - 14},${pt.svgY}`}
                fill="#f59e0b"
                stroke="#451a03"
                strokeWidth="3"
              >
                <title>{pt.label}</title>
              </polygon>
            ))}

            {/* Deaths (rose dots) */}
            {telemetry.deaths.map((pt, idx) => (
              <circle
                key={`d-${pt.matchKey}-${idx}`}
                cx={pt.svgX}
                cy={pt.svgY}
                r="12"
                fill="#f43f5e"
                stroke="#4c0519"
                strokeWidth="3"
              >
                <title>{pt.label}</title>
              </circle>
            ))}
          </svg>
        </div>

        <div className="space-y-3 text-xs lg:col-span-6">
          <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              Ruta min 1–6
            </span>
            {otpMinutePoints.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-purple-200">
                <input
                  type="checkbox"
                  checked={showOtpOverlay}
                  onChange={(e) => setShowOtpOverlay(e.target.checked)}
                />
                <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
                Puntos OTP (O1–O6)
              </label>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Kills ({telemetry.kills.length})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Muertes ({telemetry.deaths.length})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rotate-45 bg-amber-500" />
              Objetivos ({telemetry.objectives.length})
            </span>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <p className="font-semibold text-[var(--text-primary)]">
              Heatmap acumulado:{' '}
              {telemetry.heatmapEnabled
                ? 'Activo (≥10 partidas)'
                : 'Desactivado (<10 partidas, mostrando puntos sueltos)'}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <p className="font-semibold text-[var(--text-primary)]">
              Campamentos inferidos (última partida con timeline)
            </p>
            {telemetry.inferredCamps.length === 0 ? (
              <p className="mt-1 text-[var(--text-muted)]">
                Todavía no hay saltos de `jungleMinionsKilled` en las partidas filtradas.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {telemetry.inferredCamps.map((c, idx) => (
                  <li
                    key={`${c.nodeId}-${idx}`}
                    className="flex items-center justify-between gap-2 text-[var(--text-secondary)]"
                  >
                    <span>
                      min {c.minute}: <strong className="text-[var(--text-primary)]">{c.label}</strong> (+{c.csDelta} CS)
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        c.confidence === 'ALTA'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : c.confidence === 'MEDIA'
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      Confianza {c.confidence}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
