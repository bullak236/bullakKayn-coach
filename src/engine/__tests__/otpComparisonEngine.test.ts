import { describe, expect, it } from 'vitest';
import { compareAgainstOtps, type OtpCachedMatch } from '@/engine/otpComparisonEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeBaseMatch(overrides: Partial<NormalizedPersonalMatch> & { gameId: number }): NormalizedPersonalMatch {
  const { gameId, ...rest } = overrides;
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.846.9498',
    gameCreation: 1735600000000 + gameId * 1000,
    gameDurationSec: 1800,
    isRemake: false,
    win: true,
    sources: ['RIOT_API'],
    fieldProvenance: { stats: 'RIOT_API', timeline: 'RIOT_API' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: 'RHAAST',
    style: 'PURPLE',
    enemyJunglerId: 64,
    enemyChampionIds: [122, 64, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 7,
      deaths: 4,
      assists: 6,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 160,
      totalCs: 180,
      totalDamageToChampions: 22000,
      visionScore: 22,
      controlWardsBought: 1,
      wardsKilled: 2,
      teamKills: 22,
      items: [6699, 6692, 3036],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 80,
      challenges: null,
    },
    timeline: {
      frames: [
        { minute: 1, timestampSec: 60, gold: 500, currentGold: 50, xp: 100, level: 1, minionsKilled: 0, jungleMinionsKilled: 0, x: 4000, y: 4000, enemyJgGold: 500, enemyJgXp: 100, enemyJgCs: 0 },
        { minute: 2, timestampSec: 120, gold: 700, currentGold: 250, xp: 600, level: 2, minionsKilled: 0, jungleMinionsKilled: 8, x: 5000, y: 5000, enemyJgGold: 680, enemyJgXp: 580, enemyJgCs: 8 },
        { minute: 10, timestampSec: 600, gold: 3200, currentGold: 400, xp: 4000, level: 7, minionsKilled: 6, jungleMinionsKilled: 60, x: 7000, y: 7000, enemyJgGold: 3000, enemyJgXp: 3800, enemyJgCs: 56 },
        { minute: 14, timestampSec: 840, gold: 5000, currentGold: 300, xp: 6200, level: 9, minionsKilled: 10, jungleMinionsKilled: 88, x: 8000, y: 8000, enemyJgGold: 4800, enemyJgXp: 6000, enemyJgCs: 80 },
      ],
      itemEvents: [
        { timestampSec: 230, type: 'ITEM_PURCHASED', itemId: 1036, beforeId: null, afterId: null },
        { timestampSec: 660, type: 'ITEM_PURCHASED', itemId: 6699, beforeId: null, afterId: null },
        { timestampSec: 990, type: 'ITEM_PURCHASED', itemId: 6692, beforeId: null, afterId: null },
      ],
      skillEvents: [],
      deaths: [{ timestampSec: 400, x: 6000, y: 6000, killerChampionId: 64, causeTag: null }],
      kills: [],
      objectives: [
        { timestampSec: 700, monsterType: 'DRAGON', monsterSubType: 'FIRE', teamId: 100, x: 9800, y: 4400, participantInvolved: true },
      ],
      transformMinuteSec: 780,
    },
    postGameReview: null,
    ...rest,
  };
}

