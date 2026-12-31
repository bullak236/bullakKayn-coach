import { extractSeasonKey } from '@/engine/patchDiffDetector';
import type { KaynForm, SpellSlot } from '@/engine/types';
import type {
  CoachBenchmarksFile,
  DeathCauseTag,
  FocusMetricKey,
  MatchupNoteEntry,
  NormalizedPersonalMatch,
  QueueBucket,
  RoutineFocusState,
  RoutinePlan,
} from '@/lib/personalCoachSchemas';

export interface ExtractedMatchMetrics {
  matchKey: string;
  win: boolean | null;
  goldDiffAt10: number | null;
  xpDiffAt10: number | null;
  csDiffAt10: number | null;
  goldDiffAt14: number | null;
  xpDiffAt14: number | null;
  csDiffAt14: number | null;
  jungleCsAt10: number | null;
  csPerMin: number | null;
  csPerMinPost15: number | null;
  deaths: number | null;
  deathsPre10: number | null;
  deathsPreTransform: number | null;
  transformMin: number | null;
  deathsPreObjective: number | null;
  objectiveParticipation: {
    grubs: number | null;
    herald: number | null;
    dragons: number | null;
  };
  killParticipation: number | null;
  firstBackMin: number | null;
  firstItemMin: number | null;
  secondItemMin: number | null;
  thirdItemMin: number | null;
  avgUnspentGoldBeforeDeath: number | null;
  skillOrder1To4: SpellSlot[];
  controlWardsBought: number | null;
  wardsKilled: number | null;
  // Context only (never generate LP leak focuses)
  kda: number | null;
  damagePerMin: number | null;
  visionScore: number | null;
}

export interface LpLeakDiagnosis {
  metric: FocusMetricKey;
  label: string;
  description: string;
  direction: 'LOWER_IS_BETTER' | 'HIGHER_IS_BETTER';
  sampleSize: number;
  matchKeys: string[];
  currentMedian: number;
  personalTarget: number;
  highEloCeiling: number;
  normalizedGap: number;
  winVsLossHint: string | null;
}

export interface DeathListEntry {
  matchKey: string;
  timestampSec: number;
  minuteLabel: string;
  x: number | null;
  y: number | null;
  causeTag: DeathCauseTag | null;
}

export interface MatchupNotebookRow {
  enemyJunglerId: number;
  enemyJunglerName: string;
  games: number;
  wins: number;
  winrate: number;
  avgGoldDiffAt10: number | null;
  avgCsDiffAt10: number | null;
  note: string;
}

export interface RecommenderAuditSummary {
  auditedGames: number;
  matchedFormGames: number;
  matchedFormWinrate: number | null;
  divergedFormGames: number;
  divergedFormWinrate: number | null;
  note: string;
}

export interface SessionTiltAlert {
  active: boolean;
  lossStreak: number;
  threshold: number;
  message: string | null;
}

export interface MetricAvailabilityEntry {
  key: 'itemTimings' | 'skillOrder1To4' | 'transformTiming';
  label: string;
  status: 'AVAILABLE' | 'REQUIRES_RIOT_API';
  valueSummary: string;
  note: string;
}

export interface PersonalCoachDiagnosis {
  queueFilter: QueueBucket | 'ALL';
  seasonFilter: string | 'ALL';
  patchFilter: string | null;
  totalMatchesStored: number;
  comparableMatchCount: number;
  lpLeaksStatus: 'READY' | 'INSUFFICIENT_DATA';
  lpLeaks: LpLeakDiagnosis[];
  metricsAvailability: MetricAvailabilityEntry[];
  contextMetrics: {
    avgKda: number | null;
    avgDamagePerMin: number | null;
    avgVisionScore: number | null;
  };
  routine: RoutinePlan;
  deathAnalysis: {
    deaths: DeathListEntry[];
    countsByCause: Record<DeathCauseTag, number>;
    mostFrequentCause: DeathCauseTag | null;
  };
  matchupNotebook: MatchupNotebookRow[];
  recommenderAudit: RecommenderAuditSummary;
  sessionTiltAlert: SessionTiltAlert;
  availableSeasons: string[];
  availablePatches: string[];
}

const METRIC_META: Readonly<
  Record<
    FocusMetricKey,
    { label: string; description: string; direction: 'LOWER_IS_BETTER' | 'HIGHER_IS_BETTER' }
  >
