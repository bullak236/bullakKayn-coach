import { describe, expect, it } from 'vitest';
import {
  evaluateActiveMission,
  proposeNextMission,
  summarizeMissionHistory,
  type MatchMissionRecord,
} from '@/engine/matchMissionEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeSoloqMatch(params: {
  gameId: number;
  gameCreation: number;
  deaths: number;
  controlWardsBought?: number;
  withTimeline?: boolean;
}): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${params.gameId}`,
    platformId: 'LA2',
    gameId: params.gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: params.gameCreation,
    gameDurationSec: 1800,
    isRemake: false,
    win: params.deaths <= 4,
    sources: ['RIOT_API'],
    fieldProvenance: { stats: 'RIOT_API' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: 'RHAAST',
    style: 'PURPLE',
    enemyJunglerId: 64,
    enemyChampionIds: [122, 64, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 6,
      deaths: params.deaths,
      assists: 5,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 165,
      totalCs: 185,
      totalDamageToChampions: 21000,
      visionScore: 20,
      controlWardsBought: params.controlWardsBought ?? 1,
      wardsKilled: 2,
      teamKills: 20,
      items: [6699, 6692],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 70,
      challenges: null,
    },
    timeline: params.withTimeline
      ? {
          frames: [],
          itemEvents: [],
          skillEvents: [],
          deaths: [],
          kills: [],
          objectives: [],
          transformMinuteSec: 700,
        }
      : null,
    postGameReview: null,
  };
}

const DIAG_SAMPLE: PersonalCoachDiagnosis = {
  queueFilter: 'SOLOQ',
  seasonFilter: 'S16',
  patchFilter: '16.24',
  totalMatchesStored: 20,
  comparableMatchCount: 20,
  lpLeaksStatus: 'READY',
  metricsAvailability: [],
  lpLeaks: [
    {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes evitables.',
      direction: 'LOWER_IS_BETTER',
      sampleSize: 20,
      matchKeys: ['LA2_1001'],
      currentMedian: 6.5,
      personalTarget: 5,
      highEloCeiling: 3.5,
      normalizedGap: 1.0,
      winVsLossHint: null,
    },
  ],
  contextMetrics: { avgKda: 2.8, avgDamagePerMin: 700, avgVisionScore: 18 },
  routine: {
    schemaVersion: 1,
    updatedAt: '2026-12-31T00:00:00.000Z',
    primary: {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes.',
      recentResults: ['MISSED'],
      masteredCount: 0,
    },
    secondaries: [
      { metric: 'csPerMin', label: 'CS/min', description: 'Subir CS.', recentResults: [], masteredCount: 0 },
      { metric: 'controlWardsBought', label: 'Pinks', description: 'Más pinks.', recentResults: [], masteredCount: 0 },
    ],
    history: [],
  },
  deathAnalysis: {
    deaths: [],
    countsByCause: {
      INVADE_SIN_INFO: 0,
      GANK_FORZADO: 0,
      PELEA_OBJETIVO: 0,
      UNO_V_UNO_SIN_FORMA: 0,
      SOBRE_EXTENSION: 0,
    },
    mostFrequentCause: null,
  },
  matchupNotebook: [],
  recommenderAudit: {
    auditedGames: 0,
    matchedFormGames: 0,
    matchedFormWinrate: null,
    divergedFormGames: 0,
    divergedFormWinrate: null,
    note: '',
  },
  sessionTiltAlert: { active: false, lossStreak: 0, threshold: 3, message: null },
  availableSeasons: ['S16'],
  availablePatches: ['16.24'],
};

describe('matchMissionEngine (6.1)', () => {
  it('proposes a measurable mission derived from the primary LP leak', () => {
    const proposed = proposeNextMission(DIAG_SAMPLE, 'LA2_1001');
    expect(proposed.metric).toBe('deaths');
    expect(proposed.comparator).toBe('LTE');
    expect(proposed.targetValue).toBe(5);
    expect(proposed.baselineMedian).toBe(6.5);
    expect(proposed.lastKnownMatchKey).toBe('LA2_1001');
    expect(proposed.title.length).toBeGreaterThan(5);
  });

  it('keeps mission PENDING until a newer SoloQ match exists, then grades COMPLETED, FAILED or NO_DATA', () => {
    const createdMs = Date.parse('2026-12-31T12:00:00.000Z');
    const active: MatchMissionRecord = {
      id: 'm_1',
      createdAt: '2026-12-31T12:00:00.000Z',
      lastKnownMatchKey: 'LA2_1001',
      metric: 'deaths',
      title: 'Terminar con ≤ 5 muertes',
      description: 'Evitar pickoffs.',
      comparator: 'LTE',
      targetValue: 5,
      baselineMedian: 6.5,
      status: 'PENDING',
      evaluatedMatchKey: null,
      actualValue: null,
      evaluatedAt: null,
    };

    const olderOnly = [makeSoloqMatch({ gameId: 1001, gameCreation: createdMs - 10_000, deaths: 3 })];
    expect(evaluateActiveMission(active, olderOnly, new Set([6699])).status).toBe('PENDING');

    const completed = evaluateActiveMission(
      active,
      [
        ...olderOnly,
        makeSoloqMatch({ gameId: 1002, gameCreation: createdMs + 60_000, deaths: 4 }),
      ],
      new Set([6699])
    );
    expect(completed.status).toBe('COMPLETED');
    expect(completed.actualValue).toBe(4);
    expect(completed.evaluatedMatchKey).toBe('LA2_1002');

    const failed = evaluateActiveMission(
      active,
      [makeSoloqMatch({ gameId: 1003, gameCreation: createdMs + 120_000, deaths: 8 })],
      new Set([6699])
    );
    expect(failed.status).toBe('FAILED');
    expect(failed.actualValue).toBe(8);

    const tlMission: MatchMissionRecord = {
      ...active,
      id: 'm_tl',
      metric: 'deathsPreObjective',
      targetValue: 1,
    };
    const noData = evaluateActiveMission(
      tlMission,
      [makeSoloqMatch({ gameId: 1004, gameCreation: createdMs + 120_000, deaths: 2, withTimeline: false })],
      new Set([6699])
    );
    expect(noData.status).toBe('NO_DATA');
    expect(noData.actualValue).toBeNull();
  });

  it('summarizes mission history completion rate and current streak', () => {
    const base: MatchMissionRecord = {
      id: 'x',
      createdAt: '2026-12-30T00:00:00.000Z',
      lastKnownMatchKey: null,
      metric: 'deaths',
      title: 'Test',
      description: 'Test',
      comparator: 'LTE',
      targetValue: 5,
      baselineMedian: 6,
      status: 'COMPLETED',
      evaluatedMatchKey: 'LA2_1',
      actualValue: 4,
      evaluatedAt: '2026-12-30T01:00:00.000Z',
    };
    const summary = summarizeMissionHistory([
      { ...base, id: '1', status: 'COMPLETED' },
      { ...base, id: '2', status: 'COMPLETED' },
      { ...base, id: '3', status: 'FAILED' },
      { ...base, id: '4', status: 'NO_DATA', actualValue: null },
    ]);
    expect(summary.totalEvaluated).toBe(3);
    expect(summary.completed).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.completionRate).toBe(66.7);
    expect(summary.currentStreak).toBe(2);
  });
});
