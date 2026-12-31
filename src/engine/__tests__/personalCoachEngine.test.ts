import { describe, expect, it } from 'vitest';
import {
  buildPersonalCoachDiagnosis,
  evaluateAndRotateRoutine,
  extractMatchMetrics,
} from '@/engine/personalCoachEngine';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import type {
  NormalizedPersonalMatch,
  RoutinePlan,
} from '@/lib/personalCoachSchemas';

function makeMatch(overrides: Partial<NormalizedPersonalMatch> & { gameId: number }): NormalizedPersonalMatch {
  const { gameId, ...rest } = overrides;
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.642.1234',
    gameCreation: 1735500000000 + gameId * 1000,
    gameDurationSec: 1800,
    isRemake: false,
    win: true,
    sources: ['LCU'],
    fieldProvenance: { stats: 'LCU' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: 'RHAAST',
    style: 'PURPLE',
    enemyJunglerId: 64,
    enemyChampionIds: [122, 64, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 8,
      deaths: 3,
      assists: 6,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 180,
      totalCs: 200,
      totalDamageToChampions: 24000,
      visionScore: 28,
      controlWardsBought: 2,
      wardsKilled: 4,
      teamKills: 22,
      items: [6699, 6692, 3036, 3047],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: null,
      challenges: null,
    },
    timeline: null,
    postGameReview: null,
    ...rest,
  };
}

