import { describe, expect, it } from 'vitest';
import { buildWeeklyReport } from '@/engine/weeklyReportEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, daysAgo: number, win: boolean, deaths: number): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${gameId}`,
    platformId: 'LA2',
    gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: Date.now() - daysAgo * 86_400_000,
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

describe('weeklyReportEngine', () => {
  it('returns exactly 3 conclusions with cited matchKeys and 1 single objective', () => {
    const matches = [
      makeMatch(10, 1, true, 2),
      makeMatch(11, 2, false, 7),
      makeMatch(12, 3, true, 3),
      makeMatch(13, 12, false, 9), // outside 7-day window
    ];
    const diag = {
      queueFilter: 'SOLOQ',
      seasonFilter: 'S16',
      patchFilter: null,
      totalMatchesStored: 4,
      comparableMatchCount: 4,
      lpLeaksStatus: 'INSUFFICIENT_DATA',
      lpLeaks: [],
      metricsAvailability: [],
      contextMetrics: { avgKda: 3, avgDamagePerMin: 600, avgVisionScore: 20 },
      routine: {
        schemaVersion: 1,
        updatedAt: '2026-12-30T00:00:00Z',
        primary: { metric: 'deaths', label: 'Muertes totales', description: 'Bajar muertes', recentResults: [], masteredCount: 0 },
        secondaries: [
          { metric: 'csPerMin', label: 'CS/min', description: 'Subir CS', recentResults: [], masteredCount: 0 },
          { metric: 'controlWardsBought', label: 'Pinks', description: 'Más pinks', recentResults: [], masteredCount: 0 },
        ],
        history: [],
      },
      deathAnalysis: {
        deaths: [],
        countsByCause: { INVADE_SIN_INFO: 0, GANK_FORZADO: 0, PELEA_OBJETIVO: 0, UNO_V_UNO_SIN_FORMA: 0, SOBRE_EXTENSION: 0 },
        mostFrequentCause: null,
      },
      matchupNotebook: [],
      recommenderAudit: { auditedGames: 0, matchedFormGames: 0, matchedFormWinrate: null, divergedFormGames: 0, divergedFormWinrate: null, note: '' },
      sessionTiltAlert: { active: false, lossStreak: 0, threshold: 3, message: null },
      availableSeasons: ['S16'],
      availablePatches: ['16.24'],
    } as PersonalCoachDiagnosis;

    const report = buildWeeklyReport({ matches, diagnosis: diag });
    expect(report.gamesCount).toBe(3);
    expect(report.wins).toBe(2);
    expect(report.conclusions).toHaveLength(3);
    expect(report.singleObjective.length).toBeGreaterThan(5);
    expect(report.matchKeys).toEqual(['LA2_10', 'LA2_11', 'LA2_12']);
  });
});
