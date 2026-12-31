'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CeilingToolsPanel } from '@/components/CeilingToolsPanel';
import { CoachChatPanel } from '@/components/CoachChatPanel';
import { DeathReviewQueue } from '@/components/DeathReviewQueue';
import { MatchMapTelemetry } from '@/components/MatchMapTelemetry';
import { MetricTrendChart } from '@/components/MetricTrendChart';
import { OtpComparisonPanel } from '@/components/OtpComparisonPanel';
import { RankEvolutionChart } from '@/components/RankEvolutionChart';
import type { OtpMinutePoint } from '@/engine/otpComparisonEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { JungleMapNodesFile, KaynForm } from '@/engine/types';
import type { PersonalAiReviewResponse } from '@/lib/personalAiReview';
import type {
  CoachBenchmarksFile,
  DeathCauseTag,
  HistoricalImportJobState,
  NormalizedPersonalMatch,
  PersonalCoachSettings,
  PersonalTransform,
  QueueBucket,
  RankSnapshot,
} from '@/lib/personalCoachSchemas';

interface PersonalCoachDashboardProps {
  minimapUrl: string;
  mapNodes: JungleMapNodesFile;
  hasRiotApiKey: boolean;
  hasGeminiApiKey: boolean;
  onDiagnosisLoaded?: (diag: PersonalCoachDiagnosis) => void;
}

const DEATH_TAG_LABELS: Readonly<Record<DeathCauseTag, string>> = {
  INVADE_SIN_INFO: 'Invade sin info',
  GANK_FORZADO: 'Gank forzado',
  PELEA_OBJETIVO: 'Pelea por objetivo',
  UNO_V_UNO_SIN_FORMA: '1v1 sin forma',
  SOBRE_EXTENSION: 'Sobre-extensión',
};

