import { describe, expect, it } from 'vitest';
import { buildMatchupDossiers } from '@/engine/matchupDossierEngine';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { OtpCachedMatch } from '@/engine/otpComparisonEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(overrides: Partial<NormalizedPersonalMatch>): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: 'LA2_1',
    platformId: 'LA2',
    gameId: 1,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: 1735600000000,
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
    enemyChampionIds: [122, 64, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 6,
      deaths: 4,
      assists: 5,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 160,
      totalCs: 180,
      totalDamageToChampions: 20000,
      visionScore: 18,
      controlWardsBought: 1,
      wardsKilled: 2,
      teamKills: 20,
      items: [6699],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 60,
      challenges: null,
    },
    timeline: {
      frames: [
        { minute: 10, timestampSec: 600, gold: 3200, currentGold: 300, xp: 4000, level: 7, minionsKilled: 6, jungleMinionsKilled: 58, x: 7000, y: 7000, enemyJgGold: 3500, enemyJgXp: 4200, enemyJgCs: 68 },
      ],
      itemEvents: [],
      skillEvents: [],
      deaths: [{ timestampSec: 300, x: 6000, y: 6000, killerChampionId: 64, causeTag: null }],
      kills: [],
      objectives: [],
      transformMinuteSec: 720,
    },
    postGameReview: null,
    ...overrides,
  };
}

describe('matchupDossierEngine (6.4)', () => {
  it('merges personal history, OTP reference, user note and KB plan per enemy jungler', () => {
    const kb: KaynKnowledgeEntry[] = [
      {
        id: 'mu_leesin_64',
        category: 'MATCHUP',
        title: 'Vs Lee Sin',
        patch: '16.24',
        source: 'Interna',
        confidence: 'HIGH',
        verifiedByUser: true,
        conditions: { enemyJunglerIds: [64] },
        summary: 'Lee domina nivel 3.',
        actionableRule: 'Empezar lado opuesto y guardar E.',
      },
    ];
    const otpMatches: OtpCachedMatch[] = [
      {
        otpTag: 'OTP_01',
        regionBucket: 'americas',
        match: makeMatch({
          gameId: 99,
          matchKey: 'LA1_99',
          enemyJunglerId: 64,
          timeline: {
            frames: [
              { minute: 10, timestampSec: 600, gold: 3900, currentGold: 200, xp: 4500, level: 8, minionsKilled: 10, jungleMinionsKilled: 68, x: 7000, y: 7000, enemyJgGold: 3500, enemyJgXp: 4200, enemyJgCs: 68 },
            ],
            itemEvents: [],
            skillEvents: [],
            deaths: [],
            kills: [],
            objectives: [],
            transformMinuteSec: 600,
          },
        }),
      },
    ];

    const dossiers = buildMatchupDossiers({
      mySoloqMatches: [
        makeMatch({ gameId: 1, matchKey: 'LA2_1', enemyJunglerId: 64, win: false }),
        makeMatch({ gameId: 2, matchKey: 'LA2_2', enemyJunglerId: 64, win: true }),
        makeMatch({ gameId: 3, matchKey: 'LA2_3', enemyJunglerId: 113, win: true }),
      ],
      otpMatches,
      completedItemIds: new Set([6699]),
      championNamesById: new Map([
        [64, 'Lee Sin'],
        [113, 'Sejuani'],
      ]),
      matchupNotes: {
        '64': { enemyJunglerId: 64, enemyJunglerName: 'Lee Sin', note: 'No pelear cangrejo 1', updatedAt: '2026-12-31' },
      },
      knowledgeEntries: kb,
    });

    expect(dossiers).toHaveLength(2);
    const lee = dossiers.find((d) => d.enemyJunglerId === 64)!;
    expect(lee.games).toBe(2);
    expect(lee.winrate).toBe(50);
    expect(lee.avgGoldDiffAt10).toBe(-300);
    expect(lee.avgDeathsPre10).toBe(1);
    expect(lee.smallSampleWarning?.toLowerCase()).toContain('muestra chica');
    expect(lee.otpReference.sampleSize).toBe(1);
    expect(lee.otpReference.medianGoldAt10).toBe(3900);
    expect(lee.otpReference.medianTransformMin).toBe(10);
    expect(lee.note).toBe('No pelear cangrejo 1');
    expect(lee.plan?.knowledgeTitle).toBe('Vs Lee Sin');
    expect(lee.plan?.verifiedByUser).toBe(true);

    const sej = dossiers.find((d) => d.enemyJunglerId === 113)!;
    expect(sej.otpReference.sampleSize).toBe(0);
    expect(sej.otpReference.medianGoldAt10).toBeNull();
    expect(sej.plan).toBeNull();
  });
});