describe('personalCoachEngine', () => {
  it('extracts metrics respecting ITEM_UNDO, unspent gold, pre-objective deaths, and keeping missing fields null', () => {
    const match = makeMatch({
      gameId: 1,
      timeline: {
        frames: [
          { minute: 3, timestampSec: 180, gold: 900, currentGold: 900, xp: 1100, level: 4, minionsKilled: 0, jungleMinionsKilled: 24, x: 4000, y: 7000, enemyJgGold: 850, enemyJgXp: 1050, enemyJgCs: 20 },
          { minute: 4, timestampSec: 240, gold: 1200, currentGold: 1150, xp: 1400, level: 4, minionsKilled: 0, jungleMinionsKilled: 24, x: 1000, y: 1000, enemyJgGold: 1100, enemyJgXp: 1300, enemyJgCs: 24 },
          { minute: 10, timestampSec: 600, gold: 3400, currentGold: 1650, xp: 4200, level: 7, minionsKilled: 6, jungleMinionsKilled: 62, x: 5000, y: 5000, enemyJgGold: 3000, enemyJgXp: 3900, enemyJgCs: 56 },
          { minute: 14, timestampSec: 840, gold: 5200, currentGold: 400, xp: 6400, level: 9, minionsKilled: 10, jungleMinionsKilled: 86, x: 7000, y: 7000, enemyJgGold: 4800, enemyJgXp: 6000, enemyJgCs: 80 },
          { minute: 15, timestampSec: 900, gold: 5600, currentGold: 800, xp: 6900, level: 10, minionsKilled: 12, jungleMinionsKilled: 94, x: 7000, y: 7000, enemyJgGold: 5100, enemyJgXp: 6400, enemyJgCs: 86 },
        ],
        itemEvents: [
          { timestampSec: 215, type: 'ITEM_PURCHASED', itemId: 1036, beforeId: null, afterId: null },
          // Accidental completed item undone -> must NOT count as first completed item!
          { timestampSec: 500, type: 'ITEM_PURCHASED', itemId: 6692, beforeId: null, afterId: null },
          { timestampSec: 505, type: 'ITEM_UNDO', itemId: 6692, beforeId: 6692, afterId: 0 },
          // Real first completed item
          { timestampSec: 620, type: 'ITEM_PURCHASED', itemId: 6699, beforeId: null, afterId: null },
          { timestampSec: 960, type: 'ITEM_PURCHASED', itemId: 6692, beforeId: null, afterId: null },
          { timestampSec: 1260, type: 'ITEM_PURCHASED', itemId: 3036, beforeId: null, afterId: null },
        ],
        skillEvents: [
          { timestampSec: 55, skillSlot: 'Q', level: 1 },
          { timestampSec: 110, skillSlot: 'E', level: 2 },
          { timestampSec: 145, skillSlot: 'Q', level: 3 },
          { timestampSec: 185, skillSlot: 'W', level: 4 },
        ],
        deaths: [
          // Death at 10:30 (630s), frame 10 had 1650g unspent, and dragon died 60s later at 690s
          { timestampSec: 630, x: 9200, y: 4500, killerChampionId: 64, causeTag: null },
        ],
        kills: [],
        objectives: [
          { timestampSec: 690, monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', teamId: 200, x: 9800, y: 4400, participantInvolved: false },
          { timestampSec: 960, monsterType: 'RIFTHERALD', monsterSubType: null, teamId: 100, x: 5000, y: 10400, participantInvolved: true },
        ],
        transformMinuteSec: 720,
      },
    });

    const completedIds = new Set([6699, 6692, 3036]);
    const metrics = extractMatchMetrics(match, completedIds);

    expect(metrics.goldDiffAt10).toBe(400);
    expect(metrics.xpDiffAt10).toBe(300);
    expect(metrics.csDiffAt10).toBe(12); // (6+62) - 56
    expect(metrics.goldDiffAt14).toBe(400);
    expect(metrics.jungleCsAt10).toBe(62);
    expect(metrics.firstBackMin).toBeCloseTo(215 / 60, 2);
    expect(metrics.firstItemMin).toBeCloseTo(620 / 60, 2); // Ignored undone 6692 at 500s!
    expect(metrics.secondItemMin).toBeCloseTo(960 / 60, 2);
    expect(metrics.thirdItemMin).toBeCloseTo(1260 / 60, 2);
    expect(metrics.avgUnspentGoldBeforeDeath).toBe(1650);
    expect(metrics.deathsPreObjective).toBe(1);
    expect(metrics.deathsPreTransform).toBe(1); // 630s < 720s
    expect(metrics.transformMin).toBeCloseTo(12, 2);
    expect(metrics.skillOrder1To4).toEqual(['Q', 'E', 'Q', 'W']);
    expect(metrics.objectiveParticipation.herald).toBe(1);
    expect(metrics.objectiveParticipation.dragons).toBe(0);

    // Null timeline stays null, never 0
    const noTlMetrics = extractMatchMetrics(makeMatch({ gameId: 2, timeline: null }), completedIds);
    expect(noTlMetrics.goldDiffAt10).toBeNull();
    expect(noTlMetrics.firstItemMin).toBeNull();
    expect(noTlMetrics.transformMin).toBeNull();
    expect(noTlMetrics.avgUnspentGoldBeforeDeath).toBeNull();
  });

  it('requires minimum 10 comparable matches before diagnosing LP leaks, and filters by patch', async () => {
    const benchmarks = await loadCoachBenchmarks();
    const completedIds = new Set([6699, 6692, 3036]);

    const smallSample = Array.from({ length: 6 }, (_, i) => makeMatch({ gameId: i + 1 }));
    const smallDiag = buildPersonalCoachDiagnosis({
      matches: smallSample,
      benchmarks,
      completedItemIds: completedIds,
      queueFilter: 'SOLOQ',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: null,
      tiltAlertEnabled: true,
      tiltLossStreakThreshold: 3,
    });
    expect(smallDiag.lpLeaksStatus).toBe('INSUFFICIENT_DATA');
    expect(smallDiag.lpLeaks).toEqual([]);

    const fullSample = Array.from({ length: 12 }, (_, i) =>
      makeMatch({
        gameId: i + 100,
        gameVersion: i < 10 ? '16.24.642.1234' : '16.23.600.1111',
        win: i >= 3, // Last 3 (newest gameIds? gameCreation ascending so newest 3 wins, let's check tilt separately)
        stats: {
          kills: 5,
          deaths: 7, // way above 3.5 ceiling
          assists: 4,
          laneMinionsKilled: 10,
          jungleMinionsKilled: 120, // 4.33 cs/min
          totalCs: 130,
          totalDamageToChampions: 16000,
          visionScore: 18,
          controlWardsBought: 0,
          wardsKilled: 1,
          teamKills: 20,
          items: [6699, 6692],
          keystoneRuneId: 8021,
          perkVars: null,
          totalTimeSpentDeadSec: null,
          challenges: null,
        },
      })
    );

    const patchFiltered = buildPersonalCoachDiagnosis({
      matches: fullSample,
      benchmarks,
      completedItemIds: completedIds,
      queueFilter: 'SOLOQ',
      patchFilter: '16.24',
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: null,
      tiltAlertEnabled: true,
      tiltLossStreakThreshold: 3,
    });
    expect(patchFiltered.comparableMatchCount).toBe(10);
    expect(patchFiltered.lpLeaksStatus).toBe('READY');
    expect(patchFiltered.lpLeaks.length).toBeGreaterThan(0);
    // KDA / damage / vision total must NOT appear as LP leak focuses
    const leakKeys = patchFiltered.lpLeaks.map((l) => l.metric);
    expect(leakKeys).not.toContain('kda');
    expect(leakKeys).not.toContain('visionScore');
    expect(leakKeys).not.toContain('damagePerMin');
  });

  it('rotates a RoutinePlan focus after 7/10 mastered matches, tracks death tags, matchups, recommender audit and tilt alert', async () => {
    const benchmarks = await loadCoachBenchmarks();
    const initialRoutine: RoutinePlan = {
      schemaVersion: 1,
      updatedAt: '2026-12-30T00:00:00.000Z',
      primary: {
        metric: 'deaths',
        label: 'Muertes totales',
        description: 'Reducir muertes',
        recentResults: ['MET', 'MET', 'MET', 'MET', 'MET', 'MET', 'MET', 'MISSED', 'MISSED', 'MISSED'],
        masteredCount: 7,
      },
      secondaries: [
        {
          metric: 'csPerMin',
          label: 'CS por minuto',
          description: 'Subir CS/min',
          recentResults: ['MET', 'MISSED'],
          masteredCount: 1,
        },
        {
          metric: 'controlWardsBought',
          label: 'Pinks compradas',
          description: 'Comprar más pinks',
          recentResults: ['MISSED'],
          masteredCount: 0,
        },
      ],
      history: [],
    };

    const rotated = evaluateAndRotateRoutine(initialRoutine, [
      { metric: 'wardsKilled', label: 'Wards destruidos', description: 'Limpiar más visión' },
    ]);
    expect(rotated.primary.metric).toBe('csPerMin'); // Promoted secondary or next leak
    expect(rotated.history.some((h) => h.metric === 'deaths')).toBe(true);

    // Tilt alert (3 consecutive SoloQ losses most recent) + death tagging + recommender audit
    const matches = [1, 2, 3].map((idx) =>
      makeMatch({
        gameId: 500 + idx,
        win: false,
        style: 'PURPLE',
        postGameReview: {
          transform: 'RHAAST',
          style: 'PURPLE',
          suggestedFormByEngine: idx === 1 ? 'RED' : 'PURPLE',
          deathTags: { '600': 'INVADE_SIN_INFO' },
          note: '',
          reviewedAt: '2026-12-30T00:00:00.000Z',
        },
        timeline: {
          frames: [],
          itemEvents: [],
          skillEvents: [],
          deaths: [{ timestampSec: 600, x: 5000, y: 5000, killerChampionId: 64, causeTag: null }],
          kills: [],
          objectives: [],
          transformMinuteSec: null,
        },
      })
    );

    const diag = buildPersonalCoachDiagnosis({
      matches,
      benchmarks,
      completedItemIds: new Set([6699]),
      queueFilter: 'SOLOQ',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {
        '64': {
          enemyJunglerId: 64,
          enemyJunglerName: 'Lee Sin',
          note: 'Evitar río 2:55',
          updatedAt: '2026-12-30T00:00:00.000Z',
        },
      },
      existingRoutine: rotated,
      tiltAlertEnabled: true,
      tiltLossStreakThreshold: 3,
    });

    expect(diag.sessionTiltAlert.active).toBe(true);
    expect(diag.sessionTiltAlert.lossStreak).toBe(3);
    expect(diag.deathAnalysis.mostFrequentCause).toBe('INVADE_SIN_INFO');
    expect(diag.matchupNotebook[0]?.note).toBe('Evitar río 2:55');
    expect(diag.recommenderAudit.matchedFormGames).toBe(2);
    expect(diag.recommenderAudit.divergedFormGames).toBe(1);
  });

  it('marks LCU-missing metrics as REQUIRES_RIOT_API and prevents routine/leaks from picking unevaluable focuses', async () => {
    const benchmarks = await loadCoachBenchmarks();
    const lcuOnlyMatches = Array.from({ length: 10 }, (_, idx) =>
      makeMatch({
        gameId: 900 + idx,
        sources: ['LCU'],
        transform: null,
        timeline: {
          frames: [
            { minute: 10, timestampSec: 600, gold: 3100, currentGold: 500, xp: 4000, level: 7, minionsKilled: 6, jungleMinionsKilled: 52, x: 5000, y: 5000, enemyJgGold: 3000, enemyJgXp: 3900, enemyJgCs: 50 },
          ],
          itemEvents: [],
          skillEvents: [],
          deaths: [],
          kills: [],
          objectives: [],
          transformMinuteSec: null,
        },
      })
    );

    // Even if an existing routine previously pointed to firstItemMin/firstBackMin, replace unevaluable focuses
    const staleRoutine: RoutinePlan = {
      schemaVersion: 1,
      updatedAt: '2026-12-30T00:00:00.000Z',
      primary: {
        metric: 'firstItemMin',
        label: 'Minuto del 1.º ítem',
        description: 'Cerrar primer core',
        recentResults: [],
        masteredCount: 0,
      },
      secondaries: [
        {
          metric: 'firstBackMin',
          label: 'Minuto del primer back',
          description: 'Recall ideal',
          recentResults: [],
          masteredCount: 0,
        },
        {
          metric: 'deaths',
          label: 'Muertes totales',
          description: 'Reducir muertes',
          recentResults: [],
          masteredCount: 0,
        },
      ],
      history: [],
    };

    const diag = buildPersonalCoachDiagnosis({
      matches: lcuOnlyMatches,
      benchmarks,
      completedItemIds: new Set([6699, 6692, 3036]),
      queueFilter: 'SOLOQ',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: staleRoutine,
      tiltAlertEnabled: false,
      tiltLossStreakThreshold: 3,
    });

    const itemAvail = diag.metricsAvailability.find((m) => m.key === 'itemTimings');
    const skillAvail = diag.metricsAvailability.find((m) => m.key === 'skillOrder1To4');
    const transformAvail = diag.metricsAvailability.find((m) => m.key === 'transformTiming');
    expect(itemAvail?.status).toBe('REQUIRES_RIOT_API');
    expect(itemAvail?.valueSummary.toLowerCase()).toContain('requiere riot api');
    expect(skillAvail?.status).toBe('REQUIRES_RIOT_API');
    expect(transformAvail?.status).toBe('REQUIRES_RIOT_API');

    const activeRoutineKeys = [
      diag.routine.primary.metric,
      diag.routine.secondaries[0].metric,
      diag.routine.secondaries[1].metric,
    ];
    expect(activeRoutineKeys).not.toContain('firstItemMin');
    expect(activeRoutineKeys).not.toContain('firstBackMin');
    expect(diag.lpLeaks.map((l) => l.metric)).not.toContain('firstItemMin');
    expect(diag.lpLeaks.map((l) => l.metric)).not.toContain('firstBackMin');

    // When Riot API timeline events exist, availability flips to AVAILABLE
    const withRiotTimeline = [
      makeMatch({
        gameId: 999,
        sources: ['RIOT_API'],
        timeline: {
          frames: [],
          itemEvents: [{ timestampSec: 600, type: 'ITEM_PURCHASED', itemId: 6699, beforeId: null, afterId: null }],
          skillEvents: [
            { timestampSec: 55, skillSlot: 'Q', level: 1 },
            { timestampSec: 110, skillSlot: 'E', level: 2 },
            { timestampSec: 145, skillSlot: 'Q', level: 3 },
            { timestampSec: 185, skillSlot: 'W', level: 4 },
          ],
          deaths: [],
          kills: [],
          objectives: [],
          transformMinuteSec: 720,
        },
      }),
    ];
    const riotDiag = buildPersonalCoachDiagnosis({
      matches: withRiotTimeline,
      benchmarks,
      completedItemIds: new Set([6699]),
      queueFilter: 'SOLOQ',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: null,
      tiltAlertEnabled: false,
      tiltLossStreakThreshold: 3,
    });
    expect(riotDiag.metricsAvailability.find((m) => m.key === 'itemTimings')?.status).toBe('AVAILABLE');
    expect(riotDiag.metricsAvailability.find((m) => m.key === 'skillOrder1To4')?.status).toBe('AVAILABLE');
    expect(riotDiag.metricsAvailability.find((m) => m.key === 'transformTiming')?.status).toBe('AVAILABLE');
  });

  it('isolates personal statistics strictly by seasonFilter (S16 vs S27)', async () => {
    const benchmarks = await loadCoachBenchmarks();
    const s16Matches = Array.from({ length: 10 }, (_, i) =>
      makeMatch({
        gameId: 500 + i,
        gameVersion: '16.24.846.9498',
        stats: {
          kills: 5,
          deaths: 6,
          assists: 4,
          laneMinionsKilled: 20,
          jungleMinionsKilled: 160,
          totalCs: 180,
          totalDamageToChampions: 20000,
          visionScore: 20,
          controlWardsBought: 1,
          wardsKilled: 2,
          teamKills: 20,
          items: [6699],
          keystoneRuneId: 8021,
          perkVars: null,
          totalTimeSpentDeadSec: null,
          challenges: null,
        },
      })
    );
    const s27Matches = Array.from({ length: 3 }, (_, i) =>
      makeMatch({
        gameId: 700 + i,
        gameVersion: '27.1.100.1',
        stats: {
          kills: 9,
          deaths: 1,
          assists: 7,
          laneMinionsKilled: 30,
          jungleMinionsKilled: 200,
          totalCs: 230,
          totalDamageToChampions: 30000,
          visionScore: 30,
          controlWardsBought: 3,
          wardsKilled: 6,
          teamKills: 22,
          items: [6699],
          keystoneRuneId: 8021,
          perkVars: null,
          totalTimeSpentDeadSec: null,
          challenges: null,
        },
      })
    );

    const all = [...s16Matches, ...s27Matches];
    const s16Diag = buildPersonalCoachDiagnosis({
      matches: all,
      benchmarks,
      completedItemIds: new Set([6699]),
      queueFilter: 'SOLOQ',
      seasonFilter: 'S16',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: null,
      tiltAlertEnabled: false,
      tiltLossStreakThreshold: 3,
    });
    expect(s16Diag.availableSeasons).toEqual(['S27', 'S16']);
    expect(s16Diag.comparableMatchCount).toBe(10);
    expect(s16Diag.lpLeaksStatus).toBe('READY');

    const s27Diag = buildPersonalCoachDiagnosis({
      matches: all,
      benchmarks,
      completedItemIds: new Set([6699]),
      queueFilter: 'SOLOQ',
      seasonFilter: 'S27',
      patchFilter: null,
      championNamesById: new Map([[64, 'Lee Sin']]),
      matchupNotes: {},
      existingRoutine: null,
      tiltAlertEnabled: false,
      tiltLossStreakThreshold: 3,
    });
    expect(s27Diag.comparableMatchCount).toBe(3);
    expect(s27Diag.lpLeaksStatus).toBe('INSUFFICIENT_DATA');
  });
});