export function PersonalCoachDashboard({
  minimapUrl,
  mapNodes,
  hasRiotApiKey,
  hasGeminiApiKey,
  onDiagnosisLoaded,
}: PersonalCoachDashboardProps) {
  const [queueFilter, setQueueFilter] = useState<QueueBucket | 'ALL'>('SOLOQ');
  const [seasonFilter, setSeasonFilter] = useState<string>('ALL');
  const [patchFilter, setPatchFilter] = useState<string>('');
  const [matches, setMatches] = useState<NormalizedPersonalMatch[]>([]);
  const [diagnosis, setDiagnosis] = useState<PersonalCoachDiagnosis | null>(null);
  const [settings, setSettings] = useState<PersonalCoachSettings | null>(null);
  const [benchmarks, setBenchmarks] = useState<CoachBenchmarksFile | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [aiReview, setAiReview] = useState<PersonalAiReviewResponse | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [showPostGame, setShowPostGame] = useState(true);
  const [soloqSnapshots, setSoloqSnapshots] = useState<RankSnapshot[]>([]);
  const [flexSnapshots, setFlexSnapshots] = useState<RankSnapshot[]>([]);
  const [importJob, setImportJob] = useState<
    (HistoricalImportJobState & { isRunningInMemory?: boolean }) | null
  >(null);
  const [otpMinutePoints, setOtpMinutePoints] = useState<OtpMinutePoint[]>([]);

  const loadRankAndImport = useCallback(async () => {
    const [rankRes, importRes] = await Promise.all([
      fetch('/api/personal-coach/rank-history'),
      fetch('/api/personal-coach/import'),
    ]);
    if (rankRes.ok) {
      const rData = (await rankRes.json()) as {
        soloq: RankSnapshot[];
        flex: RankSnapshot[];
      };
      setSoloqSnapshots(rData.soloq ?? []);
      setFlexSnapshots(rData.flex ?? []);
    }
    if (importRes.ok) {
      setImportJob(
        (await importRes.json()) as HistoricalImportJobState & {
          isRunningInMemory?: boolean;
        }
      );
    }
  }, []);

  const loadAll = useCallback(async () => {
    const query = new URLSearchParams({ queue: queueFilter });
    if (seasonFilter && seasonFilter !== 'ALL') query.set('season', seasonFilter);
    if (patchFilter) query.set('patch', patchFilter);

    const [summaryRes, matchesRes] = await Promise.all([
      fetch(`/api/personal-coach/summary?${query.toString()}`),
      fetch('/api/personal-coach/matches'),
    ]);

    if (summaryRes.ok) {
      const data = (await summaryRes.json()) as {
        diagnosis: PersonalCoachDiagnosis;
        benchmarks: CoachBenchmarksFile;
        settings: PersonalCoachSettings;
      };
      setDiagnosis(data.diagnosis);
      setBenchmarks(data.benchmarks);
      setSettings(data.settings);
      onDiagnosisLoaded?.(data.diagnosis);
    }

    if (matchesRes.ok) {
      const mData = (await matchesRes.json()) as {
        matches: NormalizedPersonalMatch[];
      };
      setMatches(mData.matches);
    }
  }, [queueFilter, seasonFilter, patchFilter, onDiagnosisLoaded]);

  useEffect(() => {
    void loadAll();
    void loadRankAndImport();
  }, [loadAll, loadRankAndImport]);

  // Poll historical import progress only while actively running
  useEffect(() => {
    if (importJob?.status !== 'RUNNING' && !importJob?.isRunningInMemory) {
      return;
    }
    const timer = setInterval(() => {
      void fetch('/api/personal-coach/import')
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: (HistoricalImportJobState & { isRunningInMemory?: boolean }) | null
          ) => {
            if (!data) return;
            setImportJob(data);
            if (data.status !== 'RUNNING' && !data.isRunningInMemory) {
              void loadAll();
            }
          }
        )
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [importJob?.status, importJob?.isRunningInMemory, loadAll]);

  const handleStartHistoricalImport = async (reset = false) => {
    const res = await fetch('/api/personal-coach/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset }),
    });
    const body = (await res.json()) as {
      state?: HistoricalImportJobState;
      error?: string;
    };
    if (!res.ok) {
      setSyncMessage(body.error ?? 'No se pudo iniciar la importación histórica.');
      return;
    }
    if (body.state) {
      setImportJob({ ...body.state, isRunningInMemory: true });
    }
  };

  const handlePauseHistoricalImport = async () => {
    await fetch('/api/personal-coach/import', { method: 'DELETE' });
    await loadRankAndImport();
  };

  const handleCaptureRankNow = async () => {
    const res = await fetch('/api/personal-coach/rank-history', {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as {
        soloq: RankSnapshot[];
        flex: RankSnapshot[];
        added: number;
        warning?: string | null;
      };
      setSoloqSnapshots(data.soloq ?? []);
      setFlexSnapshots(data.flex ?? []);
      setSyncMessage(
        data.warning
          ? data.warning
          : data.added > 0
            ? `Foto de rango guardada (+${data.added} actualización).`
            : 'Tu rango y LP no cambiaron desde la última foto.'
      );
    }
  };

  const handleSync = async (sources: Array<'LCU' | 'RIOT_API'>) => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/personal-coach/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources }),
      });
      const body = (await res.json()) as {
        added?: number;
        merged?: number;
        total?: number;
        warnings?: string[];
      };
      const warn = body.warnings?.length ? ` · Aviso: ${body.warnings.join(' | ')}` : '';
      setSyncMessage(
        `Sync completado: +${body.added ?? 0} nuevas, ${body.merged ?? 0} combinadas (${body.total ?? 0} total)${warn}`
      );
      await loadAll();
    } catch {
      setSyncMessage('Error al sincronizar partidas.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateSettings = async (patch: Partial<PersonalCoachSettings>) => {
    const res = await fetch('/api/personal-coach/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { settings: PersonalCoachSettings };
      setSettings(data.settings);
      await loadAll();
    }
  };

  const handleSaveReview = async (
    matchKey: string,
    payload: {
      transform?: PersonalTransform | null;
      style?: KaynForm | null;
      deathTags?: Record<string, DeathCauseTag>;
    }
  ) => {
    await fetch(`/api/personal-coach/matches/${encodeURIComponent(matchKey)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await loadAll();
  };

  const handleSaveMatchupNote = async (enemyJunglerId: number, enemyJunglerName: string) => {
    await fetch('/api/personal-coach/matchups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enemyJunglerId, enemyJunglerName, note: noteDraft }),
    });
    setEditingNoteId(null);
    setNoteDraft('');
    await loadAll();
  };

  const handleImportBackup = async (file: File) => {
    const text = await file.text();
    const res = await fetch('/api/personal-coach/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: text,
    });
    const body = (await res.json()) as { added?: number; merged?: number; error?: string };
    setSyncMessage(
      res.ok
        ? `Respaldo importado: +${body.added ?? 0} nuevas, ${body.merged ?? 0} combinadas.`
        : body.error ?? 'No se pudo importar el respaldo.'
    );
    await loadAll();
  };

  const handleRequestAiReview = async () => {
    const res = await fetch('/api/personal-coach/ai-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queue: queueFilter, patch: patchFilter || null }),
    });
    if (res.ok) {
      setAiReview((await res.json()) as PersonalAiReviewResponse);
    }
  };

  const filteredMatches = useMemo(() => {
    const majorMinor = (ver: string) => {
      const parts = ver.split('.');
      return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : ver;
    };
    const seasonKey = (ver: string) => {
      const match = ver.trim().match(/^(\d+)\./);
      return match ? `S${match[1]}` : 'UNKNOWN';
    };
    return matches
      .filter((m) => queueFilter === 'ALL' || m.queueBucket === queueFilter)
      .filter((m) => seasonFilter === 'ALL' || seasonKey(m.gameVersion) === seasonFilter)
      .filter((m) => !patchFilter || majorMinor(m.gameVersion) === majorMinor(patchFilter));
  }, [matches, queueFilter, seasonFilter, patchFilter]);

  const unreviewedLatest = filteredMatches.find((m) => !m.postGameReview?.reviewedAt);

  return (
    <div data-testid="personal-coach-dashboard" className="space-y-4">
      {/* Sync, Auto-capture & Backup bar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Coach Personal de Kayn (local en tu PC)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Aviso: si la app está cerrada al terminar la partida, puede perderse si el cliente LCU no la conserva. Todo se guarda fuera de Git en `data/personal-coach/`.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void handleSync(['LCU'])}
              className="rounded-md border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-50"
            >
              {isSyncing ? 'Sincronizando...' : 'Sincronizar LCU'}
            </button>
            <button
              type="button"
              disabled={isSyncing || !hasRiotApiKey}
              onClick={() => void handleSync(['RIOT_API'])}
              title={hasRiotApiKey ? 'Consultar match-v5' : 'Requiere RIOT_API_KEY en .env.local'}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] disabled:opacity-40"
            >
              Sincronizar Riot API
            </button>
            <a
              href="/api/personal-coach/backup"
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Exportar respaldo
            </a>
            <label className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              Importar JSON
              <input
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportBackup(f);
                }}
              />
            </label>
          </div>
        </div>

        {/* Settings row */}
        {settings ? (
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={settings.autoCaptureEnabled}
                onChange={(e) =>
                  void handleUpdateSettings({ autoCaptureEnabled: e.target.checked })
                }
              />
              Captura automática post-partida (mantiene listener en servidor)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={settings.tiltAlertEnabled}
                onChange={(e) =>
                  void handleUpdateSettings({ tiltAlertEnabled: e.target.checked })
                }
              />
              Aviso de corte tras {settings.tiltLossStreakThreshold} derrotas seguidas en SoloQ
            </label>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar cola"
                value={queueFilter}
                onChange={(e) => setQueueFilter(e.target.value as QueueBucket | 'ALL')}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="SOLOQ">SoloQ (420)</option>
                <option value="FLEX">Flex</option>
                <option value="NORMAL">Normales</option>
                <option value="ALL">Todas</option>
              </select>
              <select
                aria-label="Filtrar temporada"
                value={seasonFilter}
                onChange={(e) => setSeasonFilter(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="ALL">Todas las temps.</option>
                {(diagnosis?.availableSeasons ?? []).map((s) => (
                  <option key={s} value={s}>
                    Temporada {s}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar parche"
                value={patchFilter}
                onChange={(e) => setPatchFilter(e.target.value)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="">Todos los parches</option>
                {(diagnosis?.availablePatches ?? []).map((p) => (
                  <option key={p} value={p}>
                    Parche {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        {syncMessage ? (
          <p className="mt-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
            {syncMessage}
          </p>
        ) : null}

        {/* Paginated resumable historical import */}
        {hasRiotApiKey ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
            <div className="text-[var(--text-secondary)] tabular-nums">
              <strong className="text-[var(--text-primary)]">Importación histórica (match-v5):</strong>{' '}
              {importJob ? (
                <>
                  Estado <span className="font-semibold">{importJob.status}</span> ·{' '}
                  {importJob.totalIdsScanned} revisadas · {importJob.kaynFound} Kayn ·{' '}
                  +{importJob.added} nuevas · {importJob.merged} enriquecidas ·{' '}
                  {importJob.skippedAlreadyRich} ya completas
                  {importJob.lastError ? ` · Error: ${importJob.lastError}` : ''}
                </>
              ) : (
                'Listo para traer todas tus partidas históricas de Kayn.'
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {importJob?.status === 'RUNNING' || importJob?.isRunningInMemory ? (
                <button
                  type="button"
                  onClick={() => void handlePauseHistoricalImport()}
                  className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100"
                >
                  Pausar
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleStartHistoricalImport(false)}
                    className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
                  >
                    {importJob?.status === 'PAUSED' ? 'Reanudar importación' : 'Importar historial'}
                  </button>
                  {importJob && importJob.pageStart > 0 ? (
                    <button
                      type="button"
                      onClick={() => void handleStartHistoricalImport(true)}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                    >
                      Reiniciar
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : null}
      </section>

      <RankEvolutionChart
        soloq={soloqSnapshots}
        flex={flexSnapshots}
        hasRiotApiKey={hasRiotApiKey}
        onCaptureNow={handleCaptureRankNow}
      />

      {/* Quick 10s Post-Game Review (skippable) */}
      {showPostGame && unreviewedLatest ? (
        <section className="rounded-xl border border-purple-500/40 bg-purple-950/15 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-purple-200">
                Post-partida rápida (10 segundos · se puede saltear)
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Partida {unreviewedLatest.matchKey} · Parche {unreviewedLatest.gameVersion}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPostGame(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Saltear por ahora
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['RHAAST', 'SHADOW_ASSASSIN', 'NONE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() =>
                  void handleSaveReview(unreviewedLatest.matchKey, {
                    transform: t,
                    style:
                      t === 'SHADOW_ASSASSIN'
                        ? 'BLUE'
                        : unreviewedLatest.style ?? 'RED',
                  })
                }
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-purple-400"
              >
                {t === 'RHAAST'
                  ? 'Rhaast'
                  : t === 'SHADOW_ASSASSIN'
                    ? 'Asesino Sombrío'
                    : 'Sin transformar'}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Diagnosis: LP Leaks + Routine + Context */}
      {diagnosis ? (
        <>
          {diagnosis.sessionTiltAlert.active ? (
            <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-semibold text-amber-100">
              {diagnosis.sessionTiltAlert.message}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LP Leaks */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Fugas de LP ({diagnosis.comparableMatchCount} partidas comparables)
                </h3>
                {benchmarks ? (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Ref {benchmarks.seasonLabel} (v{benchmarks.verifiedPatch})
                  </span>
                ) : null}
              </div>

              {diagnosis.lpLeaksStatus === 'INSUFFICIENT_DATA' ? (
                <p className="mt-3 text-xs text-[var(--text-secondary)]">
                  <strong>Datos insuficientes:</strong> necesitás al menos 10 partidas comparables para diagnosticar fugas de LP con evidencia real.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {diagnosis.lpLeaks.slice(0, 5).map((leak) => (
                    <li
                      key={leak.metric}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {leak.label}
                        </span>
                        <span className="tabular-nums text-[var(--text-secondary)]">
                          Mediana: <strong>{leak.currentMedian}</strong> → Meta:{' '}
                          <strong className="text-emerald-300">{leak.personalTarget}</strong>{' '}
                          (techo {leak.highEloCeiling})
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Evidencia: {leak.sampleSize} partidas · Brecha normalizada {leak.normalizedGap}
                        {leak.winVsLossHint ? ` · ${leak.winVsLossHint}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3 text-center text-xs">
                <div>
                  <p className="text-[10px] uppercase text-[var(--text-muted)]">KDA (contexto)</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis.contextMetrics.avgKda ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-[var(--text-muted)]">Daño/min (contexto)</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis.contextMetrics.avgDamagePerMin ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-[var(--text-muted)]">Visión (contexto)</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis.contextMetrics.avgVisionScore ?? '—'}
                  </p>
                </div>
              </div>

              <div
                data-testid="metrics-availability-list"
                className="mt-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-xs"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Disponibilidad de métricas de timeline
                </p>
                {diagnosis.metricsAvailability.map((entry) => (
                  <div
                    key={entry.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      {entry.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        entry.status === 'AVAILABLE'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {entry.valueSummary}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Routine 1+2 & AI Review */}
            <section className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Rutina activa (1 principal + 2 secundarios)
                </h3>
                <div className="mt-2.5 rounded-lg border border-sky-400/40 bg-sky-500/10 p-2.5 text-xs">
                  <p className="font-bold text-sky-200">
                    Principal: {diagnosis.routine.primary.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {diagnosis.routine.primary.description}
                  </p>
                </div>
                <div className="mt-2 space-y-1.5">
                  {diagnosis.routine.secondaries.map((sec) => (
                    <div
                      key={sec.metric}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        Secundario: {sec.label}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Un foco se domina con 7 de las últimas 10 partidas evaluables y rota solo.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Revisión de diagnóstico
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleRequestAiReview()}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {hasGeminiApiKey ? 'Redactar con IA' : 'Generar resumen'}
                  </button>
                </div>
                {aiReview ? (
                  <div className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {aiReview.summary}
                    </p>
                    <ul className="space-y-1">
                      {aiReview.bullets.map((b, i) => (
                        <li key={i}>• {b}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </section>
          </div>

          {/* Extras: Death tagging + Matchup Notebook + Recommender Audit */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Etiquetado de muertes
              </h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Causa más repetida:{' '}
                <strong className="text-[var(--text-primary)]">
                  {diagnosis.deathAnalysis.mostFrequentCause
                    ? DEATH_TAG_LABELS[diagnosis.deathAnalysis.mostFrequentCause]
                    : 'Sin etiquetar todavía'}
                </strong>
              </p>
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
                {diagnosis.deathAnalysis.deaths.slice(0, 10).map((d) => (
                  <div
                    key={`${d.matchKey}-${d.timestampSec}`}
                    className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px]"
                  >
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {d.minuteLabel} ({d.matchKey.slice(-4)})
                    </span>
                    <select
                      aria-label={`Etiquetar muerte ${d.minuteLabel}`}
                      value={d.causeTag ?? ''}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        void handleSaveReview(d.matchKey, {
                          deathTags: {
                            [String(d.timestampSec)]: e.target.value as DeathCauseTag,
                          },
                        });
                      }}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1 py-0.5 text-[10px] text-[var(--text-primary)]"
                    >
                      <option value="">Etiquetar...</option>
                      {Object.entries(DEATH_TAG_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Libreta de matchups (jungla rival)
              </h3>
              <div className="mt-2 max-h-48 space-y-2 overflow-y-auto text-xs">
                {diagnosis.matchupNotebook.length === 0 ? (
                  <p className="text-[var(--text-muted)]">
                    Sincronizá partidas para ver tus números por jungla enemigo.
                  </p>
                ) : (
                  diagnosis.matchupNotebook.map((row) => (
                    <div
                      key={row.enemyJunglerId}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[var(--text-primary)]">
                          {row.enemyJunglerName}
                        </strong>
                        <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                          {row.games}p · {row.winrate}% WR · GD@10:{' '}
                          {row.avgGoldDiffAt10 ?? '—'}
                        </span>
                      </div>
                      {editingNoteId === row.enemyJunglerId ? (
                        <div className="mt-1.5 flex gap-1.5">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Tu nota táctica..."
                            className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void handleSaveMatchupNote(
                                row.enemyJunglerId,
                                row.enemyJunglerName
                              )
                            }
                            className="rounded bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200"
                          >
                            Guardar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(row.enemyJunglerId);
                            setNoteDraft(row.note);
                          }}
                          className="mt-1 text-left text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {row.note ? `Nota: ${row.note}` : '+ Agregar nota'}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Auditoría del recomendador
              </h3>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {diagnosis.recommenderAudit.note}
              </p>
              <div className="mt-3 space-y-2 text-xs">
                <p>
                  Coincidiste con formScorer:{' '}
                  <strong>{diagnosis.recommenderAudit.matchedFormGames}</strong> (
                  {diagnosis.recommenderAudit.matchedFormWinrate ?? '—'}% WR)
                </p>
                <p>
                  Jugaste otra forma:{' '}
                  <strong>{diagnosis.recommenderAudit.divergedFormGames}</strong> (
                  {diagnosis.recommenderAudit.divergedFormWinrate ?? '—'}% WR)
                </p>
              </div>
            </section>
          </div>
        </>
      ) : null}

      {/* Phase 5 OTP comparison (Cesaroxx & Void) */}
      <OtpComparisonPanel
        hasRiotApiKey={hasRiotApiKey}
        onOtpPointsChange={setOtpMinutePoints}
      />

      {/* Phase 6 Conversational AI Coach */}
      <CoachChatPanel />

      {/* Phase 7 Ceiling tools: Trends, Death Review Queue, Weekly Report, Experiments, Practice Diary */}
      {diagnosis ? (
        <>
          <MetricTrendChart
            matches={filteredMatches}
            routineHistory={diagnosis.routine.history}
            completedItemIds={new Set([6699, 6692, 6697, 3071, 3036, 3033, 6695, 3179, 6333, 3065, 3814, 2517, 2520, 2525])}
          />
          <DeathReviewQueue
            deaths={diagnosis.deathAnalysis.deaths}
            onTagDeath={async (matchKey, timestampSec, tag) => {
              await handleSaveReview(matchKey, {
                deathTags: { [String(timestampSec)]: tag },
              });
            }}
          />
        </>
      ) : null}
      <CeilingToolsPanel />

      {/* Phase 4 Map Telemetry */}
      <MatchMapTelemetry
        minimapUrl={minimapUrl}
        mapNodes={mapNodes}
        matches={filteredMatches}
        otpMinutePoints={otpMinutePoints}
      />
    </div>
  );
}
