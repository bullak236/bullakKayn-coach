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

type CoachSubTab = 'RESUMEN' | 'PARTIDAS' | 'MAPA' | 'COACH_IA' | 'HERRAMIENTAS';

interface PersonalCoachDashboardProps {
  minimapUrl: string;
  mapNodes: JungleMapNodesFile;
  hasRiotApiKey: boolean;
  hasGeminiApiKey: boolean;
  onDiagnosisLoaded?: (diag: PersonalCoachDiagnosis) => void;
}

const SUBTABS: ReadonlyArray<{ key: CoachSubTab; label: string }> = [
  { key: 'RESUMEN', label: 'Resumen' },
  { key: 'PARTIDAS', label: 'Partidas' },
  { key: 'MAPA', label: 'Mapa' },
  { key: 'COACH_IA', label: 'Coach IA' },
  { key: 'HERRAMIENTAS', label: 'Herramientas' },
];

export function PersonalCoachDashboard({
  minimapUrl,
  mapNodes,
  hasRiotApiKey,
  hasGeminiApiKey,
  onDiagnosisLoaded,
}: PersonalCoachDashboardProps) {
  const [subTab, setSubTab] = useState<CoachSubTab>('RESUMEN');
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
  const latestSoloq = soloqSnapshots.length > 0 ? soloqSnapshots[soloqSnapshots.length - 1]! : null;
  const topLeak = diagnosis?.lpLeaks[0] ?? null;

  return (
    <div data-testid="personal-coach-dashboard" className="space-y-4">
      {/* Sub-navigation + global filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5">
        <div
          role="tablist"
          aria-label="Secciones de Coach Personal"
          data-testid="personal-coach-subtabs"
          className="inline-flex flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
        >
          {SUBTABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={subTab === t.key}
              data-testid={`coach-subtab-${t.key.toLowerCase()}`}
              onClick={() => setSubTab(t.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                subTab === t.key
                  ? 'bg-purple-500/25 text-purple-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      {diagnosis?.sessionTiltAlert.active ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-semibold text-amber-100"
        >
          {diagnosis.sessionTiltAlert.message}
        </div>
      ) : null}

      {/* SUBTAB 1: RESUMEN (3 preguntas: cómo voy, cuál es mi fuga principal, qué hago en la próxima partida) */}
      {subTab === 'RESUMEN' ? (
        <div data-testid="coach-view-resumen" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* 1. ¿Cómo voy? */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                1. ¿Cómo voy?
              </h2>
              {latestSoloq ? (
                <p className="mt-2 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                  {latestSoloq.tier} {latestSoloq.rank} · {latestSoloq.leaguePoints} LP
                </p>
              ) : (
                <p className="mt-2 text-lg font-bold text-[var(--text-secondary)]">
                  Rango pendiente de captura
                </p>
              )}
              <p className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
                {latestSoloq
                  ? `${latestSoloq.wins}W / ${latestSoloq.losses}L (${
                      latestSoloq.wins + latestSoloq.losses > 0
                        ? `${((latestSoloq.wins / (latestSoloq.wins + latestSoloq.losses)) * 100).toFixed(1)}% WR`
                        : '—'
                    })`
                  : 'Abrí Partidas para capturar tu foto de LP.'}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3 text-center text-xs">
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Partidas</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis?.comparableMatchCount ?? filteredMatches.length}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">KDA</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis?.contextMetrics.avgKda ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Daño/m</p>
                  <p className="font-bold tabular-nums text-[var(--text-primary)]">
                    {diagnosis?.contextMetrics.avgDamagePerMin ?? '—'}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. ¿Cuál es mi fuga principal? */}
            <section className="rounded-xl border border-rose-500/35 bg-rose-950/15 p-4">
              <h2 className="text-sm font-semibold text-rose-100">
                2. ¿Cuál es mi fuga principal?
              </h2>
              {diagnosis?.lpLeaksStatus === 'INSUFFICIENT_DATA' ? (
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Necesitás al menos 10 partidas comparables para diagnosticar fugas de LP con evidencia real ({diagnosis.comparableMatchCount} actuales).
                </p>
              ) : topLeak ? (
                <>
                  <p className="mt-2 text-lg font-bold text-[var(--text-primary)]">
                    {topLeak.label}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
                    Mediana <strong>{topLeak.currentMedian}</strong> → Meta{' '}
                    <strong className="text-emerald-300">{topLeak.personalTarget}</strong>{' '}
                    (techo {topLeak.highEloCeiling})
                  </p>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    Evidencia: {topLeak.sampleSize} partidas
                    {topLeak.winVsLossHint ? ` · ${topLeak.winVsLossHint}` : ''}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Tus métricas evaluadas están dentro de los techos de referencia.
                </p>
              )}
            </section>

            {/* 3. ¿Qué hago en la próxima partida? */}
            <section className="rounded-xl border border-sky-500/35 bg-sky-950/15 p-4">
              <h2 className="text-sm font-semibold text-sky-100">
                3. ¿Qué hago en la próxima partida?
              </h2>
              {diagnosis ? (
                <>
                  <p className="mt-2 text-lg font-bold text-[var(--text-primary)]">
                    {diagnosis.routine.primary.label}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {diagnosis.routine.primary.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                    {diagnosis.routine.secondaries.map((sec) => (
                      <span
                        key={sec.metric}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        Secundario: {sec.label}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Cargando rutina activa...
                </p>
              )}
            </section>
          </div>

          {/* Remaining LP leaks compact overview */}
          {diagnosis && diagnosis.lpLeaks.length > 1 ? (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Otras fugas detectadas
                </h3>
                {benchmarks ? (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Ref {benchmarks.seasonLabel} (v{benchmarks.verifiedPatch})
                  </span>
                ) : null}
              </div>
              <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {diagnosis.lpLeaks.slice(1, 5).map((leak) => (
                  <li
                    key={leak.metric}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {leak.label}
                      </span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {leak.currentMedian} →{' '}
                        <strong className="text-emerald-300">{leak.personalTarget}</strong>
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {leak.sampleSize} partidas · techo {leak.highEloCeiling}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* SUBTAB 2: PARTIDAS (Sync, importación, LP, post-partida, revisión muertes, matchups, auditoría) */}
      {subTab === 'PARTIDAS' ? (
        <div data-testid="coach-view-partidas" className="space-y-4">
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Sincronización y respaldo local
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Todo se guarda localmente en <code>data/personal-coach/</code> fuera de Git.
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
                  title={hasRiotApiKey ? 'Consultar match-v5' : 'Requiere RIOT_API_KEY en Conexiones'}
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
                  Captura automática post-partida
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settings.tiltAlertEnabled}
                    onChange={(e) =>
                      void handleUpdateSettings({ tiltAlertEnabled: e.target.checked })
                    }
                  />
                  Aviso tras {settings.tiltLossStreakThreshold} derrotas seguidas en SoloQ
                </label>
              </div>
            ) : null}

            {syncMessage ? (
              <p className="mt-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                {syncMessage}
              </p>
            ) : null}

            {hasRiotApiKey ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div className="tabular-nums text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">Importación histórica (SoloQ 420):</strong>{' '}
                  {importJob ? (
                    <>
                      {importJob.status} · {importJob.totalIdsScanned} revisadas · {importJob.kaynFound} Kayn · +{importJob.added} nuevas · {importJob.merged} enriquecidas
                    </>
                  ) : (
                    'Listo para importar tu historial de Kayn.'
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
                        {importJob?.status === 'PAUSED' ? 'Reanudar' : 'Importar historial'}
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

          {showPostGame && unreviewedLatest ? (
            <section className="rounded-xl border border-purple-500/40 bg-purple-950/15 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-purple-200">
                    Revisión rápida post-partida (10 segundos)
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {unreviewedLatest.matchKey} · Parche {unreviewedLatest.gameVersion}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPostGame(false)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Saltear
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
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

          {diagnosis ? (
            <>
              <DeathReviewQueue
                deaths={diagnosis.deathAnalysis.deaths}
                onTagDeath={async (matchKey, timestampSec, tag) => {
                  await handleSaveReview(matchKey, {
                    deathTags: { [String(timestampSec)]: tag },
                  });
                }}
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-8">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Libreta de matchups (jungla rival)
                  </h3>
                  <div className="mt-2 max-h-56 space-y-2 overflow-y-auto text-xs">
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

                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-4">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Auditoría del recomendador
                  </h3>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {diagnosis.recommenderAudit.note}
                  </p>
                  <div className="mt-3 space-y-2 text-xs">
                    <p>
                      Coincidiste:{' '}
                      <strong>{diagnosis.recommenderAudit.matchedFormGames}</strong> (
                      {diagnosis.recommenderAudit.matchedFormWinrate ?? '—'}% WR)
                    </p>
                    <p>
                      Otra forma:{' '}
                      <strong>{diagnosis.recommenderAudit.divergedFormGames}</strong> (
                      {diagnosis.recommenderAudit.divergedFormWinrate ?? '—'}% WR)
                    </p>
                  </div>
                </section>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* SUBTAB 3: MAPA */}
      {subTab === 'MAPA' ? (
        <div data-testid="coach-view-mapa">
          <MatchMapTelemetry
            minimapUrl={minimapUrl}
            mapNodes={mapNodes}
            matches={filteredMatches}
            otpMinutePoints={otpMinutePoints}
          />
        </div>
      ) : null}

      {/* SUBTAB 4: COACH IA */}
      {subTab === 'COACH_IA' ? (
        <div data-testid="coach-view-coach_ia" className="space-y-4">
          <CoachChatPanel />
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Revisión ejecutiva rápida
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
          </section>
        </div>
      ) : null}

      {/* SUBTAB 5: HERRAMIENTAS */}
      {subTab === 'HERRAMIENTAS' ? (
        <div data-testid="coach-view-herramientas" className="space-y-4">
          <OtpComparisonPanel
            hasRiotApiKey={hasRiotApiKey}
            onOtpPointsChange={setOtpMinutePoints}
          />
          {diagnosis ? (
            <MetricTrendChart
              matches={filteredMatches}
              routineHistory={diagnosis.routine.history}
              completedItemIds={new Set([6699, 6692, 6697, 3071, 3036, 3033, 6695, 3179, 6333, 3065, 3814, 2517, 2520, 2525])}
            />
          ) : null}
          <CeilingToolsPanel />
          {diagnosis ? (
            <section
              data-testid="metrics-availability-list"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs"
            >
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Disponibilidad de métricas de timeline
              </h3>
              <div className="mt-2.5 space-y-1.5">
                {diagnosis.metricsAvailability.map((entry) => (
                  <div
                    key={entry.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      {entry.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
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
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
