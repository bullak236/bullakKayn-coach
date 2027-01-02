'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalysisMode,
  DataFreshness,
  DraftAnalysisResult,
  DraftSlot,
  JungleMapNodesFile,
  MapSide,
  OtpMetaStats,
  OtpStatsApiResponse,
  Role,
} from '@/engine/types';
import {
  ALL_ROLES,
  resolvePartialRoles,
  type PartialPickCandidate,
  type RoleWeightsMap,
} from '@/engine/roleResolver';
import { BrandFooter } from '@/components/BrandFooter';
import type { ChampionPickerOption } from '@/components/ChampionPicker';
import {
  DraftInputPanel,
  type EditableAllySlot,
  type EditableEnemySlot,
} from '@/components/DraftInputPanel';
import { FirstUseGuide } from '@/components/FirstUseGuide';
import { FormRecommendationCard } from '@/components/FormRecommendationCard';
import { JunglePathingMap } from '@/components/JunglePathingMap';
import { MacroBriefingPanel } from '@/components/MacroBriefingPanel';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { ConnectionsPanel } from '@/components/ConnectionsPanel';
import { DiagnosticsPanel } from '@/components/DiagnosticsPanel';
import { OrderedBuildTrack } from '@/components/OrderedBuildTrack';
import { OtpMetaPanel } from '@/components/OtpMetaPanel';
import { PersonalCoachDashboard } from '@/components/PersonalCoachDashboard';
import { WarmupArenaView } from '@/components/warmup/WarmupArenaView';
import { PurpleOtpAuditCard } from '@/components/PurpleOtpAuditCard';
import { RunePagePanel } from '@/components/RunePagePanel';
import { RunePlaybookPanel } from '@/components/RunePlaybookPanel';
import { SkillOrderPanel } from '@/components/SkillOrderPanel';
import { AlertTriangleIcon } from '@/components/icons';
import {
  TacticalHeader,
  type PresetDraftKey,
} from '@/components/TacticalHeader';
import { getAllySlotRoles } from '@/lib/lcuMapper';
import { subscribeLcuStream } from '@/lib/useLcuStream';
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