> = {
  deaths: {
    label: 'Muertes totales',
    description: 'Reducir muertes evitables para no regalar tempo ni recompensas.',
    direction: 'LOWER_IS_BETTER',
  },
  deathsPre10: {
    label: 'Muertes antes del min 10',
    description: 'Sobrevivir el early game sin perder campamentos ni orbes gratis.',
    direction: 'LOWER_IS_BETTER',
  },
  csPerMin: {
    label: 'CS por minuto',
    description: 'Sostener eficiencia de clear y waves de transición durante toda la partida.',
    direction: 'HIGHER_IS_BETTER',
  },
  jungleCsAt10: {
    label: 'CS de jungla al min 10',
    description: 'Llegar a los dos primeros ciclos completos sin perder segundos muertos.',
    direction: 'HIGHER_IS_BETTER',
  },
  firstItemMin: {
    label: 'Minuto del 1.º ítem',
    description: 'Cerrar tu primer pico de core antes de que escalen las escaramuzas.',
    direction: 'LOWER_IS_BETTER',
  },
  firstBackMin: {
    label: 'Minuto del primer back',
    description: 'Respetar la ventana ideal de recall entre 3:15 y 3:50.',
    direction: 'LOWER_IS_BETTER',
  },
  deathsPreObjective: {
    label: 'Muertes 90 s antes de objetivo',
    description: 'Evitar pickoffs justo antes de dragón, heraldo o larvas.',
    direction: 'LOWER_IS_BETTER',
  },
  controlWardsBought: {
    label: 'Pinks compradas',
    description: 'Asegurar control de flancos y río en entradas con E.',
    direction: 'HIGHER_IS_BETTER',
  },
  wardsKilled: {
    label: 'Wards destruidos',
    description: 'Negar visión enemiga con Lente del Oráculo para flanquear limpio.',
    direction: 'HIGHER_IS_BETTER',
  },
  killParticipation: {
    label: 'Participación en kills (%)',
    description: 'Estar presente en peleas clave sin abandonar tu ritmo de farmeo.',
    direction: 'HIGHER_IS_BETTER',
  },
  goldDiffAt10: {
    label: 'Diferencia de oro al min 10',
    description: 'Generar ventaja temprana frente al jungla rival.',
    direction: 'HIGHER_IS_BETTER',
  },
  xpDiffAt10: {
    label: 'Diferencia de XP al min 10',
    description: 'No ceder nivel frente al jungla rival en los primeros 10 minutos.',
    direction: 'HIGHER_IS_BETTER',
  },
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatMinuteSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function findFrameAtMinute(
  match: NormalizedPersonalMatch,
  targetMin: number
) {
  if (!match.timeline || match.timeline.frames.length === 0) return null;
  let best = match.timeline.frames[0]!;
  let bestDiff = Math.abs(best.minute - targetMin);
  for (const frame of match.timeline.frames) {
    const diff = Math.abs(frame.minute - targetMin);
    if (diff < bestDiff) {
      best = frame;
      bestDiff = diff;
    }
  }
  return bestDiff <= 1 ? best : null;
}

/**
 * Replays purchase events while canceling out `ITEM_UNDO` reversals cleanly.
 */
function resolveEffectivePurchases(match: NormalizedPersonalMatch) {
  if (!match.timeline) return [];
  const stack: Array<{ timestampSec: number; itemId: number }> = [];
  for (const ev of match.timeline.itemEvents) {
    if (ev.type === 'ITEM_PURCHASED' && ev.itemId > 0) {
      stack.push({ timestampSec: ev.timestampSec, itemId: ev.itemId });
    } else if (ev.type === 'ITEM_UNDO') {
      const undoTarget = ev.beforeId ?? ev.itemId;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i]!.itemId === undoTarget) {
          stack.splice(i, 1);
          break;
        }
      }
    }
  }
  return stack;
}

