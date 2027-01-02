import { describe, expect, it } from 'vitest';
import type { AiProviderAdapter, AiUsageStatus } from '@/lib/aiProviderAdapter';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';
import {
  buildDeterministicMatchNarrative,
  generatePostMatchReport,
  hasFabricatedMatchFacts,
} from '@/lib/postMatchNarrator';

const UNUSED_USAGE: AiUsageStatus = {
  allowed: true,
  usedLastHour: 0,
  maxPerHour: 30,
  usedLastDay: 0,
  maxPerDay: 120,
  reason: null,
};

function makeTestMatch(options: {
  withTimeline?: boolean;
  win?: boolean;
  controlWards?: number;
  deaths?: number;
  kills?: number;
  assists?: number;
} = {}): NormalizedPersonalMatch {
  const withTimeline = options.withTimeline ?? true;
  return {
    schemaVersion: 1,
    matchKey: 'LA2_1648084190',
    platformId: 'LA2',
    gameId: 1648084190,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.846.9498',
    gameCreation: 1735700000000,
    gameDurationSec: 1754, // 29:14
    isRemake: false,
    win: options.win ?? false,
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
      kills: options.kills ?? 8,
      deaths: options.deaths ?? 5,
      assists: options.assists ?? 6,
      laneMinionsKilled: 24,
      jungleMinionsKilled: 166,
      totalCs: 190,
      totalDamageToChampions: 24500,
      visionScore: 22,
      controlWardsBought: options.controlWards ?? 0,
      wardsKilled: 3,
      teamKills: 22,
      items: [6699, 6692],
      keystoneRuneId: 8010,
      perkVars: null,
      totalTimeSpentDeadSec: 145,
      challenges: null,
    },
    timeline: withTimeline
      ? {
          frames: [
            {
              minute: 4,
              timestampSec: 240,
              gold: 1350,
              currentGold: 750,
              xp: 1450,
              level: 4,
              minionsKilled: 0,
              jungleMinionsKilled: 24,
              x: 4200,
              y: 4200,
              enemyJgGold: 1200,
              enemyJgXp: 1350,
              enemyJgCs: 20,
              enemyJgLevel: 4,
            },
            {
              minute: 8,
              timestampSec: 480,
              gold: 2950,
              currentGold: 1350,
              xp: 3400,
              level: 6,
              minionsKilled: 4,
              jungleMinionsKilled: 48,
              x: 9600,
              y: 4500,
              enemyJgGold: 2700,
              enemyJgXp: 3200,
              enemyJgCs: 44,
              enemyJgLevel: 6,
            },
            {
              minute: 10,
              timestampSec: 600,
              gold: 3900,
              currentGold: 600,
              xp: 4300,
              level: 7,
              minionsKilled: 6,
              jungleMinionsKilled: 64,
              x: 7000,
              y: 7000,
              enemyJgGold: 3400,
              enemyJgXp: 4000,
              enemyJgCs: 60,
              enemyJgLevel: 7,
            },
            {
              minute: 13,
              timestampSec: 780,
              gold: 5100,
              currentGold: 1650,
              xp: 5600,
              level: 9,
              minionsKilled: 12,
              jungleMinionsKilled: 78,
              x: 5000,
              y: 10400,
              enemyJgGold: 4900,
              enemyJgXp: 5400,
              enemyJgCs: 75,
              enemyJgLevel: 9,
            },
          ],
          itemEvents: [
            {
              timestampSec: 690,
              type: 'ITEM_PURCHASED',
              itemId: 6699,
              beforeId: null,
              afterId: null,
            },
          ],
          skillEvents: [],
          deaths: [
            {
              timestampSec: 496, // 8:16
              x: 9800,
              y: 4400,
              killerChampionId: 64,
              assistingCount: 2,
              causeTag: null,
            },
            {
              timestampSec: 795, // 13:15
              x: 5000,
              y: 10400,
              killerChampionId: 64,
              assistingCount: 1,
              causeTag: null,
            },
          ],
          kills: [],
          objectives: [
            {
              timestampSec: 540, // 9:00
              monsterType: 'DRAGON',
              monsterSubType: 'CLOUD_DRAGON',
              teamId: 200,
              x: 9800,
              y: 4400,
              participantInvolved: false,
              assistingCount: 2,
            },
          ],
          buildings: [
            {
              timestampSec: 560, // 9:20
              teamId: 100,
              buildingType: 'TOWER_BUILDING',
              laneType: 'BOT_LANE',
              x: 10500,
              y: 1000,
            },
          ],
          transformMinuteSec: 720, // 12:00
        }
      : null,
    postGameReview: null,
  };
}

