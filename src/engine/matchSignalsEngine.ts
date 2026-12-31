import type { ItemStaticData } from '@/engine/types';
import type {
  NormalizedPersonalMatch,
  TimelineMinuteFrame,
} from '@/lib/personalCoachSchemas';

export type SignalPrecision = 'EXACT_EVENT' | 'MINUTE_FRAME_APPROX' | 'UNAVAILABLE';

export type MapZoneId =
  | 'TOP_LANE'
  | 'MID_LANE'
  | 'BOT_LANE'
  | 'TOP_RIVER'
  | 'BOT_RIVER'
  | 'BLUE_JUNGLE'
  | 'RED_JUNGLE'
  | 'BASE'
  | 'UNKNOWN';

export interface DeathSignal {
  matchKey: string;
  timestampSec: number;
  minuteLabel: string;
  goldDiffAtTime: number | null;
  levelDiffAtTime: number | null;
  unspentGold: number | null;
  secToNextObjective: number | null;
  participantsInvolved: number | null;
  mapZone: MapZoneId;
  lostAfterDeath: string[];
  precision: SignalPrecision;
  precisionNote: string;
}

export interface ObjectiveSignal {
  matchKey: string;
  timestampSec: number;
  minuteLabel: string;
  monsterType: string;
  involved: boolean;
  goldDiffAtTime: number | null;
  levelDiffAtTime: number | null;
  participantsInvolved: number | null;
  mapZone: MapZoneId;
  lostAfterObjective: string[];
  precision: SignalPrecision;
  precisionNote: string;
}

export interface FirstClearEfficiencySignal {
  jungleCsAt4: number | null;
  levelAt4: number | null;
  benchmarkCs: 24;
  benchmarkLevel: 4;
  metBenchmark: boolean | null;
  precision: SignalPrecision;
  precisionNote: string;
}

export interface RecallQualitySignal {
  timestampSec: number;
  minuteLabel: string;
  goldBeforeRecall: number | null;
  goldSpent: number;
  spendEfficiency: number | null;
  boughtControlWard: boolean;
  itemsBoughtIds: number[];
  precision: SignalPrecision;
  precisionNote: string;
}

export interface GankConversionSignal {
  earlyLaneKills: number | null;
  earlyLaneDeaths: number | null;
  ratio: number | null;
  precision: SignalPrecision;
  precisionNote: string;
}

export interface ObjectivePreparationSignal {
  totalObjectivesEvaluated: number | null;
  preparedCount: number | null;
  preparedRate: number | null;
  precision: SignalPrecision;
  precisionNote: string;
}

export interface MatchSignalsReport {
  matchKey: string;
  hasTimeline: boolean;
  deaths: DeathSignal[];
  objectives: ObjectiveSignal[];
  firstClearEfficiency: FirstClearEfficiencySignal;
  recallQualities: RecallQualitySignal[];
  gankConversion: GankConversionSignal;
  objectivePreparation: ObjectivePreparationSignal;
}

export interface AggregateMatchSignals {
  matchesWithTimeline: number;
  totalDeathsAnalyzed: number;
  avgUnspentGoldOnDeath: number | null;
  deathsWithLossAfter: number;
  avgDeathsWithLossAfter: number | null;
  firstClearBenchmarkRate: number | null;
  avgRecallSpendEfficiency: number | null;
  totalEarlyLaneKills: number | null;
  totalEarlyLaneDeaths: number | null;
  objectivePrepRate: number | null;
  precisionNote: string;
}

const MINUTE_FRAME_NOTE =
  'Aproximado por frame de 1 minuto: no permite juzgar mecánicas, micro ni qué visión tenía el jugador.';
const EXACT_EVENT_NOTE =
  'Evento exacto de timeline (Riot API): no describe intención ni micro-mecánicas.';
const UNAVAILABLE_NOTE =
  'No disponible: falta la timeline detallada de esta partida.';

function formatMinuteSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function distance(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

/**
 * Classifies Summoner's Rift world coordinates (0..15000) into broad tactical zones.
 */
export function classifyMapZone(x: number | null, y: number | null): MapZoneId {
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return 'UNKNOWN';
  }
  if ((x < 2600 && y < 2600) || (x > 12400 && y > 12400)) return 'BASE';
  if (distance(x, y, 5000, 10400) < 2200) return 'TOP_RIVER';
  if (distance(x, y, 9800, 4400) < 2200) return 'BOT_RIVER';
  if (Math.abs(x - y) < 1700 && x >= 3500 && x <= 11500) return 'MID_LANE';
  if (x < 2800 || y > 12200) return 'TOP_LANE';
  if (y < 2800 || x > 12200) return 'BOT_LANE';
  return x + y < 15000 ? 'BLUE_JUNGLE' : 'RED_JUNGLE';
}

function findNearestFrame(
  frames: readonly TimelineMinuteFrame[],
  targetSec: number,
  preferBefore = false
): TimelineMinuteFrame | null {
  if (frames.length === 0) return null;
  if (preferBefore) {
    let best: TimelineMinuteFrame | null = null;
    for (const f of frames) {
      if (f.timestampSec <= targetSec) {
        if (!best || f.timestampSec > best.timestampSec) best = f;
      }
    }
    if (best) return best;
  }
  let best = frames[0]!;
  let bestDiff = Math.abs(best.timestampSec - targetSec);
  for (const f of frames) {
    const diff = Math.abs(f.timestampSec - targetSec);
    if (diff < bestDiff) {
      best = f;
      bestDiff = diff;
    }
  }
  return bestDiff <= 90 ? best : null;
}

function getTeamIdForSide(mapSide: NormalizedPersonalMatch['mapSide']): number | null {
  if (mapSide === 'BLUE_SIDE') return 100;
  if (mapSide === 'RED_SIDE') return 200;
  return null;
}

function findLostWithin90s(
  tl: NonNullable<NormalizedPersonalMatch['timeline']>,
  eventSec: number,
  myTeamId: number | null
): string[] {
  const lost: string[] = [];
  for (const obj of tl.objectives) {
    const delta = obj.timestampSec - eventSec;
    if (delta > 0 && delta <= 90) {
      const isEnemyTake =
        myTeamId !== null && obj.teamId !== null
          ? obj.teamId !== myTeamId
          : !obj.participantInvolved;
      if (isEnemyTake) {
        lost.push(`${obj.monsterType}@${formatMinuteSec(obj.timestampSec)}`);
      }
    }
  }
  for (const b of tl.buildings ?? []) {
    const delta = b.timestampSec - eventSec;
    if (delta > 0 && delta <= 90) {
      const isAllyBuildingLost = myTeamId !== null && b.teamId === myTeamId;
      if (isAllyBuildingLost) {
        const lane = b.laneType ? `_${b.laneType}` : '';
        lost.push(`${b.buildingType}${lane}@${formatMinuteSec(b.timestampSec)}`);
      }
    }
  }
  return lost;
}

/**
 * Resolves net purchases canceling `ITEM_UNDO`, grouped into recall clusters (<= 15 s).
 */
