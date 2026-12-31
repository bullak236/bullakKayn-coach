import { describe, expect, it } from 'vitest';
import {
  computeMatchSignals,
  summarizeMatchesSignals,
} from '@/engine/matchSignalsEngine';
import type { ItemStaticData } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeItem(id: number, name: string, totalGold: number): ItemStaticData {
  return {
    id,
    name,
    iconUrl: '',
    totalGold,
    from: [],
    stats: {
      ad: 0,
      lethality: 0,
      armorPenPercent: 0,
      hp: 0,
      abilityHaste: 0,
      armor: 0,
      mr: 0,
      omnivamp: 0,
      moveSpeed: 0,
      critChance: 0,
      tenacity: 0,
      baseHealthRegen: 0,
      attackSpeed: 0,
      lifeSteal: 0,
      moveSpeedPercent: 0,
      healShieldPower: 0,
    },
    tags: [],
    passiveDescription: '',
  };
}

function makeRichMatch(overrides: Partial<NormalizedPersonalMatch> = {}): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: 'LA2_5001',
    platformId: 'LA2',
    gameId: 5001,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: 1735600000000,
    gameDurationSec: 1800,
    isRemake: false,
    win: false,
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
      kills: 4,
      deaths: 2,
      assists: 5,
      laneMinionsKilled: 18,
      jungleMinionsKilled: 162,
      totalCs: 180,
      totalDamageToChampions: 21000,
      visionScore: 20,
      controlWardsBought: 1,
      wardsKilled: 2,
      teamKills: 18,
      items: [6699, 6692],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 65,
      challenges: null,
    },
    timeline: {
      frames: [
        { minute: 1, timestampSec: 60, gold: 500, currentGold: 50, xp: 100, level: 1, minionsKilled: 0, jungleMinionsKilled: 0, x: 4000, y: 4000, enemyJgGold: 500, enemyJgXp: 100, enemyJgCs: 0, enemyJgLevel: 1 },
        { minute: 4, timestampSec: 240, gold: 1450, currentGold: 1350, xp: 1550, level: 4, minionsKilled: 0, jungleMinionsKilled: 24, x: 6800, y: 6000, enemyJgGold: 1300, enemyJgXp: 1400, enemyJgCs: 20, enemyJgLevel: 4 },
        { minute: 5, timestampSec: 300, gold: 1850, currentGold: 200, xp: 2000, level: 5, minionsKilled: 0, jungleMinionsKilled: 28, x: 2500, y: 12000, enemyJgGold: 1800, enemyJgXp: 1950, enemyJgCs: 26, enemyJgLevel: 5 },
        { minute: 7, timestampSec: 420, gold: 2400, currentGold: 950, xp: 2800, level: 6, minionsKilled: 2, jungleMinionsKilled: 40, x: 9600, y: 4600, enemyJgGold: 2700, enemyJgXp: 3100, enemyJgCs: 44, enemyJgLevel: 7 },
        { minute: 8, timestampSec: 480, gold: 2700, currentGold: 1100, xp: 3200, level: 6, minionsKilled: 4, jungleMinionsKilled: 46, x: 9900, y: 4300, enemyJgGold: 3100, enemyJgXp: 3600, enemyJgCs: 50, enemyJgLevel: 7 },
        { minute: 12, timestampSec: 720, gold: 4100, currentGold: 1400, xp: 5200, level: 8, minionsKilled: 8, jungleMinionsKilled: 72, x: 5000, y: 10200, enemyJgGold: 4200, enemyJgXp: 5400, enemyJgCs: 74, enemyJgLevel: 8 },
      ],
      itemEvents: [
        { timestampSec: 250, type: 'ITEM_PURCHASED', itemId: 3134, beforeId: null, afterId: null },
        { timestampSec: 252, type: 'ITEM_PURCHASED', itemId: 2055, beforeId: null, afterId: null },
        { timestampSec: 254, type: 'ITEM_PURCHASED', itemId: 1036, beforeId: null, afterId: null },
        { timestampSec: 256, type: 'ITEM_UNDO', itemId: 1036, beforeId: 1036, afterId: 0 },
      ],
      skillEvents: [],
      deaths: [
        {
          timestampSec: 495,
          x: 9800,
          y: 4400,
          killerChampionId: 64,
          assistingCount: 2,
          causeTag: null,
        },
      ],
      kills: [
        { timestampSec: 310, x: 2200, y: 12500, victimChampionId: 122 },
      ],
      objectives: [
        {
          timestampSec: 540,
          monsterType: 'DRAGON',
          monsterSubType: 'FIRE_DRAGON',
          teamId: 200,
          x: 9800,
          y: 4400,
          participantInvolved: false,
          assistingCount: 2,
        },
        {
          timestampSec: 760,
          monsterType: 'HORDE',
          monsterSubType: null,
          teamId: 100,
          x: 5000,
          y: 10400,
          participantInvolved: true,
          assistingCount: 1,
        },
      ],
      buildings: [
        {
          timestampSec: 560,
          teamId: 100, // ally tower destroyed by enemy
          buildingType: 'TOWER_BUILDING',
          laneType: 'BOT_LANE',
          x: 10500,
          y: 1000,
        },
      ],
      transformMinuteSec: 700,
    },
    postGameReview: null,
    ...overrides,
  };
}

