'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DataFreshness,
  DraftAnalysisResult,
  DraftSlot,
  JungleMapNodesFile,
  MapSide,
  OtpMetaStats,
  OtpStatsApiResponse,
  Role,
} from '@/engine/types';
import type { ChampionPickerOption } from '@/components/ChampionPicker';
import {
  DraftInputPanel,
  type EditableAllySlot,
  type EditableEnemySlot,
} from '@/components/DraftInputPanel';
import { FormRecommendationCard } from '@/components/FormRecommendationCard';
import { JunglePathingMap } from '@/components/JunglePathingMap';
import { MacroBriefingPanel } from '@/components/MacroBriefingPanel';
import { OrderedBuildTrack } from '@/components/OrderedBuildTrack';
import { OtpMetaPanel } from '@/components/OtpMetaPanel';
import { RunePagePanel } from '@/components/RunePagePanel';
import {
  TacticalHeader,
  type PresetDraftKey,
} from '@/components/TacticalHeader';
import { mergeLcuEnemiesWithLockedRoles } from '@/lib/lcuMapper';
import type { LcuConnectionStatus, LcuWatcherSnapshot } from '@/lib/lcuWatcher';

interface DraftCoachWorkspaceProps {
  patchVersion: string;
  dataFreshness: DataFreshness;
  minimapUrl: string;
  champions: readonly ChampionPickerOption[];
  mapNodes: JungleMapNodesFile;
  initialOtpStatus: OtpStatsApiResponse;
}

type FiveEnemySlots = [
  EditableEnemySlot,
  EditableEnemySlot,
  EditableEnemySlot,
  EditableEnemySlot,
  EditableEnemySlot,
];

function createEmptyEnemies(): FiveEnemySlots {
  return [
    { championId: null },
    { championId: null },
    { championId: null },
    { championId: null },
    { championId: null },
  ];
}

function createEmptyAllies(): EditableAllySlot[] {
  return [
    { slotRole: 'TOP', championId: null },
    { slotRole: 'MID', championId: null },
    { slotRole: 'ADC', championId: null },
    { slotRole: 'SUPPORT', championId: null },
  ];
}

const PRESET_DEFINITIONS: Readonly<
  Record<
    PresetDraftKey,
    {
      mapSide: MapSide;
      enemyKeys: readonly [string, string, string, string, string];
    }
  >
> = {
  RANGED_SHIELDS: {
    mapSide: 'BLUE_SIDE',
    enemyKeys: ['Darius', 'LeeSin', 'Orianna', 'Jinx', 'Lulu'],
  },
  TANKS_HEALING: {
    mapSide: 'BLUE_SIDE',
    enemyKeys: ['DrMundo', 'Amumu', 'Swain', 'Kaisa', 'Nautilus'],
  },
  GRAY_ZONE: {
    mapSide: 'RED_SIDE',
    enemyKeys: ['Sett', 'Viego', 'Yone', 'Ezreal', 'Karma'],
  },
};