function buildRecallClusters(
  tl: NonNullable<NormalizedPersonalMatch['timeline']>,
  itemsById?: ReadonlyMap<number, ItemStaticData>
): RecallQualitySignal[] {
  const effective: Array<{ timestampSec: number; itemId: number }> = [];
  for (const ev of tl.itemEvents) {
    if (ev.type === 'ITEM_PURCHASED' && ev.itemId > 0) {
      effective.push({ timestampSec: ev.timestampSec, itemId: ev.itemId });
    } else if (ev.type === 'ITEM_UNDO') {
      const target = ev.beforeId ?? ev.itemId;
      for (let i = effective.length - 1; i >= 0; i--) {
        if (effective[i]!.itemId === target) {
          effective.splice(i, 1);
          break;
        }
      }
    }
  }

  if (effective.length === 0) return [];

  const clusters: Array<Array<{ timestampSec: number; itemId: number }>> = [];
  for (const p of effective) {
    const last = clusters[clusters.length - 1];
    if (last && p.timestampSec - last[last.length - 1]!.timestampSec <= 15) {
      last.push(p);
    } else {
      clusters.push([p]);
    }
  }

  return clusters.map((cluster) => {
    const startSec = cluster[0]!.timestampSec;
    const prevFrame = findNearestFrame(tl.frames, startSec, true);
    const goldBeforeRecall = prevFrame?.currentGold ?? null;
    const ids = cluster.map((c) => c.itemId);
    const goldSpent = ids.reduce((sum, id) => {
      if (id === 2055) return sum + 75;
      return sum + (itemsById?.get(id)?.totalGold ?? 0);
    }, 0);
    const spendEfficiency =
      goldBeforeRecall !== null && goldBeforeRecall > 0 && goldSpent > 0
        ? round2(Math.min(1.5, goldSpent / goldBeforeRecall))
        : null;

    return {
      timestampSec: startSec,
      minuteLabel: formatMinuteSec(startSec),
      goldBeforeRecall,
      goldSpent,
      spendEfficiency,
      boughtControlWard: ids.includes(2055),
      itemsBoughtIds: ids,
      precision: spendEfficiency !== null ? 'MINUTE_FRAME_APPROX' : 'EXACT_EVENT',
      precisionNote: spendEfficiency !== null ? MINUTE_FRAME_NOTE : EXACT_EVENT_NOTE,
    };
  });
}

function isNearObjective(
  zone: MapZoneId,
  monsterType: string
): boolean {
  const upper = monsterType.toUpperCase();
  if (upper.includes('DRAGON')) return zone === 'BOT_RIVER';
  if (upper.includes('HORDE') || upper.includes('HERALD') || upper.includes('BARON')) {
    return zone === 'TOP_RIVER';
  }
  return zone === 'TOP_RIVER' || zone === 'BOT_RIVER';
}