describe('otpComparisonEngine', () => {
  it('compares player medians vs Cesaroxx/Void OTPs with context filters and discrete minute points', () => {
    const myMatches = [
      makeBaseMatch({ gameId: 1 }),
      makeBaseMatch({ gameId: 2, stats: { ...makeBaseMatch({ gameId: 2 }).stats, deaths: 6, totalCs: 170 } }),
    ];

    const otpMatches: OtpCachedMatch[] = [
      {
        otpTag: 'Cesaroxx',
        match: makeBaseMatch({
          gameId: 101,
          platformId: 'LA1',
          matchKey: 'LA1_101',
          stats: { ...makeBaseMatch({ gameId: 101 }).stats, deaths: 2, totalCs: 220 },
          timeline: {
            frames: [
              { minute: 1, timestampSec: 60, gold: 500, currentGold: 50, xp: 120, level: 1, minionsKilled: 0, jungleMinionsKilled: 0, x: 6800, y: 6000, enemyJgGold: 500, enemyJgXp: 100, enemyJgCs: 0 },
              { minute: 2, timestampSec: 120, gold: 760, currentGold: 300, xp: 700, level: 3, minionsKilled: 0, jungleMinionsKilled: 12, x: 7500, y: 4500, enemyJgGold: 680, enemyJgXp: 580, enemyJgCs: 8 },
              { minute: 10, timestampSec: 600, gold: 3900, currentGold: 350, xp: 4500, level: 8, minionsKilled: 10, jungleMinionsKilled: 70, x: 7000, y: 7000, enemyJgGold: 3000, enemyJgXp: 3800, enemyJgCs: 56 },
              { minute: 14, timestampSec: 840, gold: 6100, currentGold: 300, xp: 7100, level: 10, minionsKilled: 16, jungleMinionsKilled: 98, x: 8000, y: 8000, enemyJgGold: 4800, enemyJgXp: 6000, enemyJgCs: 80 },
            ],
            itemEvents: [
              { timestampSec: 205, type: 'ITEM_PURCHASED', itemId: 1036, beforeId: null, afterId: null },
              { timestampSec: 540, type: 'ITEM_PURCHASED', itemId: 6699, beforeId: null, afterId: null },
            ],
            skillEvents: [],
            deaths: [],
            kills: [],
            objectives: [
              { timestampSec: 500, monsterType: 'HORDE', monsterSubType: null, teamId: 100, x: 5000, y: 10400, participantInvolved: true },
              { timestampSec: 700, monsterType: 'DRAGON', monsterSubType: 'OCEAN', teamId: 100, x: 9800, y: 4400, participantInvolved: true },
            ],
            transformMinuteSec: 630,
          },
        }),
      },
      {
        otpTag: 'Void',
        match: makeBaseMatch({
          gameId: 102,
          platformId: 'LA1',
          matchKey: 'LA1_102',
          enemyJunglerId: 121, // Different jungler
          style: 'BLUE',
        }),
      },
    ];

    const res = compareAgainstOtps({
      myMatches,
      otpMatches,
      completedItemIds: new Set([6699, 6692, 3036]),
      filters: {
        style: 'PURPLE',
        enemyJunglerId: 64,
        patch: '16.24',
        mapSide: 'BLUE_SIDE',
      },
    });

    expect(res.mySampleSize).toBe(2);
    expect(res.otpSampleSize).toBe(1);
    expect(res.distinctOtpsCount).toBe(1);
    expect(res.otpBreakdown).toEqual({ Cesaroxx: 1 });
    expect(res.sampleWarning).toContain('muestra');

    const gold10 = res.metrics.find((m) => m.key === 'goldAt10')!;
    expect(gold10.mine).toBe(3200);
    expect(gold10.otp).toBe(3900);
    expect(gold10.delta).toBe(-700);

    const transform = res.metrics.find((m) => m.key === 'transformMin')!;
    expect(transform.mine).toBe(13);
    expect(transform.otp).toBe(10.5);

    expect(res.otpMinutePoints.length).toBe(2);
    expect(res.otpMinutePoints[0]?.minute).toBe(1);
    expect(res.otpMinutePoints[0]?.svgX).toBeGreaterThan(0);
    expect(res.otpMinutePoints[0]?.svgY).toBeGreaterThan(0);
  });

  it('returns null metrics and explicit message when filtered OTP sample is empty', () => {
    const res = compareAgainstOtps({
      myMatches: [makeBaseMatch({ gameId: 1 })],
      otpMatches: [],
      completedItemIds: new Set([6699]),
      filters: { style: 'PURPLE', enemyJunglerId: 999, patch: null, mapSide: 'ALL' },
    });

    expect(res.otpSampleSize).toBe(0);
    expect(res.metrics.find((m) => m.key === 'goldAt10')?.otp).toBeNull();
    expect(res.sampleWarning).toContain('0 partidas');
  });
});
