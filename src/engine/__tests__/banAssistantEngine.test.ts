import { describe, expect, it } from 'vitest';
import { buildBanAndPoolReport } from '@/engine/banAssistantEngine';
import type { KaynForm } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, enemyJunglerId: number, win: boolean, style: KaynForm): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: 1735600000000 + gameId * 1000,
    gameDurationSec: 1800,
    isRemake: false,
    win,
    sources: ['RIOT_API'],
    fieldProvenance: { stats: 'RIOT_API' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: style === 'BLUE' ? 'SHADOW_ASSASSIN' : 'RHAAST',
    style,
    enemyJunglerId,
    enemyChampionIds: [122, enemyJunglerId, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 5,
      deaths: win ? 3 : 7,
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

describe('banAssistantEngine (6.5)', () => {
  it('ranks worst matchups by impact so a 1W/5L solid sample outranks an isolated 0W/1L', () => {
    const matches = [
      // Lee Sin: 1W / 5L (6 games -> SOLID)
      makeMatch(1, 64, false, 'PURPLE'),
      makeMatch(2, 64, false, 'PURPLE'),
      makeMatch(3, 64, false, 'RED'),
      makeMatch(4, 64, false, 'PURPLE'),
      makeMatch(5, 64, false, 'PURPLE'),
      makeMatch(6, 64, true, 'BLUE'),
      // Rengar: 0W / 1L (1 game -> INSUFFICIENT)
      makeMatch(7, 107, false, 'BLUE'),
      // Sejuani: 3W / 0L (3 games -> SMALL_SAMPLE)
      makeMatch(8, 113, true, 'RED'),
      makeMatch(9, 113, true, 'RED'),
      makeMatch(10, 113, true, 'RED'),
    ];

    const report = buildBanAndPoolReport(
      matches,
      new Map([
        [64, 'Lee Sin'],
        [107, 'Rengar'],
        [113, 'Sejuani'],
      ])
    );

    expect(report.banCandidates[0]?.enemyJunglerName).toBe('Lee Sin');
    expect(report.banCandidates[0]?.sampleStatus).toBe('SOLID');
    expect(report.banCandidates[0]?.sampleWarning).toBeNull();

    const rengar = report.banCandidates.find((c) => c.enemyJunglerId === 107)!;
    expect(rengar.sampleStatus).toBe('INSUFFICIENT');
    expect(rengar.sampleWarning?.toLowerCase()).toContain('muestra');

    const purple = report.styleBreakdown.find((s) => s.style === 'PURPLE')!;
    expect(purple.games).toBe(4);
    expect(purple.winrate).toBe(0);
    const red = report.styleBreakdown.find((s) => s.style === 'RED')!;
    expect(red.games).toBe(4);
    expect(red.winrate).toBe(75);
  });
});