function createEmptyAllies(
  localRole: Role | null = null
): EditableAllySlot[] {
  return getAllySlotRoles(localRole).map((slotRole) => ({
    slotRole,
    championId: null,
  }));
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
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('AUTO');
  const [enemySlots, setEnemySlots] =
    useState<FiveEnemySlots>(createEmptyEnemies);
  const [lockedRolesByChampId, setLockedRolesByChampId] = useState<
    Record<number, Role>
  >({});
  const [allySlots, setAllySlots] = useState<EditableAllySlot[]>(() =>
    createEmptyAllies(null)
  );
  const [analysis, setAnalysis] = useState<DraftAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lcuStatus, setLcuStatus] =
    useState<LcuConnectionStatus>('DISCONNECTED');
  const [lcuAutoSync, setLcuAutoSync] = useState(true);
  const [missingSmiteWarning, setMissingSmiteWarning] = useState(false);
  const [activeView, setActiveView] = useState<
    'CHAMP_SELECT' | 'PERSONAL_COACH' | 'WARMUP' | 'CONNECTIONS' | 'DIAGNOSTICS'
  >('CHAMP_SELECT');
  const [detailTab, setDetailTab] = useState<
    'BUILD' | 'MAP' | 'SKILLS' | 'PLAYBOOK'
  >('BUILD');
  const [hasRiotKey, setHasRiotKey] = useState(initialOtpStatus.hasRiotApiKey);
  const [hasGeminiKey, setHasGeminiKey] = useState(initialOtpStatus.hasGeminiApiKey);
  const [personalDiagnosis, setPersonalDiagnosis] = useState<PersonalCoachDiagnosis | null>(null);
  const [otpStats, setOtpStats] = useState<OtpMetaStats | null>(
    initialOtpStatus.stats
  );

  // Load lightweight routine / tilt / matchup summary once for Champ Select strip
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/personal-coach/summary?queue=SOLOQ', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { diagnosis?: PersonalCoachDiagnosis } | null) => {
        if (data?.diagnosis) setPersonalDiagnosis(data.diagnosis);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // Synchronized ref so SSE EventSource reads latest manual locks without re-subscribing
  const lockedRolesRef = useRef<Record<number, Role>>(lockedRolesByChampId);
  useEffect(() => {
    lockedRolesRef.current = lockedRolesByChampId;
  }, [lockedRolesByChampId]);

  const champById = useMemo(
    () => new Map(champions.map((c) => [c.championId, c])),
    [champions]
  );

  const champIdByKey = useMemo(
    () => new Map(champions.map((c) => [c.key, c.championId])),
    [champions]
  );

  const clientRoleWeightsMap = useMemo<RoleWeightsMap>(() => {
    const map: Record<string, { roleWeights: Partial<Record<Role, number>> }> =
      {};
    for (const c of champions) {
      map[c.key] = { roleWeights: c.roleWeights ?? {} };
    }
    return map;
  }, [champions]);

  const buildOrderedEnemySlots = useCallback(
    (
      champIds: readonly number[],
      locks: Readonly<Record<number, Role>>
    ): FiveEnemySlots => {
      const candidates: PartialPickCandidate[] = [];
      for (const id of champIds) {
        const meta = champById.get(id);
        if (meta) {
          candidates.push({
            championId: meta.championId,
            key: meta.key,
            roles: meta.roles,
            attackRange: meta.attackRange,
          });
        }
      }

      const assigned = resolvePartialRoles(
        candidates,
        clientRoleWeightsMap,
        locks,
        ALL_ROLES
      );

      return ALL_ROLES.map((role) => {
        const hit = assigned[role];
        if (!hit) return { championId: null };
        return hit.roleLockedByUser
          ? { championId: hit.championId, role }
          : { championId: hit.championId };
      }) as FiveEnemySlots;
    },
    [champById, clientRoleWeightsMap]
  );

  const filledEnemiesCount = enemySlots.filter(
    (s) => s.championId !== null
  ).length;
  const hasAnySelection =
    filledEnemiesCount > 0 || allySlots.some((a) => a.championId !== null);

  const filledEnemyPayload = useMemo(() => {
    return enemySlots
      .filter((s) => s.championId !== null)
      .map((s) => ({
        championId: s.championId!,
        ...(s.role ? { role: s.role } : {}),
      })) as DraftSlot[];
  }, [enemySlots]);

  const canRunAnalysis =
    analysisMode === 'PURPLE_OTP' || filledEnemyPayload.length === 5;

  const activeAlliesPayload = useMemo(() => {
    const picked = allySlots
      .filter((a) => a.championId !== null)
      .map((a) => ({
        championId: a.championId!,
        role: a.slotRole,
      }));
    return picked.length > 0 ? picked : undefined;
  }, [allySlots]);

  useEffect(() => {
    if (!canRunAnalysis) {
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
        analysisMode,
        enemies: filledEnemyPayload,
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
  }, [mapSide, analysisMode, canRunAnalysis, filledEnemyPayload, activeAlliesPayload]);

  // Live SSE subscription to local League Client (LCU) via shared singleton when Auto-Sync is active
  useEffect(() => {
    if (!lcuAutoSync) {
      return;
    }

    return subscribeLcuStream(
      (snapshot: LcuWatcherSnapshot) => {
        setLcuStatus(snapshot.status);

        if (snapshot.status === 'CHAMP_SELECT' && snapshot.draft) {
          const incomingDraft = snapshot.draft;
          setMissingSmiteWarning(Boolean(incomingDraft.missingSmiteWarning));
          if (incomingDraft.mapSide) {
            setMapSide(incomingDraft.mapSide);
          }

          // 1. Prune manual locks whose championId is no longer present in LCU enemy draft
          const presentEnemySet = new Set(incomingDraft.enemyChampionIds);
          const currentLocks = lockedRolesRef.current;
          const prunedLocks: Record<number, Role> = {};
          let locksChanged = false;
          for (const [rawId, lockedRole] of Object.entries(currentLocks)) {
            const numId = Number(rawId);
            if (presentEnemySet.has(numId)) {
              prunedLocks[numId] = lockedRole;
            } else {
              locksChanged = true;
            }
          }
          if (locksChanged) {
            lockedRolesRef.current = prunedLocks;
            setLockedRolesByChampId(prunedLocks);
          }

          // 2. Auto-sort 1..5 enemies into logical TOP/JG/MID/ADC/SUPP slots respecting manual locks
          setEnemySlots(
            buildOrderedEnemySlots(incomingDraft.enemyChampionIds, prunedLocks)
          );

          // 3. Auto-sort allies by assignedPosition (handling position swaps & champion trades) + partial fallback
          const targetAllyRoles = getAllySlotRoles(
            incomingDraft.localPlayerRole ?? null
          );
          const nextAllies: EditableAllySlot[] = targetAllyRoles.map(
            (slotRole) => ({
              slotRole,
              championId: null,
            })
          );
          const slotIdxByRole = new Map<Role, number>(
            targetAllyRoles.map((r, idx) => [r, idx])
          );

          const unassignedCandidates: PartialPickCandidate[] = [];
          for (const ally of incomingDraft.allies) {
            if (ally.role && slotIdxByRole.has(ally.role)) {
              const idx = slotIdxByRole.get(ally.role)!;
              if (nextAllies[idx]!.championId === null) {
                nextAllies[idx] = {
                  slotRole: ally.role,
                  championId: ally.championId,
                };
                continue;
              }
            }
            const meta = champById.get(ally.championId);
            if (meta) {
              unassignedCandidates.push({
                championId: meta.championId,
                key: meta.key,
                roles: meta.roles,
                attackRange: meta.attackRange,
              });
            }
          }

          if (unassignedCandidates.length > 0) {
            const openRoles = nextAllies
              .filter((a) => a.championId === null)
              .map((a) => a.slotRole);
            const fallbackSolved = resolvePartialRoles(
              unassignedCandidates,
              clientRoleWeightsMap,
              {},
              openRoles
            );
            for (const role of openRoles) {
              const hit = fallbackSolved[role];
              const idx = slotIdxByRole.get(role);
              if (hit && idx !== undefined) {
                nextAllies[idx] = {
                  slotRole: role,
                  championId: hit.championId,
                };
              }
            }
          }

          setAllySlots(nextAllies);
        } else {
          setMissingSmiteWarning(false);
        }
      },
      () => {
        setLcuStatus('DISCONNECTED');
      }
    );
  }, [lcuAutoSync, buildOrderedEnemySlots, champById, clientRoleWeightsMap]);

  const handleLoadPreset = useCallback(
    (presetKey: PresetDraftKey) => {
      if (lcuStatus === 'CHAMP_SELECT') {
        setLcuAutoSync(false);
      }
      const def = PRESET_DEFINITIONS[presetKey];
      const ids = def.enemyKeys
        .map((k) => champIdByKey.get(k))
        .filter((id): id is number => id !== undefined);
      setLockedRolesByChampId({});
      lockedRolesRef.current = {};
      setMapSide(def.mapSide);
      setEnemySlots(buildOrderedEnemySlots(ids, {}));
      setAllySlots(createEmptyAllies(null));
    },
    [champIdByKey, lcuStatus, buildOrderedEnemySlots]
  );

  const handleClearDraft = useCallback(() => {
    setLockedRolesByChampId({});
    lockedRolesRef.current = {};
    setEnemySlots(createEmptyEnemies());
    setAllySlots(createEmptyAllies(null));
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
      const removedId = prev[slotIndex]?.championId;
      if (removedId !== null && removedId !== undefined) {
        setLockedRolesByChampId((prevLocks) => {
          if (!(removedId in prevLocks)) return prevLocks;
          const nextLocks = { ...prevLocks };
          delete nextLocks[removedId];
          lockedRolesRef.current = nextLocks;
          return nextLocks;
        });
      }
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
        if (!slotA || !slotB || indexA === indexB) return prev;
        if (slotA.championId === null && slotB.championId === null) return prev;

        const resolvedById = new Map(
          (analysis?.resolvedEnemies ?? []).map((p) => [p.championId, p.role])
        );

        const roleA: Role =
          (slotA.championId !== null
            ? slotA.role ?? resolvedById.get(slotA.championId)
            : undefined) ?? ALL_ROLES[indexA]!;
        const roleB: Role =
          (slotB.championId !== null
            ? slotB.role ?? resolvedById.get(slotB.championId)
            : undefined) ?? ALL_ROLES[indexB]!;

        if (roleA === roleB) return prev;

        // Persist manual lock(s) indexed strictly by championId
        const nextLocks: Record<number, Role> = { ...lockedRolesRef.current };
        if (slotA.championId !== null) {
          nextLocks[slotA.championId] = roleB;
        }
        if (slotB.championId !== null) {
          nextLocks[slotB.championId] = roleA;
        }
        lockedRolesRef.current = nextLocks;
        setLockedRolesByChampId(nextLocks);

        // If moving into an empty slot during partial draft (1..4 picks), re-solve around the new lock
        const presentIds = prev
          .map((s) => s.championId)
          .filter((id): id is number => id !== null);
        if (presentIds.length < 5) {
          return buildOrderedEnemySlots(presentIds, nextLocks);
        }

        // Full 5-champion draft: swap the locked roles directly on the two slots
        const next = [...prev] as FiveEnemySlots;
        next[indexA] =
          slotA.championId !== null
            ? { championId: slotA.championId, role: roleB }
            : { championId: null };
        next[indexB] =
          slotB.championId !== null
            ? { championId: slotB.championId, role: roleA }
            : { championId: null };
        return next;
      });
    },
    [analysis, buildOrderedEnemySlots]
  );

  const handleResetEnemyRoles = useCallback(() => {
    lockedRolesRef.current = {};
    setLockedRolesByChampId({});
    setEnemySlots((prev) => {
      const presentIds = prev
        .map((s) => s.championId)
        .filter((id): id is number => id !== null);
      if (presentIds.length > 0 && presentIds.length < 5) {
        return buildOrderedEnemySlots(presentIds, {});
      }
      return prev.map((s) => ({ championId: s.championId })) as FiveEnemySlots;
    });
  }, [buildOrderedEnemySlots]);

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
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-8">
      <TacticalHeader
        patchVersion={patchVersion}
        dataFreshness={dataFreshness}
        analysisMode={analysisMode}
        lcuStatus={lcuStatus}
        lcuAutoSync={lcuAutoSync}
        hasAnySelection={hasAnySelection}
        onChangeAnalysisMode={setAnalysisMode}
        onToggleLcuAutoSync={() => setLcuAutoSync((prev) => !prev)}
        onLoadPreset={handleLoadPreset}
        onClearDraft={handleClearDraft}
      />

      <main
        id="main-cockpit"
        className="mx-auto max-w-[1440px] space-y-3 px-4 pt-3 sm:px-6"
      >
        {/* View Switcher + Discrete Routine Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Secciones de BullakKayn Coach"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'CHAMP_SELECT'}
              data-testid="tab-champ-select"
              onClick={() => setActiveView('CHAMP_SELECT')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'CHAMP_SELECT'
                  ? 'bg-sky-500/20 text-sky-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Champ Select
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'PERSONAL_COACH'}
              data-testid="tab-personal-coach"
              onClick={() => setActiveView('PERSONAL_COACH')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'PERSONAL_COACH'
                  ? 'bg-purple-500/25 text-purple-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Coach Personal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'WARMUP'}
              data-testid="tab-warmup"
              onClick={() => setActiveView('WARMUP')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'WARMUP'
                  ? 'border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] text-[var(--form-blue-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Calentamiento
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'CONNECTIONS'}
              data-testid="tab-connections"
              onClick={() => setActiveView('CONNECTIONS')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'CONNECTIONS'
                  ? 'bg-emerald-500/20 text-emerald-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Conexiones
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'DIAGNOSTICS'}
              data-testid="tab-diagnostics"
              onClick={() => setActiveView('DIAGNOSTICS')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'DIAGNOSTICS'
                  ? 'bg-amber-500/20 text-amber-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Diagnóstico
            </button>
          </div>
        </div>

        {personalDiagnosis?.sessionTiltAlert.active ? (
          <div
            role="alert"
            data-testid="session-tilt-banner"
            className="flex items-center gap-2 rounded-xl border border-amber-500/60 bg-amber-950/60 px-4 py-2.5 text-xs font-semibold text-amber-100"
          >
            <AlertTriangleIcon className="h-4 w-4 shrink-0 text-amber-300" />
            <span>{personalDiagnosis.sessionTiltAlert.message}</span>
          </div>
        ) : null}

        {activeView === 'CONNECTIONS' ? (
          <ConnectionsPanel
            onKeysStatusChanged={({ hasRiotApiKey, hasGeminiApiKey }) => {
              setHasRiotKey(hasRiotApiKey);
              setHasGeminiKey(hasGeminiApiKey);
            }}
          />
        ) : activeView === 'DIAGNOSTICS' ? (
          <DiagnosticsPanel />
        ) : activeView === 'WARMUP' ? (
          <WarmupArenaView />
        ) : activeView === 'PERSONAL_COACH' ? (
          <PersonalCoachDashboard
            minimapUrl={minimapUrl}
            mapNodes={mapNodes}
            hasRiotApiKey={hasRiotKey}
            hasGeminiApiKey={hasGeminiKey}
            onDiagnosisLoaded={setPersonalDiagnosis}
          />
        ) : (
        <>
        <FirstUseGuide />
        {missingSmiteWarning && lcuStatus === 'CHAMP_SELECT' ? (
          <div
            role="alert"
            data-testid="missing-smite-banner"
            className="flex items-center gap-2.5 rounded-xl border border-rose-500/70 bg-rose-950/80 px-4 py-3 text-sm font-semibold text-rose-100"
          >
            <AlertTriangleIcon className="h-5 w-5 shrink-0 text-rose-300" />
            <span>
              ¡Atención! No tenés Aplastar (Smite) equipado en Champ Select. Cambiá uno de tus hechizos antes de que cierre la sala.
            </span>
          </div>
        ) : null}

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
                  ? 'Cada pick enemigo y aliado se ubica automáticamente en su rol probable (podés fijar o mover picks raros en 1 clic). Al llegar a 5/5 se calculan forma, ítems, runas y ruta.'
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
              className={`space-y-3 transition-opacity ${
                isAnalyzing ? 'opacity-80' : 'opacity-100'
              }`}
            >
              {/* First screen (10-second read, fits in 1366x768 without scrolling) */}
              <div
                data-testid="champ-select-first-screen"
                className="grid grid-cols-1 gap-3 lg:grid-cols-12"
              >
                <div className="flex flex-col lg:col-span-7">
                  <FormRecommendationCard
                    recommendation={analysis.formRecommendation}
                    championNamesToHighlight={highlightNames}
                    enemyCount={analysis.resolvedEnemies.length}
                    firstCore={analysis.orderedBuild.firstCore}
                    boots={analysis.orderedBuild.boots}
                    firstClearRoute={analysis.pathingPlan.routeName}
                    singleFocusLabel={personalDiagnosis?.routine.primary.label ?? null}
                  />
                </div>
                <div className="lg:col-span-5">
                  <RunePagePanel runes={analysis.runes} />
                </div>
              </div>

              {/* Detail sub-tabs so secondary depth stays clean and scannable */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div
                  role="tablist"
                  aria-label="Detalles de Champ Select"
                  data-testid="champ-select-detail-tabs"
                  className="inline-flex flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5"
                >
                  {(
                    [
                      { key: 'BUILD', label: 'Build completa' },
                      { key: 'MAP', label: 'Mapa y Clear' },
                      { key: 'SKILLS', label: 'Habilidades' },
                      { key: 'PLAYBOOK', label: 'Playbook de Runas' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={detailTab === tab.key}
                      data-testid={`detail-tab-${tab.key.toLowerCase()}`}
                      onClick={() => setDetailTab(tab.key)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                        detailTab === tab.key
                          ? 'bg-sky-500/20 text-sky-100'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const enemyJg = analysis.resolvedEnemies.find(
                    (e) => e.role === 'JUNGLE'
                  );
                  if (!enemyJg || !personalDiagnosis) return null;
                  const row = personalDiagnosis.matchupNotebook.find(
                    (r) => r.enemyJunglerId === enemyJg.championId
                  );
                  if (!row) return null;
                  return (
                    <div
                      data-testid="champ-select-matchup-note"
                      className="rounded-lg border border-purple-500/35 bg-purple-950/15 px-3 py-1 text-xs text-[var(--text-secondary)]"
                    >
                      <span className="font-semibold text-purple-200">
                        vs {row.enemyJunglerName}:
                      </span>{' '}
                      {row.games}p · {row.winrate}% WR · GD@10:{' '}
                      {row.avgGoldDiffAt10 ?? '—'}
                      {row.note ? ` · "${row.note}"` : ''}
                    </div>
                  );
                })()}
              </div>

              {detailTab === 'BUILD' ? (
                <div className="space-y-3">
                  {analysis.otpBuildVerdict ? (
                    <PurpleOtpAuditCard
                      verdict={analysis.otpBuildVerdict}
                      enemyCount={analysis.resolvedEnemies.length}
                    />
                  ) : null}
                  <OrderedBuildTrack
                    orderedBuild={analysis.orderedBuild}
                    otpTopCoreItemIds={otpTopCoreItemIds}
                    firstBackPlan={analysis.firstBackPlan}
                  />
                  <OtpMetaPanel
                    patchVersion={patchVersion}
                    hasRiotApiKey={hasRiotKey}
                    otpStats={otpStats}
                    recommendedForm={analysis.formRecommendation.recommendedForm}
                    onOtpStatsSynced={setOtpStats}
                  />
                </div>
              ) : detailTab === 'MAP' ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <JunglePathingMap
                      minimapUrl={minimapUrl}
                      mapNodes={mapNodes}
                      pathingPlan={analysis.pathingPlan}
                      recommendedForm={analysis.formRecommendation.recommendedForm}
                      clearGuide={analysis.clearGuide}
                    />
                  </div>
                  <div className="lg:col-span-5">
                    <MacroBriefingPanel
                      macroPlan={analysis.macroPlan}
                      recommendedForm={analysis.formRecommendation.recommendedForm}
                      analysis={analysis}
                      hasGeminiApiKey={hasGeminiKey}
                    />
                  </div>
                </div>
              ) : detailTab === 'SKILLS' ? (
                <SkillOrderPanel
                  skillOrder={analysis.skillOrder}
                  recommendedForm={analysis.formRecommendation.recommendedForm}
                />
              ) : analysis.runePlaybook ? (
                <RunePlaybookPanel
                  playbook={analysis.runePlaybook}
                  patchGuardian={analysis.patchGuardian}
                />
              ) : null}
            </div>
          ) : null}
        </div>
        </>
        )}
      </main>

      <BrandFooter currentVersion="2.0.0" />
    </div>
  );
}
