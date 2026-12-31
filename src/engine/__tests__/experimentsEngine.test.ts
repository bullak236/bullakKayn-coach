import { describe, expect, it } from 'vitest';
import {
  evaluateExperiment,
  type CoachingExperiment,
} from '@/engine/experimentsEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, ts: number, deaths: number, win: boolean): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: ts,
    gameDurationSec: 1800,
    isRemake: false,
    win,
    sources: ['RIOT_API'],
    fieldProvenance: { stats: 'RIOT_API' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: 'RHAAST',
    style: 'PURPLE',
    enemyJunglerId: 64,
    enemyChampionIds: [],
    allyChampionIds: [],
    stats: {
      kills: 6,
      deaths,
      assists: 5,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 160,
      totalCs: 180,
      totalDamageToChampions: 20000,
      visionScore: 20,
      controlWardsBought: 1,
      wardsKilled: 2,
      teamKills: 20,
      items: [],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: null,
      challenges: null,
    },
    timeline: null,
    postGameReview: null,
  };
}

describe('experimentsEngine', () => {
  it('compares N matches before vs after start with observational disclaimer', () => {
    const start = Date.parse('2026-12-10T00:00:00Z');
    const exp: CoachingExperiment = {
      id: 'exp_1',
      name: 'Fleet + Cash Back',
      hypothesis: 'Reduzco muertes tempranas y acelero 1.º ítem',
      metricFocus: 'deaths',
      targetGames: 3,
      startedAt: new Date(start).toISOString(),
    };
    const matches = [
      makeMatch(1, start - 300_000, 6, false),
      makeMatch(2, start - 200_000, 7, false),
      makeMatch(3, start - 100_000, 6, true),
      makeMatch(4, start + 100_000, 3, true),
      makeMatch(5, start + 200_000, 4, true),
      makeMatch(6, start + 300_000, 3, true),
    ];

    const res = evaluateExperiment(exp, matches, new Set());
    expect(res.beforeSampleSize).toBe(3);
    expect(res.afterSampleSize).toBe(3);
    expect(res.beforeMedian).toBe(6);
    expect(res.afterMedian).toBe(3);
    expect(res.delta).toBe(-3);
    expect(res.disclaimer.toLowerCase()).toContain('pista');
    expect(res.status).toBe('COMPLETED');
  });
});
