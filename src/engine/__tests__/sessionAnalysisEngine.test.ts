import { describe, expect, it } from 'vitest';
import { analyzeSessions } from '@/engine/sessionAnalysisEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeTimedMatch(params: {
  gameId: number;
  startIsoUtc: string;
  durationSec?: number;
  win: boolean;
  deaths: number;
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
    gameCreation: Date.parse(params.startIsoUtc),
    gameDurationSec: params.durationSec ?? 1800,
    isRemake: false,
    win: params.win,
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
      kills: 5,
      deaths: params.deaths,
      assists: 4,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 150,
      totalCs: 170,
      totalDamageToChampions: 19000,
      visionScore: 18,
      controlWardsBought: 1,
      wardsKilled: 1,
      teamKills: 20,
      items: [6699],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 60,
      challenges: null,
    },
    timeline: null,
    postGameReview: null,
  };
}

describe('sessionAnalysisEngine (6.6)', () => {
  it('groups matches within 90-minute gaps into sessions, builds consecutive and time-slot buckets, and avoids causal claims', () => {
    const matches = [
      // Session 1: 4 games back-to-back (30 min duration + 10 min gap = 40 min between starts)
      makeTimedMatch({ gameId: 1, startIsoUtc: '2026-12-30T15:00:00.000Z', win: true, deaths: 3 }),
      makeTimedMatch({ gameId: 2, startIsoUtc: '2026-12-30T15:40:00.000Z', win: true, deaths: 4 }),
      makeTimedMatch({ gameId: 3, startIsoUtc: '2026-12-30T16:20:00.000Z', win: false, deaths: 6 }),
      makeTimedMatch({ gameId: 4, startIsoUtc: '2026-12-30T17:00:00.000Z', win: false, deaths: 8 }),
      // Session 2: starts 4 hours later -> new session (#1)
      makeTimedMatch({ gameId: 5, startIsoUtc: '2026-12-30T21:30:00.000Z', win: true, deaths: 2 }),
    ];

    const report = analyzeSessions(matches, 0); // UTC offset 0 for deterministic time-slot test

    expect(report.totalSessions).toBe(2);
    expect(report.totalMatches).toBe(5);

    const g1 = report.consecutiveBuckets.find((b) => b.bucket === '#1')!;
    expect(g1.games).toBe(2);
    expect(g1.winrate).toBe(100);
    expect(g1.medianDeaths).toBe(2.5);

    const g4 = report.consecutiveBuckets.find((b) => b.bucket === '#4+')!;
    expect(g4.games).toBe(1);
    expect(g4.winrate).toBe(0);
    expect(g4.smallSampleWarning?.toLowerCase()).toContain('muestra');

    const tarde = report.timeSlotBuckets.find((b) => b.slot === 'TARDE')!;
    expect(tarde.games).toBe(4);
    const noche = report.timeSlotBuckets.find((b) => b.slot === 'NOCHE')!;
    expect(noche.games).toBe(1);

    // Must explicitly remain descriptive without claiming causes
    expect(report.disclaimer.toLowerCase()).toContain('sin afirmar causas');
    expect(report.disclaimer.toLowerCase()).not.toContain('tilteado');
  });
});
