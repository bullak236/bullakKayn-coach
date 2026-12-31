'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  OtpComparisonResult,
  OtpMinutePoint,
} from '@/engine/otpComparisonEngine';
import type { KaynForm, MapSide } from '@/engine/types';

interface OtpComparisonPanelProps {
  hasRiotApiKey: boolean;
  onOtpPointsChange?: (points: OtpMinutePoint[]) => void;
}

interface OtpTimelinesApiResponse {
  synced: boolean;
  syncedAt: string | null;
  patchVersion: string;
  poolSize: number;
  distinctOtpsCount: number;
  totalCachedOtpMatches: number;
  hasRiotApiKey: boolean;
  availableEnemyJunglers: Array<{ id: number; name: string }>;
  availablePatches: string[];
  comparison: OtpComparisonResult;
}

export function OtpComparisonPanel({
  hasRiotApiKey,
  onOtpPointsChange,
}: OtpComparisonPanelProps) {
  const [style, setStyle] = useState<KaynForm | 'ALL'>('ALL');
  const [mapSide, setMapSide] = useState<MapSide | 'ALL'>('ALL');
  const [enemyJunglerId, setEnemyJunglerId] = useState<string>('');
  const [patchFilter, setPatchFilter] = useState<string>('');
  const [poolSize, setPoolSize] = useState<number>(8);
  const [data, setData] = useState<OtpTimelinesApiResponse | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadComparison = useCallback(async () => {
    const query = new URLSearchParams({ style, mapSide });
    if (enemyJunglerId) query.set('enemyJunglerId', enemyJunglerId);
    if (patchFilter) query.set('patch', patchFilter);
    const res = await fetch(`/api/otp-timelines?${query.toString()}`);
    if (!res.ok) return;
    const json = (await res.json()) as OtpTimelinesApiResponse;
    setData(json);
    if (typeof json.poolSize === 'number') setPoolSize(json.poolSize);
    onOtpPointsChange?.(json.comparison.otpMinutePoints);
  }, [style, mapSide, enemyJunglerId, patchFilter, onOtpPointsChange]);

  useEffect(() => {
    void loadComparison();
  }, [loadComparison]);

  const handleSync = async () => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/otp-timelines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ poolSize }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(body.error ?? 'No se pudieron sincronizar los OTPs.');
        return;
      }
      await loadComparison();
    } catch {
      setErrorMsg('Error de red al sincronizar timelines OTP.');
    } finally {
      setSyncing(false);
    }
  };

  const comp = data?.comparison;

  return (
    <section
      data-testid="otp-comparison-panel"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Referencia de OTPs de elo alto (anonimizada)
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            {comp
              ? `Tus partidas: ${comp.mySampleSize} · OTPs: ${comp.otpSampleSize} partidas de ${comp.distinctOtpsCount} jugador(es)`
              : 'Cargando comparación...'}
            {data?.syncedAt
              ? ` · Sync: ${new Date(data.syncedAt).toLocaleString('es-AR')}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <select
            aria-label="Filtrar estilo OTP"
            value={style}
            onChange={(e) => setStyle(e.target.value as KaynForm | 'ALL')}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Todas las formas</option>
            <option value="PURPLE">Morado</option>
            <option value="RED">Rojo</option>
            <option value="BLUE">Azul</option>
          </select>
          <select
            aria-label="Filtrar jungla rival OTP"
            value={enemyJunglerId}
            onChange={(e) => setEnemyJunglerId(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="">Todos los junglas</option>
            {(data?.availableEnemyJunglers ?? []).map((jg) => (
              <option key={jg.id} value={String(jg.id)}>
                vs {jg.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar parche OTP"
            value={patchFilter}
            onChange={(e) => setPatchFilter(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="">Todos los parches</option>
            {(data?.availablePatches ?? []).map((p) => (
              <option key={p} value={p}>
                Parche {p}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar lado OTP"
            value={mapSide}
            onChange={(e) => setMapSide(e.target.value as MapSide | 'ALL')}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">Ambos lados</option>
            <option value="BLUE_SIDE">Lado Azul</option>
            <option value="RED_SIDE">Lado Rojo</option>
          </select>
          <select
            aria-label="Tamaño de muestra OTP"
            value={String(poolSize)}
            onChange={(e) => setPoolSize(Number(e.target.value))}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            <option value="4">Pool: 4 OTPs</option>
            <option value="8">Pool: 8 OTPs</option>
            <option value="12">Pool: 12 OTPs</option>
            <option value="18">Pool: 18 OTPs</option>
          </select>
          <button
            type="button"
            disabled={!hasRiotApiKey || syncing}
            onClick={() => void handleSync()}
            className="rounded-md border border-purple-400/50 bg-purple-500/20 px-2.5 py-1 text-[11px] font-semibold text-purple-100 hover:bg-purple-500/30 disabled:opacity-40"
          >
            {syncing ? 'Sincronizando...' : 'Sincronizar OTPs'}
          </button>
        </div>
      </div>

      {errorMsg ? (
        <p className="mt-2 rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200">
          {errorMsg}
        </p>
      ) : null}

      {comp?.sampleWarning ? (
        <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-950/25 px-2.5 py-1.5 text-[11px] text-amber-200">
          {comp.sampleWarning}
        </p>
      ) : null}

      {comp ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase text-[var(--text-muted)]">
              <tr>
                <th className="py-1.5 pr-3">Métrica (mediana)</th>
                <th className="py-1.5 pr-3">Vos</th>
                <th className="py-1.5 pr-3">OTPs</th>
                <th className="py-1.5">Brecha (vos − OTP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/60">
              {comp.metrics.map((row) => {
                const good =
                  row.delta === null
                    ? null
                    : row.direction === 'HIGHER_IS_BETTER'
                      ? row.delta >= 0
                      : row.delta <= 0;
                return (
                  <tr key={row.key}>
                    <td className="py-1.5 pr-3 font-medium text-[var(--text-primary)]">
                      {row.label}
                    </td>
                    <td className="py-1.5 pr-3 text-[var(--text-secondary)]">
                      {row.mine ?? '—'}
                    </td>
                    <td className="py-1.5 pr-3 text-purple-200">
                      {row.otp ?? '—'}
                    </td>
                    <td
                      className={`py-1.5 font-semibold ${
                        good === null
                          ? 'text-[var(--text-muted)]'
                          : good
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                      }`}
                    >
                      {row.delta === null
                        ? '—'
                        : row.delta > 0
                          ? `+${row.delta}`
                          : String(row.delta)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