const CHAMPION_NAMES = new Map<number, string>([
  [64, 'Lee Sin'],
  [122, 'Darius'],
  [61, 'Orianna'],
  [222, 'Jinx'],
  [117, 'Lulu'],
]);

const COMPLETED_ITEMS = new Set<number>([6699, 6692]);

function makeMockAdapter(responseText: string | null, configured = true): AiProviderAdapter {
  return {
    providerName: 'mock-gemini',
    isConfigured: () => configured,
    getUsageStatus: async () => UNUSED_USAGE,
    generateText: async () =>
      responseText !== null ? { text: responseText, modelUsed: 'gemini-3-flash-preview' } : null,
  };
}

function combinedProse(report: {
  headline: string;
  whatWentWell: string[];
  whatCostTheGame: string[];
  nextGameFocus: string;
}): string {
  return [
    report.headline,
    ...report.whatWentWell,
    ...report.whatCostTheGame,
    report.nextGameFocus,
  ].join(' ');
}

describe('postMatchNarrator', () => {
  it('builds natural Rioplatense deterministic narrative with timeline and zero raw technical names', async () => {
    const match = makeTestMatch({ withTimeline: true, win: false, controlWards: 0 });
    const report = await generatePostMatchReport({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      aiAdapter: makeMockAdapter(null, false),
    });

    expect(report.source).toBe('DETERMINISTIC_FALLBACK');
    expect(report.fallbackReason).toBe('NO_AI_KEY');
    expect(report.verified).toBe(true);
    expect(report.hasTimeline).toBe(true);
    expect(report.headline.length).toBeGreaterThan(10);
    expect(report.whatWentWell.length).toBeGreaterThanOrEqual(2);
    expect(report.whatWentWell.length).toBeLessThanOrEqual(3);
    expect(report.whatCostTheGame.length).toBeGreaterThanOrEqual(2);
    expect(report.whatCostTheGame.length).toBeLessThanOrEqual(3);
    expect(report.nextGameFocus.length).toBeGreaterThan(15);

    const prose = combinedProse(report);
    // Exact replay timestamp from timeline death before Dragon
    expect(prose).toContain('8:16');
    // Must mention enemy jungler by readable name
    expect(prose).toContain('Lee Sin');
    // Must NEVER expose raw internal identifiers or matchKeys
    expect(prose).not.toMatch(/deathsPreObjective|controlWardsBought|csPerMin|goldDiffAt10|DEATH_PRE_OBJECTIVE|LA2_|TOWER_BUILDING|BOT_LANE/);
    expect(report.precisionNote.toLowerCase()).toContain('minuto');
  });

  it('handles missing timeline cleanly without inventing timestamps or fake zeros', async () => {
    const match = makeTestMatch({ withTimeline: false, win: true, controlWards: 2 });
    const report = await generatePostMatchReport({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      aiAdapter: makeMockAdapter(null, false),
    });

    expect(report.hasTimeline).toBe(false);
    expect(report.verified).toBe(true);
    const prose = combinedProse(report);
    // Must not invent any m:ss replay timestamp when timeline is missing
    expect(prose).not.toMatch(/\b\d{1,2}:\d{2}\b/);
    expect(report.precisionNote.toLowerCase()).toContain('timeline');
  });

  it('rejects AI output with fabricated timestamp or numbers and falls back deterministically', async () => {
    const match = makeTestMatch({ withTimeline: true, win: false });
    const badAiJson = JSON.stringify({
      headline: 'Buen early contra Lee Sin pero caíste al 19:45.',
      whatWentWell: ['Terminaste 8/5/6 con buen primer clear al minuto 4.'],
      whatCostTheGame: [
        'Al 19:45 moriste con 4500 de oro sin gastar y perdiste Barón.',
        'Sumaste 17 muertes evitables cerca del río.',
      ],
      nextGameFocus: 'Backeá antes de los objetivos.',
    });

    const report = await generatePostMatchReport({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      aiAdapter: makeMockAdapter(badAiJson, true),
    });

    expect(report.source).toBe('DETERMINISTIC_FALLBACK');
    expect(report.fallbackReason).toBe('ANTI_HALLUCINATION_GUARD');
    expect(report.verified).toBe(true);
    const prose = combinedProse(report);
    expect(prose).not.toContain('19:45');
    expect(prose).not.toContain('4500');
    expect(prose).not.toContain('17 muertes');
  });

  it('rejects AI output containing raw internal variable names or matchKey', async () => {
    const match = makeTestMatch({ withTimeline: true });
    const jargonAiJson = JSON.stringify({
      headline: 'Resumen de tu partida LA2_1648084190.',
      whatWentWell: ['Buen clear de 24 CS al minuto 4 y ventaja de +500 de oro al minuto 10.'],
      whatCostTheGame: ['Tuviste deathsPreObjective en 8:16 y controlWardsBought 0.'],
      nextGameFocus: 'Comprá centinelas de control antes de Dragón.',
    });

    const report = await generatePostMatchReport({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      aiAdapter: makeMockAdapter(jargonAiJson, true),
    });

    expect(report.source).toBe('DETERMINISTIC_FALLBACK');
    expect(report.fallbackReason).toBe('ANTI_HALLUCINATION_GUARD');
  });

  it('accepts valid grounded AI narrative wrapped in markdown code fence', async () => {
    const match = makeTestMatch({ withTimeline: true, win: false, controlWards: 0 });
    const goodAiText = [
      '```json',
      JSON.stringify({
        headline: 'Arrancaste fuerte contra Lee Sin, pero una muerte al 8:16 dio vuelta el ritmo.',
        whatWentWell: [
          'Cerraste tu primer clear al minuto 4 con 24 CS y nivel 4, ganando el arranque contra Lee Sin.',
          'Al minuto 10 ya estabas +500 de oro por encima y terminaste 8/5/6 en 29:14.',
        ],
        whatCostTheGame: [
          'Al 8:16 moriste 44 segundos antes de Dragón y eso regaló el objetivo y la torre de Bot.',
          'Al 13:15 caíste con 1650 de oro sin gastar en el río de Top, y cerraste la partida con 0 centinelas de control.',
        ],
        nextGameFocus:
          'En tu próxima partida backeá a gastar oro cuando tengas más de 1200 y comprá al menos 1 centinela de control antes del Dragón.',
      }),
      '```',
    ].join('\n');

    const report = await generatePostMatchReport({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      aiAdapter: makeMockAdapter(goodAiText, true),
    });

    expect(report.source).toBe('GEMINI');
    expect(report.fallbackReason).toBeNull();
    expect(report.modelUsed).toBe('gemini-3-flash-preview');
    expect(report.verified).toBe(true);
    expect(report.headline).toContain('8:16');
    expect(report.whatCostTheGame[0]).toContain('8:16');
  });

  it('exposes hasFabricatedMatchFacts helper rejecting ungrounded numbers and timestamps', () => {
    const allowedNums = new Set(['8', '5', '6', '4', '10', '24']);
    const allowedTs = new Set(['8:16', '29:14']);

    expect(
      hasFabricatedMatchFacts(
        {
          headline: 'Terminaste 8/5/6 en 29:14.',
          whatWentWell: ['Llegaste a 24 CS al minuto 4.'],
          whatCostTheGame: ['Moriste al 8:16 cerca de Dragón.'],
          nextGameFocus: 'Llegá con tiempo al minuto 10.',
        },
        allowedNums,
        allowedTs
      )
    ).toBe(false);

    expect(
      hasFabricatedMatchFacts(
        {
          headline: 'Terminaste 8/5/6 en 29:14.',
          whatWentWell: ['Llegaste a 24 CS al minuto 4.'],
          whatCostTheGame: ['Moriste al 12:34 con 3100 de oro.'],
          nextGameFocus: 'Backeá antes.',
        },
        allowedNums,
        allowedTs
      )
    ).toBe(true);
  });

  it('buildDeterministicMatchNarrative returns clean summary metadata', () => {
    const match = makeTestMatch({ withTimeline: true, win: true });
    const report = buildDeterministicMatchNarrative({
      match,
      championNamesById: CHAMPION_NAMES,
      completedItemIds: COMPLETED_ITEMS,
      fallbackReason: null,
    });
    expect(report.matchSummary.win).toBe(true);
    expect(report.matchSummary.kdaText).toBe('8/5/6');
    expect(report.matchSummary.durationLabel).toBe('29:14');
    expect(report.matchSummary.enemyJunglerName).toBe('Lee Sin');
    expect(report.matchSummary.formLabel).toBe('Rhaast (Morado)');
  });
});