export function extractMatchMetrics(
  match: NormalizedPersonalMatch,
  completedItemIds: ReadonlySet<number>
): ExtractedMatchMetrics {
  const durationMin = match.gameDurationSec > 0 ? match.gameDurationSec / 60 : null;
  const f10 = findFrameAtMinute(match, 10);
  const f14 = findFrameAtMinute(match, 14);
  const f15 = findFrameAtMinute(match, 15);

  const localCs10 =
    f10 && (f10.minionsKilled !== null || f10.jungleMinionsKilled !== null)
      ? (f10.minionsKilled ?? 0) + (f10.jungleMinionsKilled ?? 0)
      : null;
  const localCs14 =
    f14 && (f14.minionsKilled !== null || f14.jungleMinionsKilled !== null)
      ? (f14.minionsKilled ?? 0) + (f14.jungleMinionsKilled ?? 0)
      : null;
  const localCs15 =
    f15 && (f15.minionsKilled !== null || f15.jungleMinionsKilled !== null)
      ? (f15.minionsKilled ?? 0) + (f15.jungleMinionsKilled ?? 0)
      : null;

  const csPerMin =
    durationMin && match.stats.totalCs !== null
      ? round2(match.stats.totalCs / durationMin)
      : null;

  const csPerMinPost15 =
    durationMin && durationMin > 16 && match.stats.totalCs !== null && localCs15 !== null
      ? round2((match.stats.totalCs - localCs15) / (durationMin - 15))
      : null;

  const effectivePurchases = resolveEffectivePurchases(match);
  const firstBackEv = effectivePurchases.find((p) => p.timestampSec >= 120);
  const completedTimes = effectivePurchases
    .filter((p) => completedItemIds.has(p.itemId))
    .map((p) => p.timestampSec);

  const tl = match.timeline;
  const deathsPre10 = tl
    ? tl.deaths.filter((d) => d.timestampSec < 600).length
    : null;
  const transformSec = tl?.transformMinuteSec ?? null;
  const deathsPreTransform =
    tl && transformSec !== null
      ? tl.deaths.filter((d) => d.timestampSec < transformSec).length
      : null;

  const deathsPreObjective = tl
    ? tl.deaths.filter((d) =>
        tl.objectives.some(
          (obj) =>
            obj.timestampSec >= d.timestampSec &&
            obj.timestampSec - d.timestampSec <= 90
        )
      ).length
    : null;

  const objectiveParticipation = tl
    ? {
        grubs: tl.objectives.filter(
          (o) => o.monsterType === 'HORDE' && o.participantInvolved
        ).length,
        herald: tl.objectives.filter(
          (o) => o.monsterType === 'RIFTHERALD' && o.participantInvolved
        ).length,
        dragons: tl.objectives.filter(
          (o) => o.monsterType === 'DRAGON' && o.participantInvolved
        ).length,
      }
    : { grubs: null, herald: null, dragons: null };

  let avgUnspentGoldBeforeDeath: number | null = null;
  if (tl && tl.deaths.length > 0) {
    const samples: number[] = [];
    for (const d of tl.deaths) {
      let prevFrame: (typeof tl.frames)[number] | null = null;
      for (const fr of tl.frames) {
        if (fr.timestampSec <= d.timestampSec) {
          prevFrame = fr;
        }
      }
      if (prevFrame && prevFrame.currentGold !== null) {
        samples.push(prevFrame.currentGold);
      }
    }
    if (samples.length > 0) {
      avgUnspentGoldBeforeDeath = Math.round(
        samples.reduce((sum, v) => sum + v, 0) / samples.length
      );
    }
  }

  const kp =
    match.stats.teamKills &&
    match.stats.teamKills > 0 &&
    match.stats.kills !== null &&
    match.stats.assists !== null
      ? round2(
          ((match.stats.kills + match.stats.assists) / match.stats.teamKills) * 100
        )
      : null;

  const kda =
    match.stats.kills !== null &&
    match.stats.deaths !== null &&
    match.stats.assists !== null
      ? round2(
          (match.stats.kills + match.stats.assists) /
            Math.max(1, match.stats.deaths)
        )
      : null;

  const damagePerMin =
    durationMin && match.stats.totalDamageToChampions !== null
      ? Math.round(match.stats.totalDamageToChampions / durationMin)
      : null;

  return {
    matchKey: match.matchKey,
    win: match.win,
    goldDiffAt10:
      f10 && f10.gold !== null && f10.enemyJgGold !== null
        ? Math.round(f10.gold - f10.enemyJgGold)
        : null,
    xpDiffAt10:
      f10 && f10.xp !== null && f10.enemyJgXp !== null
        ? Math.round(f10.xp - f10.enemyJgXp)
        : null,
    csDiffAt10:
      f10 && localCs10 !== null && f10.enemyJgCs !== null
        ? localCs10 - f10.enemyJgCs
        : null,
    goldDiffAt14:
      f14 && f14.gold !== null && f14.enemyJgGold !== null
        ? Math.round(f14.gold - f14.enemyJgGold)
        : null,
    xpDiffAt14:
      f14 && f14.xp !== null && f14.enemyJgXp !== null
        ? Math.round(f14.xp - f14.enemyJgXp)
        : null,
    csDiffAt14:
      f14 && localCs14 !== null && f14.enemyJgCs !== null
        ? localCs14 - f14.enemyJgCs
        : null,
    jungleCsAt10: f10?.jungleMinionsKilled ?? null,
    csPerMin,
    csPerMinPost15,
    deaths: match.stats.deaths,
    deathsPre10,
    deathsPreTransform,
    transformMin: transformSec !== null ? round2(transformSec / 60) : null,
    deathsPreObjective,
    objectiveParticipation,
    killParticipation: kp,
    firstBackMin: firstBackEv ? round2(firstBackEv.timestampSec / 60) : null,
    firstItemMin:
      completedTimes[0] !== undefined ? round2(completedTimes[0] / 60) : null,
    secondItemMin:
      completedTimes[1] !== undefined ? round2(completedTimes[1] / 60) : null,
    thirdItemMin:
      completedTimes[2] !== undefined ? round2(completedTimes[2] / 60) : null,
    avgUnspentGoldBeforeDeath,
    skillOrder1To4: tl
      ? tl.skillEvents.slice(0, 4).map((e) => e.skillSlot)
      : [],
    controlWardsBought: match.stats.controlWardsBought,
    wardsKilled: match.stats.wardsKilled,
    kda,
    damagePerMin,
    visionScore: match.stats.visionScore,
  };
}

