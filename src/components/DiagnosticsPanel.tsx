'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PatchDiffReport } from '@/engine/patchDiffDetector';
import type { DiagnosticsSnapshot } from '@/lib/connectionVerifier';

interface PatchDiffResponse {
  available: boolean;
  cachedVersions?: string[];
  comparedAgainstPrevious?: boolean;
  message: string | null;
  diff: PatchDiffReport | null;
}

function StatusDot({ level }: { level: 'green' | 'amber' | 'red' }) {
  const cls =
    level === 'green'
      ? 'bg-emerald-400'
      : level === 'amber'
        ? 'bg-amber-400'
        : 'bg-rose-500';
  return <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${cls}`} />;
}

export function DiagnosticsPanel() {
  const [diag, setDiag] = useState<DiagnosticsSnapshot | null>(null);
  const [patchDiff, setPatchDiff] = useState<PatchDiffResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [diagRes, diffRes] = await Promise.all([
        fetch('/api/diagnostics'),
        fetch('/api/patch-diff'),
      ]);
      if (diagRes.ok) {
        setDiag((await diagRes.json()) as DiagnosticsSnapshot);
      }
      if (diffRes.ok) {
        setPatchDiff((await diffRes.json()) as PatchDiffResponse);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section
      data-testid="diagnostics-panel"
      className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Diagnóstico del Sistema
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Estado real de cada subsistema, claves y rutas locales efectivas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-sky-400/60 disabled:opacity-50"
        >
          {loading ? 'Revisando...' : 'Actualizar'}
        </button>
      </div>

      {!diag ? (
        <p className="text-xs text-[var(--text-muted)]">Cargando diagnóstico...</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {/* LCU */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot level={diag.lcu.status === 'OK' ? 'green' : 'amber'} />
              Cliente de LoL (LCU)
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">{diag.lcu.message}</p>
          </div>

          {/* History */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot level={diag.history.totalMatches > 0 ? 'green' : 'amber'} />
              Historial Personal
            </div>
            <p className="mt-1 tabular-nums text-[var(--text-secondary)]">
              {diag.history.totalMatches} partidas (LCU: {diag.history.lcuMatches}, Riot API: {diag.history.riotApiMatches}, con timeline: {diag.history.withTimelineCount}).
            </p>
          </div>

          {/* Riot API */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot
                level={
                  !diag.riotApi.configured
                    ? 'amber'
                    : diag.riotApi.expiryStatus.isExpired
                      ? 'red'
                      : 'green'
                }
              />
              Riot API ({diag.riotApi.keyType === 'PERSONAL' ? 'Personal permanente' : 'Dev 24 h'})
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">
              {diag.riotApi.configured
                ? diag.riotApi.resolvedAccount
                  ? `Vinculada a ${diag.riotApi.resolvedAccount.gameName}#${diag.riotApi.resolvedAccount.tagLine} (${diag.riotApi.resolvedAccount.region}).`
                  : 'Clave configurada. Cargá tu Riot ID en Conexiones para resolver el PUUID.'
                : 'Sin clave cargada (opcional para timelines completas y OTPs).'}
            </p>
          </div>

          {/* Gemini API */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot level={diag.geminiApi.configured ? 'green' : 'amber'} />
              Gemini API
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">
              {diag.geminiApi.configured
                ? `Clave configurada (formato ${diag.geminiApi.keyFormat}).`
                : 'Sin clave cargada (usa fallback determinístico).'}
            </p>
          </div>

          {/* Auto-capture */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot level={diag.autoCapture.enabled ? 'green' : 'amber'} />
              Captura Automática
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">
              {diag.autoCapture.enabled
                ? 'Activa al arrancar el servidor (solo lectura post-partida).'
                : 'Desactivada (podés activarla en Coach Personal).'}
            </p>
          </div>

          {/* Patch & Backup */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot
                level={
                  diag.patch.patchVersion && !diag.patch.guardian?.needsReview
                    ? 'green'
                    : 'amber'
                }
              />
              Parche y Caché Local
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">
              {diag.patch.patchVersion
                ? `Parche ${diag.patch.patchVersion} (${diag.patch.dataFreshness}) · ${diag.patch.championCount} campeones · ${diag.patch.itemCount} ítems.`
                : 'No disponible.'}
            </p>
            {diag.patch.guardian?.needsReview ? (
              <p className="mt-1 text-[11px] text-amber-200">
                {diag.patch.guardian.summary}
              </p>
            ) : null}
          </div>

          {/* Backup & Effective paths */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs md:col-span-2 lg:col-span-3">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <StatusDot level={diag.paths.insideStandalone ? 'red' : 'green'} />
              Rutas Efectivas y Último Respaldo
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5 font-mono text-[11px] text-[var(--text-secondary)] sm:grid-cols-2">
              <p>
                <strong>.env.local:</strong> {diag.paths.envLocalPath}{' '}
                ({diag.paths.envLocalExists ? 'existe' : 'se creará al guardar'})
              </p>
              <p>
                <strong>data/:</strong> {diag.paths.dataDir}
              </p>
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Último respaldo:{' '}
              {diag.backup.lastBackupAt
                ? new Date(diag.backup.lastBackupAt).toLocaleString('es-AR')
                : 'Todavía no exportaste ningún respaldo.'}
              {diag.paths.insideStandalone
                ? ' · ADVERTENCIA: alguna ruta quedó apuntando dentro de .next/standalone.'
                : ' · Rutas fuera de .next/standalone (correcto).'}
            </p>
          </div>

          {/* Patch 27.1 Diff Detector */}
          {patchDiff ? (
            <div
              data-testid="patch-diff-card"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs md:col-span-2 lg:col-span-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--text-primary)]">
                <div className="flex items-center gap-2">
                  <StatusDot
                    level={
                      patchDiff.diff?.severity === 'MAJOR_SEASON_RESET'
                        ? 'red'
                        : patchDiff.diff?.severity === 'MINOR'
                          ? 'amber'
                          : 'green'
                    }
                  />
                  Detector de Cambios de Parche (preparado para 27.1)
                </div>
                {patchDiff.cachedVersions?.length ? (
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    Cacheados: {patchDiff.cachedVersions.join(', ')}
                  </span>
                ) : null}
              </div>
              {patchDiff.message ? (
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {patchDiff.message}
                </p>
              ) : patchDiff.diff ? (
                <div className="mt-1.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
                  <p>
                    Comparación: <strong>{patchDiff.diff.previousPatch}</strong> →{' '}
                    <strong>{patchDiff.diff.nextPatch}</strong> · Severidad:{' '}
                    <strong>{patchDiff.diff.severity}</strong> · Ítems:{' '}
                    {patchDiff.diff.itemsChanged.length} · Habilidades Kayn:{' '}
                    {patchDiff.diff.kaynSpellsChanged.length} · Runas:{' '}
                    {patchDiff.diff.runesChanged.length}
                  </p>
                  {patchDiff.diff.checklistFor27_1.length > 0 ? (
                    <ul className="list-disc pl-4 text-amber-200">
                      {patchDiff.diff.checklistFor27_1.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