export function computeMatchSignals(
  match: NormalizedPersonalMatch,
  itemsById?: ReadonlyMap<number, ItemStaticData>
): MatchSignalsReport {
  const tl = match.timeline;
  if (!tl || tl.frames.length === 0) {
    return {
      matchKey: match.matchKey,
      hasTimeline: false,
      deaths: [],
      objectives: [],
      firstClearEfficiency: {
        jungleCsAt4: null,
        levelAt4: null,
        benchmarkCs: 24,
        benchmarkLevel: 4,
        metBenchmark: null,
        precision: 'UNAVAILABLE',
        precisionNote: UNAVAILABLE_NOTE,
      },
      recallQualities: [],
      gankConversion: {
        earlyLaneKills: null,
        earlyLaneDeaths: null,
        ratio: null,
        precision: 'UNAVAILABLE',
        precisionNote: UNAVAILABLE_NOTE,
      },
      objectivePreparation: {
        totalObjectivesEvaluated: null,
        preparedCount: null,
        preparedRate: null,
        precision: 'UNAVAILABLE',
        precisionNote: UNAVAILABLE_NOTE,
      },
    };
  }

  const myTeamId = getTeamIdForSide(match.mapSide);

  const deaths: DeathSignal[] = tl.deaths.map((d) => {
    const frame = findNearestFrame(tl.frames, d.timestampSec, true);
    const goldDiffAtTime =
      frame !== null && frame.gold != null && frame.enemyJgGold != null
        ? Math.round(frame.gold - frame.enemyJgGold)
        : null;
    const levelDiffAtTime =
      frame !== null && frame.level != null && frame.enemyJgLevel != null
        ? frame.level - frame.enemyJgLevel
        : null;
    const nextObj = tl.objectives
      .filter((o) => o.timestampSec >= d.timestampSec)
      .sort((a, b) => a.timestampSec - b.timestampSec)[0];
    const secToNextObjective = nextObj ? Math.round(nextObj.timestampSec - d.timestampSec) : null;
    const participantsInvolved =
      d.assistingCount !== null && d.assistingCount !== undefined
        ? (d.killerChampionId !== null ? 1 : 0) + d.assistingCount
        : null;

    return {
      matchKey: match.matchKey,
      timestampSec: d.timestampSec,
      minuteLabel: formatMinuteSec(d.timestampSec),
      goldDiffAtTime,
      levelDiffAtTime,
      unspentGold: frame?.currentGold ?? null,
      secToNextObjective,
      participantsInvolved,
      mapZone: classifyMapZone(d.x, d.y),
      lostAfterDeath: findLostWithin90s(tl, d.timestampSec, myTeamId),
      precision: 'MINUTE_FRAME_APPROX',
      precisionNote: MINUTE_FRAME_NOTE,
    };
  });

  const objectives: ObjectiveSignal[] = tl.objectives.map((o) => {
    const frame = findNearestFrame(tl.frames, o.timestampSec, true);
    const goldDiffAtTime =
      frame !== null && frame.gold != null && frame.enemyJgGold != null
        ? Math.round(frame.gold - frame.enemyJgGold)
        : null;
    const levelDiffAtTime =
      frame !== null && frame.level != null && frame.enemyJgLevel != null
        ? frame.level - frame.enemyJgLevel
        : null;
    const participantsInvolved =
      o.assistingCount !== null && o.assistingCount !== undefined
        ? 1 + o.assistingCount
        : null;

    return {
      matchKey: match.matchKey,
      timestampSec: o.timestampSec,
      minuteLabel: formatMinuteSec(o.timestampSec),
      monsterType: o.monsterType,
      involved: o.participantInvolved,
      goldDiffAtTime,
      levelDiffAtTime,
      participantsInvolved,
      mapZone: classifyMapZone(o.x, o.y),
      lostAfterObjective: findLostWithin90s(tl, o.timestampSec, myTeamId),
      precision: 'MINUTE_FRAME_APPROX',
      precisionNote: MINUTE_FRAME_NOTE,
    };
  });

  const frameAt4 = tl.frames.find((f) => f.minute === 4) ?? null;
  const jungleCsAt4 = frameAt4?.jungleMinionsKilled ?? null;
  const levelAt4 = frameAt4?.level ?? null;
  const metBenchmark =
    jungleCsAt4 !== null && levelAt4 !== null
      ? jungleCsAt4 >= 24 && levelAt4 >= 4
      : null;

  const recallQualities = buildRecallClusters(tl, itemsById);

  const isLaneZone = (z: MapZoneId) =>
    z === 'TOP_LANE' || z === 'MID_LANE' || z === 'BOT_LANE';
  const earlyLaneKills = tl.kills.filter(
    (k) => k.timestampSec <= 840 && isLaneZone(classifyMapZone(k.x, k.y))
  ).length;
  const earlyLaneDeaths = tl.deaths.filter(
    (d) => d.timestampSec <= 840 && isLaneZone(classifyMapZone(d.x, d.y))
  ).length;
  const laneEventsTotal = earlyLaneKills + earlyLaneDeaths;

  let preparedCount = 0;
  for (const obj of tl.objectives) {
    const windowStart = Math.max(0, obj.timestampSec - 90);
    const windowEnd = Math.max(0, obj.timestampSec - 30);
    const recalledForObj = recallQualities.some(
      (r) =>
        r.timestampSec >= obj.timestampSec - 120 &&
        r.timestampSec <= windowEnd &&
        (r.boughtControlWard || r.goldSpent >= 300)
    );
    const positionedNear = tl.frames.some(
      (f) =>
        f.timestampSec >= windowStart &&
        f.timestampSec <= obj.timestampSec &&
        isNearObjective(classifyMapZone(f.x, f.y), obj.monsterType)
    );
    if (recalledForObj || positionedNear) preparedCount++;
  }

  return {
    matchKey: match.matchKey,
    hasTimeline: true,
    deaths,
    objectives,
    firstClearEfficiency: {
      jungleCsAt4,
      levelAt4,
      benchmarkCs: 24,
      benchmarkLevel: 4,
      metBenchmark,
      precision: frameAt4 ? 'MINUTE_FRAME_APPROX' : 'UNAVAILABLE',
      precisionNote: frameAt4 ? MINUTE_FRAME_NOTE : UNAVAILABLE_NOTE,
    },
    recallQualities,
    gankConversion: {
      earlyLaneKills,
      earlyLaneDeaths,
      ratio: laneEventsTotal > 0 ? round2(earlyLaneKills / laneEventsTotal) : null,
      precision: 'EXACT_EVENT',
      precisionNote: EXACT_EVENT_NOTE,
    },
    objectivePreparation: {
      totalObjectivesEvaluated: tl.objectives.length,
      preparedCount: tl.objectives.length > 0 ? preparedCount : null,
      preparedRate:
        tl.objectives.length > 0
          ? round2((preparedCount / tl.objectives.length) * 100)
          : null,
      precision: tl.objectives.length > 0 ? 'MINUTE_FRAME_APPROX' : 'UNAVAILABLE',
      precisionNote: tl.objectives.length > 0 ? MINUTE_FRAME_NOTE : UNAVAILABLE_NOTE,
    },
  };
}