function getMetricValue(m: ExtractedMatchMetrics, key: FocusMetricKey): number | null {
  return m[key];
}

function getCeilingValue(
  benchmarks: CoachBenchmarksFile,
  key: FocusMetricKey
): number {
  const c = benchmarks.highEloCeiling;
  switch (key) {
    case 'deaths':
      return c.deathsMax;
    case 'deathsPre10':
      return c.deathsPre10Max;
    case 'csPerMin':
      return c.csPerMinMin;
    case 'jungleCsAt10':
      return c.jungleCsAt10Min;
    case 'firstItemMin':
      return c.firstItemMinMax;
    case 'firstBackMin':
      return c.firstBackMinRange[1];
    case 'deathsPreObjective':
      return c.deathsPreObjectiveMax;
    case 'controlWardsBought':
      return c.controlWardsMin;
    case 'wardsKilled':
      return c.wardsKilledMin;
    case 'killParticipation':
      return c.killParticipationMin;
    case 'goldDiffAt10':
      return c.goldDiffAt10Min;
    case 'xpDiffAt10':
      return c.xpDiffAt10Min;
  }
}

function computePersonalTarget(
  key: FocusMetricKey,
  currentMed: number,
  benchmarks: CoachBenchmarksFile
): number {
  const ceiling = getCeilingValue(benchmarks, key);
  const delta = benchmarks.stepUpDeltas[key];
  const meta = METRIC_META[key];
  if (meta.direction === 'LOWER_IS_BETTER') {
    return round2(Math.max(ceiling, currentMed + delta));
  }
  return round2(Math.min(ceiling, currentMed + delta));
}

function makeDefaultFocus(metric: FocusMetricKey): RoutineFocusState {
  const meta = METRIC_META[metric];
  return {
    metric,
    label: meta.label,
    description: meta.description,
    recentResults: [],
    masteredCount: 0,
  };
}

const RIOT_API_TIMELINE_METRICS: ReadonlySet<FocusMetricKey> = new Set([
  'firstItemMin',
  'firstBackMin',
]);

const DEFAULT_LCU_EVALUABLE_FALLBACKS: readonly FocusMetricKey[] = [
  'deaths',
  'csPerMin',
  'controlWardsBought',
  'wardsKilled',
  'killParticipation',
  'deathsPre10',
  'deathsPreObjective',
  'jungleCsAt10',
  'goldDiffAt10',
  'xpDiffAt10',
];

export function createDefaultRoutinePlan(
  candidates: ReadonlyArray<{ metric: FocusMetricKey; label: string; description: string }> = [],
  evaluableMetrics?: ReadonlySet<FocusMetricKey>
): RoutinePlan {
  const isAllowed = (k: FocusMetricKey) =>
    evaluableMetrics ? evaluableMetrics.has(k) : !RIOT_API_TIMELINE_METRICS.has(k);

  const picked: FocusMetricKey[] = [];
  for (const c of candidates) {
    if (isAllowed(c.metric) && !picked.includes(c.metric)) picked.push(c.metric);
  }
  for (const fk of DEFAULT_LCU_EVALUABLE_FALLBACKS) {
    if (isAllowed(fk) && !picked.includes(fk)) picked.push(fk);
  }
  for (const fk of DEFAULT_LCU_EVALUABLE_FALLBACKS) {
    if (!picked.includes(fk)) picked.push(fk);
  }
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    primary: makeDefaultFocus(picked[0]!),
    secondaries: [makeDefaultFocus(picked[1]!), makeDefaultFocus(picked[2]!)],
    history: [],
  };
}