describe('matchSignalsEngine', () => {
  const itemsById = new Map<number, ItemStaticData>([
    [3134, makeItem(3134, 'Puñal Serrado', 1000)],
    [2055, makeItem(2055, 'Centinela de Control', 75)],
    [1036, makeItem(1036, 'Espada Larga', 350)],
  ]);

  it('computes detailed per-death and per-objective signals with explicit precision metadata', () => {
    const report = computeMatchSignals(makeRichMatch(), itemsById);

    expect(report.deaths).toHaveLength(1);
    const d = report.deaths[0]!;
    expect(d.precision).toBe('MINUTE_FRAME_APPROX');
    expect(d.precisionNote.toLowerCase()).toContain('minuto');
    expect(d.precisionNote.toLowerCase()).toContain('mecánicas');
    expect(d.minuteLabel).toBe('8:15');
    expect(d.goldDiffAtTime).toBe(-400);
    expect(d.levelDiffAtTime).toBe(-1);
    expect(d.unspentGold).toBe(1100);
    expect(d.participantsInvolved).toBe(3); // killer + 2 assists
    expect(d.mapZone).toBe('BOT_RIVER');
    expect(d.secToNextObjective).toBe(45); // DRAGON at 540s
    expect(d.lostAfterDeath).toEqual(
      expect.arrayContaining([
        expect.stringContaining('DRAGON'),
        expect.stringContaining('TOWER_BUILDING'),
      ])
    );

    expect(report.objectives).toHaveLength(2);
    const dragon = report.objectives[0]!;
    expect(dragon.monsterType).toBe('DRAGON');
    expect(dragon.involved).toBe(false);
    expect(dragon.participantsInvolved).toBe(3);
    expect(dragon.mapZone).toBe('BOT_RIVER');
    expect(dragon.precision).toBe('MINUTE_FRAME_APPROX');
  });

  it('computes first clear efficiency, net recall quality (canceling ITEM_UNDO), gank conversion and objective prep', () => {
    const report = computeMatchSignals(makeRichMatch(), itemsById);

    expect(report.firstClearEfficiency.precision).toBe('MINUTE_FRAME_APPROX');
    expect(report.firstClearEfficiency.jungleCsAt4).toBe(24);
    expect(report.firstClearEfficiency.levelAt4).toBe(4);
    expect(report.firstClearEfficiency.metBenchmark).toBe(true);

    expect(report.recallQualities).toHaveLength(1);
    const r = report.recallQualities[0]!;
    expect(r.goldSpent).toBe(1075); // 3134 (1000) + 2055 (75); 1036 undone!
    expect(r.goldBeforeRecall).toBe(1350);
    expect(r.boughtControlWard).toBe(true);
    expect(r.spendEfficiency).toBeCloseTo(1075 / 1350, 2);

    expect(report.gankConversion.earlyLaneKills).toBe(1);
    expect(report.gankConversion.earlyLaneDeaths).toBe(0);
    expect(report.gankConversion.ratio).toBe(1);

    expect(report.objectivePreparation.totalObjectivesEvaluated).toBe(2);
    expect(report.objectivePreparation.preparedCount).toBe(2); // positioned near dragon at min 7 + horde at min 12
  });

  it('returns null values and UNAVAILABLE precision (never 0) when timeline is missing', () => {
    const report = computeMatchSignals(makeRichMatch({ timeline: null }), itemsById);

    expect(report.deaths).toEqual([]);
    expect(report.objectives).toEqual([]);
    expect(report.firstClearEfficiency.precision).toBe('UNAVAILABLE');
    expect(report.firstClearEfficiency.jungleCsAt4).toBeNull();
    expect(report.firstClearEfficiency.levelAt4).toBeNull();
    expect(report.gankConversion.precision).toBe('UNAVAILABLE');
    expect(report.gankConversion.earlyLaneKills).toBeNull();
    expect(report.objectivePreparation.precision).toBe('UNAVAILABLE');
    expect(report.objectivePreparation.preparedCount).toBeNull();
  });

  it('aggregates signals across multiple matches cleanly', () => {
    const agg = summarizeMatchesSignals(
      [makeRichMatch(), makeRichMatch({ matchKey: 'LA2_5002', gameId: 5002, timeline: null })],
      itemsById
    );
    expect(agg.matchesWithTimeline).toBe(1);
    expect(agg.avgDeathsWithLossAfter).toBe(1);
    expect(agg.firstClearBenchmarkRate).toBe(100);
    expect(agg.avgUnspentGoldOnDeath).toBe(1100);
    expect(agg.precisionNote.toLowerCase()).toContain('minuto');
  });
});