export function summarizeMatchesSignals(
  matches: readonly NormalizedPersonalMatch[],
  itemsById?: ReadonlyMap<number, ItemStaticData>
): AggregateMatchSignals {
  const reports = matches
    .map((m) => computeMatchSignals(m, itemsById))
    .filter((r) => r.hasTimeline);

  if (reports.length === 0) {
    return {
      matchesWithTimeline: 0,
      totalDeathsAnalyzed: 0,
      avgUnspentGoldOnDeath: null,
      deathsWithLossAfter: 0,
      avgDeathsWithLossAfter: null,
      firstClearBenchmarkRate: null,
      avgRecallSpendEfficiency: null,
      totalEarlyLaneKills: null,
      totalEarlyLaneDeaths: null,
      objectivePrepRate: null,
      precisionNote: UNAVAILABLE_NOTE,
    };
  }

  const allDeaths = reports.flatMap((r) => r.deaths);
  const unspentList = allDeaths
    .map((d) => d.unspentGold)
    .filter((v): v is number => v !== null);
  const deathsWithLossAfter = allDeaths.filter((d) => d.lostAfterDeath.length > 0).length;

  const firstClearFlags = reports
    .map((r) => r.firstClearEfficiency.metBenchmark)
    .filter((v): v is boolean => v !== null);

  const recallEffs = reports
    .flatMap((r) => r.recallQualities)
    .map((r) => r.spendEfficiency)
    .filter((v): v is number => v !== null);

  const totalEarlyLaneKills = reports.reduce(
    (s, r) => s + (r.gankConversion.earlyLaneKills ?? 0),
    0
  );
  const totalEarlyLaneDeaths = reports.reduce(
    (s, r) => s + (r.gankConversion.earlyLaneDeaths ?? 0),
    0
  );

  const objTotal = reports.reduce(
    (s, r) => s + (r.objectivePreparation.totalObjectivesEvaluated ?? 0),
    0
  );
  const objPrep = reports.reduce(
    (s, r) => s + (r.objectivePreparation.preparedCount ?? 0),
    0
  );

  return {
    matchesWithTimeline: reports.length,
    totalDeathsAnalyzed: allDeaths.length,
    avgUnspentGoldOnDeath:
      unspentList.length > 0
        ? Math.round(unspentList.reduce((a, b) => a + b, 0) / unspentList.length)
        : null,
    deathsWithLossAfter,
    avgDeathsWithLossAfter: round2(deathsWithLossAfter / reports.length),
    firstClearBenchmarkRate:
      firstClearFlags.length > 0
        ? round2((firstClearFlags.filter(Boolean).length / firstClearFlags.length) * 100)
        : null,
    avgRecallSpendEfficiency:
      recallEffs.length > 0
        ? round2(recallEffs.reduce((a, b) => a + b, 0) / recallEffs.length)
        : null,
    totalEarlyLaneKills,
    totalEarlyLaneDeaths,
    objectivePrepRate: objTotal > 0 ? round2((objPrep / objTotal) * 100) : null,
    precisionNote: MINUTE_FRAME_NOTE,
  };
}