/**
 * Evaluates mastery (7 of the last 10 evaluable games) and rotates mastered
 * or unevaluable focuses automatically to the next evaluable candidate LP leak.
 */
export function evaluateAndRotateRoutine(
  plan: RoutinePlan,
  nextCandidates: ReadonlyArray<{ metric: FocusMetricKey; label: string; description: string }>,
  evaluableMetrics?: ReadonlySet<FocusMetricKey>
): RoutinePlan {
  const isAllowed = (k: FocusMetricKey) =>
    evaluableMetrics ? evaluableMetrics.has(k) : !RIOT_API_TIMELINE_METRICS.has(k);

  const isMastered = (focus: RoutineFocusState) => {
    const evaluable = focus.recentResults.filter((r) => r !== 'NO_DATA').slice(-10);
    const metCount = evaluable.filter((r) => r === 'MET').length;
    return evaluable.length >= 7 && metCount >= 7;
  };

  const activeMetrics = new Set<FocusMetricKey>([
    plan.primary.metric,
    plan.secondaries[0].metric,
    plan.secondaries[1].metric,
  ]);
  const history = [...plan.history];
  const queue = nextCandidates.filter(
    (c) => isAllowed(c.metric) && !activeMetrics.has(c.metric)
  );
  const pullNext = (preferredFallbacks: readonly FocusMetricKey[]): RoutineFocusState => {
    const hit = queue.shift();
    if (hit) {
      activeMetrics.add(hit.metric);
      return makeDefaultFocus(hit.metric);
    }
    for (const fk of [...preferredFallbacks, ...DEFAULT_LCU_EVALUABLE_FALLBACKS]) {
      if (isAllowed(fk) && !activeMetrics.has(fk)) {
        activeMetrics.add(fk);
        return makeDefaultFocus(fk);
      }
    }
    return makeDefaultFocus('deaths');
  };

  let primary = plan.primary;
  let sec0 = plan.secondaries[0];
  let sec1 = plan.secondaries[1];
  let rotated = false;

  if (isMastered(primary) || !isAllowed(primary.metric)) {
    if (isMastered(primary)) {
      history.push({
        metric: primary.metric,
        label: primary.label,
        masteredAt: new Date().toISOString(),
      });
    }
    activeMetrics.delete(primary.metric);
    primary = sec0;
    sec0 = sec1;
    sec1 = pullNext(['wardsKilled', 'controlWardsBought', 'csPerMin']);
    rotated = true;
  }

  if (isMastered(sec0) || !isAllowed(sec0.metric)) {
    if (isMastered(sec0)) {
      history.push({
        metric: sec0.metric,
        label: sec0.label,
        masteredAt: new Date().toISOString(),
      });
    }
    activeMetrics.delete(sec0.metric);
    sec0 = pullNext(['killParticipation', 'deathsPre10', 'csPerMin']);
    rotated = true;
  }

  if (isMastered(sec1) || !isAllowed(sec1.metric)) {
    if (isMastered(sec1)) {
      history.push({
        metric: sec1.metric,
        label: sec1.label,
        masteredAt: new Date().toISOString(),
      });
    }
    activeMetrics.delete(sec1.metric);
    sec1 = pullNext(['controlWardsBought', 'wardsKilled', 'deaths']);
    rotated = true;
  }

  // Final safety check in case primary became unevaluable after promotion from sec0/sec1
  if (!isAllowed(primary.metric)) {
    activeMetrics.delete(primary.metric);
    primary = pullNext(['deaths', 'csPerMin', 'controlWardsBought']);
    rotated = true;
  }

  if (!rotated) return plan;

  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    primary,
    secondaries: [sec0, sec1],
    history,
  };
}

function majorMinorOf(version: string): string {
  const parts = version.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
}

