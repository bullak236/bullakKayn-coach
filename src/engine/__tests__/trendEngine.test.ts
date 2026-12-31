import { describe, expect, it } from 'vitest';
import { buildMetricTrendSeries } from '@/engine/trendEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, patch: string, deaths: number, ts: number): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: patch,
    gameCreation: ts,
    gameDurationSec: 1800,
    isRemake: false,
    win: true,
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

describe('trendEngine', () => {
  it('builds chronological series with patch change and focus rotation markers', () => {
    const matches = [
      makeMatch(1, '16.23.1', 7, Date.parse('2026-12-01T12:00:00Z')),
      makeMatch(2, '16.24.1', 5, Date.parse('2026-12-05T12:00:00Z')),
      makeMatch(3, '16.24.1', 3, Date.parse('2026-12-10T12:00:00Z')),
    ];
    const series = buildMetricTrendSeries({
      matches,
      metric: 'deaths',
      completedItemIds: new Set(),
      routineHistory: [
        { metric: 'deaths', label: 'Muertes totales', masteredAt: '2026-12-06T00:00:00Z' },
      ],
    });

    expect(series.points.map((p) => p.value)).toEqual([7, 5, 3]);
    expect(series.patchChanges.length).toBe(1);
    expect(series.patchChanges[0]?.label).toBe('16.24');
    expect(series.focusMarkers.length).toBe(1);
  });
});