export function DraftCoachWorkspace({
  patchVersion,
  dataFreshness,
  minimapUrl,
  champions,
  mapNodes,
  initialOtpStatus,
}: DraftCoachWorkspaceProps) {
  const [mapSide, setMapSide] = useState<MapSide>('BLUE_SIDE');
  const [enemySlots, setEnemySlots] = useState<FiveEnemySlots>(createEmptyEnemies);
  const [allySlots, setAllySlots] = useState<EditableAllySlot[]>(createEmptyAllies);
  const [analysis, setAnalysis] = useState<DraftAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lcuStatus, setLcuStatus] = useState<LcuConnectionStatus>('DISCONNECTED');
  const [lcuAutoSync, setLcuAutoSync] = useState(true);
  const [otpStats, setOtpStats] = useState<OtpMetaStats | null>(
    initialOtpStatus.stats
  );

  const champIdByKey = useMemo(
    () => new Map(champions.map((c) => [c.key, c.championId])),
    [champions]
  );

  const filledEnemiesCount = enemySlots.filter(
    (s) => s.championId !== null
  ).length;
  const hasAnySelection =
    filledEnemiesCount > 0 || allySlots.some((a) => a.championId !== null);

  const completeEnemyPayload = useMemo(() => {
    if (filledEnemiesCount < 5) return null;
    return enemySlots.map((s) => ({
      championId: s.championId!,
      ...(s.role ? { role: s.role } : {}),
    })) as [DraftSlot, DraftSlot, DraftSlot, DraftSlot, DraftSlot];
  }, [enemySlots, filledEnemiesCount]);

  const activeAlliesPayload = useMemo(() => {
    const picked = allySlots
      .filter((a) => a.championId !== null)
      .map((a) => ({
        championId: a.championId!,
        role: a.slotRole as Role,
      }));
    return picked.length > 0 ? picked : undefined;
  }, [allySlots]);

  useEffect(() => {
    if (!completeEnemyPayload) {
      setAnalysis(null);
      setErrorMsg(null);
      setIsAnalyzing(false);
      return;
    }

    const controller = new AbortController();
    setIsAnalyzing(true);
    setErrorMsg(null);

    fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapSide,
        enemies: completeEnemyPayload,
        ...(activeAlliesPayload ? { allies: activeAlliesPayload } : {}),
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(
            typeof errBody.error === 'string'
              ? errBody.error
              : `Error HTTP ${res.status} al analizar el draft.`
          );
        }
        return res.json() as Promise<DraftAnalysisResult>;
      })
      .then((data) => {
        setAnalysis(data);
        setIsAnalyzing(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setIsAnalyzing(false);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo completar el análisis del draft. Revisá los campeones elegidos.'
        );
      });

    return () => controller.abort();
  }, [mapSide, completeEnemyPayload, activeAlliesPayload]);

  // Live SSE subscription to local League Client (LCU) when Auto-Sync is active
  useEffect(() => {
    if (!lcuAutoSync) {
      return;
    }

    const source = new EventSource('/api/lcu-stream');

    source.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data) as LcuWatcherSnapshot;
        setLcuStatus(snapshot.status);

        if (snapshot.status === 'CHAMP_SELECT' && snapshot.draft) {
          const incomingDraft = snapshot.draft;
          if (incomingDraft.mapSide) {
            setMapSide(incomingDraft.mapSide);
          }

          setEnemySlots((prev) =>
            mergeLcuEnemiesWithLockedRoles(prev, incomingDraft.enemyChampionIds)
          );

          setAllySlots(() => {
            const nextAllies = createEmptyAllies();
            const roleIndexMap: Record<Exclude<Role, 'JUNGLE'>, number> = {
              TOP: 0,
              MID: 1,
              ADC: 2,
              SUPPORT: 3,
            };
            const unassigned: number[] = [];

            for (const ally of incomingDraft.allies) {
              if (ally.role && ally.role !== 'JUNGLE') {
                const targetIdx = roleIndexMap[ally.role];
                if (nextAllies[targetIdx]!.championId === null) {
                  nextAllies[targetIdx] = {
                    slotRole: ally.role,
                    championId: ally.championId,
                  };
                  continue;
                }
              }
              unassigned.push(ally.championId);
            }

            for (const champId of unassigned) {
              const freeIdx = nextAllies.findIndex((a) => a.championId === null);
              if (freeIdx !== -1) {
                nextAllies[freeIdx] = {
                  ...nextAllies[freeIdx]!,
                  championId: champId,
                };
              }
            }

            return nextAllies;
          });
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    source.onerror = () => {
      // Browser EventSource retries automatically; reflect disconnected if closed
      setLcuStatus('DISCONNECTED');
    };

    return () => {
      source.close();
    };
  }, [lcuAutoSync]);

  const handleLoadPreset = useCallback(
    (presetKey: PresetDraftKey) => {
      if (lcuStatus === 'CHAMP_SELECT') {
        setLcuAutoSync(false);
      }
      const def = PRESET_DEFINITIONS[presetKey];
      const mapped = def.enemyKeys.map((k) => ({
        championId: champIdByKey.get(k) ?? null,
      })) as FiveEnemySlots;
      setMapSide(def.mapSide);
      setEnemySlots(mapped);
      setAllySlots(createEmptyAllies());
    },
    [champIdByKey, lcuStatus]
  );

  const handleClearDraft = useCallback(() => {
    setEnemySlots(createEmptyEnemies());
    setAllySlots(createEmptyAllies());
    setAnalysis(null);
    setErrorMsg(null);
  }, []);

  const handleSelectEnemyChampion = useCallback(
    (slotIndex: number, championId: number) => {
      setEnemySlots((prev) => {
        const next = [...prev] as FiveEnemySlots;
        next[slotIndex] = { championId, role: prev[slotIndex]?.role };
        return next;
      });
    },
    []
  );

  const handleClearEnemySlot = useCallback((slotIndex: number) => {
    setEnemySlots((prev) => {
      const next = [...prev] as FiveEnemySlots;
      next[slotIndex] = { championId: null };
      return next;
    });
  }, []);

  const handleSwapEnemyRoles = useCallback(
    (indexA: number, indexB: number) => {
      setEnemySlots((prev) => {
        const slotA = prev[indexA];
        const slotB = prev[indexB];
        if (!slotA?.championId || !slotB?.championId) return prev;

        const resolvedById = new Map(
          (analysis?.resolvedEnemies ?? []).map((p) => [p.championId, p.role])
        );

        const roleA: Role =
          slotA.role ?? resolvedById.get(slotA.championId) ?? 'TOP';
        const roleB: Role =
          slotB.role ?? resolvedById.get(slotB.championId) ?? 'JUNGLE';

        if (roleA === roleB) return prev;

        const next = [...prev] as FiveEnemySlots;
        next[indexA] = { ...slotA, role: roleB };
        next[indexB] = { ...slotB, role: roleA };
        return next;
      });
    },
    [analysis]
  );

  const handleResetEnemyRoles = useCallback(() => {
    setEnemySlots((prev) =>
      prev.map((s) => ({ championId: s.championId })) as FiveEnemySlots
    );
  }, []);

  const handleSelectAllyChampion = useCallback(
    (slotIndex: number, championId: number | null) => {
      setAllySlots((prev) =>
        prev.map((item, idx) =>
          idx === slotIndex ? { ...item, championId } : item
        )
      );
    },
    []
  );

  const highlightNames = useMemo(() => {
    if (!analysis) return [];
    return [
      ...analysis.resolvedEnemies.map((e) => e.name),
      ...analysis.resolvedAllies.map((a) => a.name),
    ];
  }, [analysis]);

  const otpTopCoreItemIds = useMemo(() => {
    if (!analysis || !otpStats) return undefined;
    const formStats = otpStats.forms[analysis.formRecommendation.recommendedForm];
    return new Set(formStats.topItems.map((item) => item.itemId));
  }, [analysis, otpStats]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-12">
      <TacticalHeader
        patchVersion={patchVersion}
        dataFreshness={dataFreshness}
        lcuStatus={lcuStatus}
        lcuAutoSync={lcuAutoSync}
        hasAnySelection={hasAnySelection}
        onToggleLcuAutoSync={() => setLcuAutoSync((prev) => !prev)}
        onLoadPreset={handleLoadPreset}
        onClearDraft={handleClearDraft}
      />

      <main
        id="main-cockpit"
        className="mx-auto max-w-[1440px] space-y-4 px-4 pt-4 sm:px-6"
      >
        <DraftInputPanel
          mapSide={mapSide}
          enemySlots={enemySlots}
          allySlots={allySlots}
          resolvedEnemies={analysis?.resolvedEnemies ?? null}
          champions={champions}
          onChangeMapSide={setMapSide}
          onSelectEnemyChampion={handleSelectEnemyChampion}
          onClearEnemySlot={handleClearEnemySlot}
          onSwapEnemyRoles={handleSwapEnemyRoles}
          onResetEnemyRoles={handleResetEnemyRoles}
          onSelectAllyChampion={handleSelectAllyChampion}
        />

        {/* Live polite region for async draft evaluation */}
        <div aria-live="polite">
          {errorMsg ? (
            <div
              role="alert"
              className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger-text)]"
            >
              {errorMsg} Probá restaurar los roles automáticos o limpiar el draft.
            </div>
          ) : null}

          {!analysis && isAnalyzing ? (
            <div
              data-testid="analysis-skeleton"
              className="grid grid-cols-1 gap-4 lg:grid-cols-12"
            >
              <div className="h-52 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] lg:col-span-7" />
              <div className="h-52 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] lg:col-span-5" />
            </div>
          ) : null}

          {!analysis && !isAnalyzing && !errorMsg ? (
            <section
              data-testid="empty-draft-guide"
              aria-labelledby="empty-guide-heading"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-6 py-10 text-center"
            >
              <h2
                id="empty-guide-heading"
                className="mx-auto max-w-xl text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)] text-balance"
              >
                {lcuStatus === 'CHAMP_SELECT'
                  ? `Champ Select sincronizado en vivo (${filledEnemiesCount}/5 rivales revelados)`
                  : `Completá los 5 campeones rivales (${filledEnemiesCount}/5) para obtener tu plan de partida`}
              </h2>
              <p className="mx-auto mt-2 max-w-[62ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                {lcuStatus === 'CHAMP_SELECT'
                  ? 'A medida que el equipo rival muestre o fije sus picks, cada slot se irá completando automáticamente y al llegar a 5/5 se calcularán forma, ítems, runas y ruta.'
                  : 'Hacé clic en el primer slot rival para buscar por teclado y avanzar con Enter entre posiciones, o cargá un escenario real para inspeccionar forma, secuencia de ítems y ruta en el minimapa.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  data-testid="empty-cta-preset-1"
                  onClick={() => handleLoadPreset('RANGED_SHIELDS')}
                  className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  Cargar Ejemplo: vs Rango y Escudos (Azul)
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadPreset('TANKS_HEALING')}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  Cargar Ejemplo: vs Tanques y Curación (Rojo)
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadPreset('GRAY_ZONE')}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  Cargar Ejemplo: Zona Gris Skirmishers (Morado)
                </button>
              </div>
            </section>
          ) : null}

          {analysis ? (
            <div
              className={`space-y-4 transition-opacity ${
                isAnalyzing ? 'opacity-80' : 'opacity-100'
              }`}
            >
              {/* Row 1: Hero Form Recommendation + Runes */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <FormRecommendationCard
                    recommendation={analysis.formRecommendation}
                    championNamesToHighlight={highlightNames}
                    computeTimeMs={analysis.computeTimeMs}
                  />
                </div>
                <div className="lg:col-span-5">
                  <RunePagePanel runes={analysis.runes} />
                </div>
              </div>

              {/* Row 2: Strictly Ordered 7-Slot Build Track */}
              <OrderedBuildTrack
                orderedBuild={analysis.orderedBuild}
                otpTopCoreItemIds={otpTopCoreItemIds}
              />

              {/* Row 3: Interactive Minimap SVG + Macro Briefing */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <JunglePathingMap
                    minimapUrl={minimapUrl}
                    mapNodes={mapNodes}
                    pathingPlan={analysis.pathingPlan}
                    recommendedForm={analysis.formRecommendation.recommendedForm}
                  />
                </div>
                <div className="lg:col-span-5">
                  <MacroBriefingPanel
                    macroPlan={analysis.macroPlan}
                    recommendedForm={analysis.formRecommendation.recommendedForm}
                    analysis={analysis}
                    hasGeminiApiKey={initialOtpStatus.hasGeminiApiKey}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Discrete Offline High-Elo OTP Meta Reference Bar */}
        <OtpMetaPanel
          patchVersion={patchVersion}
          hasRiotApiKey={initialOtpStatus.hasRiotApiKey}
          otpStats={otpStats}
          recommendedForm={analysis?.formRecommendation.recommendedForm ?? null}
          onOtpStatsSynced={setOtpStats}
        />
      </main>
    </div>
  );
}