export function buildPersonalCoachDiagnosis(params: {
  matches: readonly NormalizedPersonalMatch[];
  benchmarks: CoachBenchmarksFile;
  completedItemIds: ReadonlySet<number>;
  queueFilter: QueueBucket | 'ALL';
  seasonFilter?: string | 'ALL';
  patchFilter: string | null;
  championNamesById: ReadonlyMap<number, string>;
  matchupNotes: Record<string, MatchupNoteEntry>;
  existingRoutine: RoutinePlan | null;
  tiltAlertEnabled: boolean;
  tiltLossStreakThreshold: number;
}): PersonalCoachDiagnosis {
  const seasonFilter = params.seasonFilter ?? 'ALL';
  const nonRemakes = params.matches.filter((m) => !m.isRemake && m.mapId === 11);
  const availableSeasons = Array.from(
    new Set(nonRemakes.map((m) => extractSeasonKey(m.gameVersion)))
  ).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  const availablePatches = Array.from(
    new Set(nonRemakes.map((m) => majorMinorOf(m.gameVersion)))
  ).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  const filtered = nonRemakes
    .filter((m) => params.queueFilter === 'ALL' || m.queueBucket === params.queueFilter)
    .filter(
      (m) =>
        seasonFilter === 'ALL' ||
        extractSeasonKey(m.gameVersion) === seasonFilter
    )
    .filter(
      (m) =>
        !params.patchFilter ||
        majorMinorOf(m.gameVersion) === majorMinorOf(params.patchFilter)
    )
    .sort((a, b) => b.gameCreation - a.gameCreation);

  const metricsList = filtered.map((m) =>
    extractMatchMetrics(m, params.completedItemIds)
  );

  // Determine which metrics are actually evaluable from the current sample
  const itemTimingCount = metricsList.filter(
    (m) => m.firstItemMin !== null || m.firstBackMin !== null
  ).length;
  const skillOrderCount = metricsList.filter(
    (m) => m.skillOrder1To4.length > 0
  ).length;
  const transformTimingCount = metricsList.filter(
    (m) => m.transformMin !== null
  ).length;

  const avgFirstItem = median(
    metricsList.map((m) => m.firstItemMin).filter((v): v is number => v !== null)
  );
  const avgTransform = median(
    metricsList.map((m) => m.transformMin).filter((v): v is number => v !== null)
  );

  const metricsAvailability: MetricAvailabilityEntry[] = [
    {
      key: 'itemTimings',
      label: 'Compras de ítems y primer back',
      status: itemTimingCount > 0 ? 'AVAILABLE' : 'REQUIRES_RIOT_API',
      valueSummary:
        itemTimingCount > 0
          ? `Disponible (${itemTimingCount}/${filtered.length} partidas${avgFirstItem !== null ? ` · 1.º ítem med. ${round2(avgFirstItem)}m` : ''})`
          : 'No disponible — requiere Riot API',
      note: 'El timeline local del LCU no incluye eventos ITEM_PURCHASED ni ITEM_UNDO.',
    },
    {
      key: 'skillOrder1To4',
      label: 'Subida de habilidades (niveles 1–4)',
      status: skillOrderCount > 0 ? 'AVAILABLE' : 'REQUIRES_RIOT_API',
      valueSummary:
        skillOrderCount > 0
          ? `Disponible (${skillOrderCount}/${filtered.length} partidas)`
          : 'No disponible — requiere Riot API',
      note: 'El timeline local del LCU no incluye eventos SKILL_LEVEL_UP.',
    },
    {
      key: 'transformTiming',
      label: 'Minuto de transformación',
      status: transformTimingCount > 0 ? 'AVAILABLE' : 'REQUIRES_RIOT_API',
      valueSummary:
        transformTimingCount > 0
          ? `Disponible (${transformTimingCount}/${filtered.length} partidas${avgTransform !== null ? ` · med. ${round2(avgTransform)}m` : ''})`
          : 'No disponible — requiere Riot API',
      note: 'El LCU no incluye championTransform ni evento de transformación en timeline.',
    },
  ];

  const evaluableMetrics = new Set<FocusMetricKey>();
  if (filtered.length === 0) {
    for (const key of DEFAULT_LCU_EVALUABLE_FALLBACKS) {
      evaluableMetrics.add(key);
    }
  } else {
    for (const key of Object.keys(METRIC_META) as FocusMetricKey[]) {
      const hasData = metricsList.some((m) => getMetricValue(m, key) !== null);
      if (hasData) evaluableMetrics.add(key);
    }
    if (evaluableMetrics.size < 3) {
      for (const key of DEFAULT_LCU_EVALUABLE_FALLBACKS) {
        evaluableMetrics.add(key);
      }
    }
  }

  // Context averages (never generate LP leaks)
  const kdaVals = metricsList.map((m) => m.kda).filter((v): v is number => v !== null);
  const dpmVals = metricsList
    .map((m) => m.damagePerMin)
    .filter((v): v is number => v !== null);
  const visVals = metricsList
    .map((m) => m.visionScore)
    .filter((v): v is number => v !== null);

  const avg = (arr: number[]) =>
    arr.length > 0 ? round2(arr.reduce((s, v) => s + v, 0) / arr.length) : null;

  // LP Leaks (>= 10 comparable matches required)
  const lpLeaksStatus: 'READY' | 'INSUFFICIENT_DATA' =
    filtered.length >= 10 ? 'READY' : 'INSUFFICIENT_DATA';
  const lpLeaks: LpLeakDiagnosis[] = [];

  if (lpLeaksStatus === 'READY') {
    const candidateKeys = Object.keys(METRIC_META) as FocusMetricKey[];
    for (const key of candidateKeys) {
      const meta = METRIC_META[key];
      const validPairs = metricsList
        .map((m) => ({ matchKey: m.matchKey, win: m.win, val: getMetricValue(m, key) }))
        .filter((p): p is { matchKey: string; win: boolean | null; val: number } => p.val !== null);

      if (validPairs.length < 5) continue;
      const values = validPairs.map((p) => p.val);
      const currentMed = median(values)!;
      const ceiling = getCeilingValue(params.benchmarks, key);
      const denom = Math.max(1, Math.abs(ceiling));

      const rawGap =
        meta.direction === 'LOWER_IS_BETTER'
          ? currentMed - ceiling
          : ceiling - currentMed;
      if (rawGap <= 0) continue;

      const normalizedGap = round2(rawGap / denom);
      const personalTarget = computePersonalTarget(key, currentMed, params.benchmarks);

      const winsVals = validPairs.filter((p) => p.win === true).map((p) => p.val);
      const lossVals = validPairs.filter((p) => p.win === false).map((p) => p.val);
      const winMed = median(winsVals);
      const lossMed = median(lossVals);
      const winVsLossHint =
        winMed !== null && lossMed !== null
          ? `Pista (no causa): en victorias tu mediana es ${round2(winMed)} y en derrotas ${round2(lossMed)}.`
          : null;

      lpLeaks.push({
        metric: key,
        label: meta.label,
        description: meta.description,
        direction: meta.direction,
        sampleSize: validPairs.length,
        matchKeys: validPairs.slice(0, 6).map((p) => p.matchKey),
        currentMedian: round2(currentMed),
        personalTarget,
        highEloCeiling: ceiling,
        normalizedGap,
        winVsLossHint,
      });
    }

    lpLeaks.sort((a, b) => b.normalizedGap - a.normalizedGap);
  }

  // Routine evaluation + rotation (strictly over evaluable metrics)
  const leakCandidates = lpLeaks
    .filter((l) => evaluableMetrics.has(l.metric))
    .map((l) => ({
      metric: l.metric,
      label: l.label,
      description: l.description,
    }));

  const baseRoutine =
    params.existingRoutine ??
    createDefaultRoutinePlan(leakCandidates, evaluableMetrics);

  const routine = evaluateAndRotateRoutine(
    baseRoutine,
    leakCandidates,
    evaluableMetrics
  );

  // Extra 1: Death tagging & most frequent cause
  const deaths: DeathListEntry[] = [];
  const countsByCause: Record<DeathCauseTag, number> = {
    INVADE_SIN_INFO: 0,
    GANK_FORZADO: 0,
    PELEA_OBJETIVO: 0,
    UNO_V_UNO_SIN_FORMA: 0,
    SOBRE_EXTENSION: 0,
  };
  for (const m of filtered) {
    if (!m.timeline) continue;
    for (const d of m.timeline.deaths) {
      const tag = m.postGameReview?.deathTags[String(d.timestampSec)] ?? d.causeTag;
      if (tag) countsByCause[tag]++;
      deaths.push({
        matchKey: m.matchKey,
        timestampSec: d.timestampSec,
        minuteLabel: formatMinuteSec(d.timestampSec),
        x: d.x,
        y: d.y,
        causeTag: tag,
      });
    }
  }
  let mostFrequentCause: DeathCauseTag | null = null;
  let bestCauseCount = 0;
  for (const [cause, count] of Object.entries(countsByCause) as Array<
    [DeathCauseTag, number]
  >) {
    if (count > bestCauseCount) {
      bestCauseCount = count;
      mostFrequentCause = cause;
    }
  }

  // Extra 2: Matchup notebook by enemy jungler
  const byEnemyJg = new Map<
    number,
    { games: number; wins: number; gd10: number[]; csd10: number[] }
  >();
  for (let i = 0; i < filtered.length; i++) {
    const m = filtered[i]!;
    const met = metricsList[i]!;
    if (!m.enemyJunglerId) continue;
    const entry = byEnemyJg.get(m.enemyJunglerId) ?? {
      games: 0,
      wins: 0,
      gd10: [],
      csd10: [],
    };
    entry.games++;
    if (m.win) entry.wins++;
    if (met.goldDiffAt10 !== null) entry.gd10.push(met.goldDiffAt10);
    if (met.csDiffAt10 !== null) entry.csd10.push(met.csDiffAt10);
    byEnemyJg.set(m.enemyJunglerId, entry);
  }
  const matchupNotebook: MatchupNotebookRow[] = Array.from(byEnemyJg.entries())
    .map(([id, data]) => {
      const saved = params.matchupNotes[String(id)];
      return {
        enemyJunglerId: id,
        enemyJunglerName:
          saved?.enemyJunglerName ??
          params.championNamesById.get(id) ??
          `Campeón #${id}`,
        games: data.games,
        wins: data.wins,
        winrate: round2((data.wins / data.games) * 100),
        avgGoldDiffAt10:
          data.gd10.length > 0
            ? Math.round(data.gd10.reduce((s, v) => s + v, 0) / data.gd10.length)
            : null,
        avgCsDiffAt10:
          data.csd10.length > 0
            ? round2(data.csd10.reduce((s, v) => s + v, 0) / data.csd10.length)
            : null,
        note: saved?.note ?? '',
      };
    })
    .sort((a, b) => b.games - a.games);

  // Extra 3: Recommender audit (informational only; never alters engine-weights.json)
  let matchedFormGames = 0;
  let matchedFormWins = 0;
  let divergedFormGames = 0;
  let divergedFormWins = 0;
  for (const m of filtered) {
    const suggested: KaynForm | null = m.postGameReview?.suggestedFormByEngine ?? null;
    const played: KaynForm | null = m.postGameReview?.style ?? m.style;
    if (!suggested || !played) continue;
    if (suggested === played) {
      matchedFormGames++;
      if (m.win) matchedFormWins++;
    } else {
      divergedFormGames++;
      if (m.win) divergedFormWins++;
    }
  }
  const auditedGames = matchedFormGames + divergedFormGames;

  // Extra 6: Session tilt alert (consecutive SoloQ losses)
  const soloQRecent = nonRemakes
    .filter((m) => m.queueId === 420)
    .sort((a, b) => b.gameCreation - a.gameCreation);
  let lossStreak = 0;
  for (const m of soloQRecent) {
    if (m.win === false) lossStreak++;
    else break;
  }
  const tiltActive =
    params.tiltAlertEnabled && lossStreak >= params.tiltLossStreakThreshold;

  return {
    queueFilter: params.queueFilter,
    seasonFilter,
    patchFilter: params.patchFilter,
    totalMatchesStored: nonRemakes.length,
    comparableMatchCount: filtered.length,
    lpLeaksStatus,
    lpLeaks,
    metricsAvailability,
    contextMetrics: {
      avgKda: avg(kdaVals),
      avgDamagePerMin: avg(dpmVals),
      avgVisionScore: avg(visVals),
    },
    routine,
    deathAnalysis: {
      deaths: deaths.slice(0, 60),
      countsByCause,
      mostFrequentCause,
    },
    matchupNotebook,
    recommenderAudit: {
      auditedGames,
      matchedFormGames,
      matchedFormWinrate:
        matchedFormGames > 0
          ? round2((matchedFormWins / matchedFormGames) * 100)
          : null,
      divergedFormGames,
      divergedFormWinrate:
        divergedFormGames > 0
          ? round2((divergedFormWins / divergedFormGames) * 100)
          : null,
      note:
        auditedGames > 0
          ? 'Comparación informativa entre la forma sugerida por formScorer y la jugada. No modifica pesos automáticamente.'
          : 'Registrá la forma sugerida y jugada en post-partida rápida para auditar al recomendador.',
    },
    sessionTiltAlert: {
      active: tiltActive,
      lossStreak,
      threshold: params.tiltLossStreakThreshold,
      message: tiltActive
        ? `Llevás ${lossStreak} derrotas seguidas en SoloQ. Tomate una pausa corta antes de volver a encolar.`
        : null,
    },
    availableSeasons,
    availablePatches,
  };
}
