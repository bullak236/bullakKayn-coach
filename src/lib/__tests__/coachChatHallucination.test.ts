import { describe, expect, it } from 'vitest';
import type { AiProviderAdapter } from '@/lib/aiProviderAdapter';
import { runCoachChatTurn } from '@/lib/coachChatEngine';
import { defaultCoachMemory } from '@/lib/coachMemoryStore';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, deaths = 4): NormalizedPersonalMatch {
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
    win: gameId % 2 === 0,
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
      deaths,
      assists: 6,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 180,
      totalCs: 200,
      totalDamageToChampions: 24000,
      visionScore: 22,
      controlWardsBought: 2,
      wardsKilled: 3,
      teamKills: 22,
      items: [6699, 6692, 3036],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 90,
      challenges: null,
    },
    timeline: null,
    postGameReview: null,
  };
}

const SAMPLE_DIAG: PersonalCoachDiagnosis = {
  queueFilter: 'SOLOQ',
  seasonFilter: 'S16',
  patchFilter: null,
  totalMatchesStored: 12,
  comparableMatchCount: 12,
  lpLeaksStatus: 'READY',
  metricsAvailability: [],
  lpLeaks: [
    {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes evitables',
      direction: 'LOWER_IS_BETTER',
      sampleSize: 12,
      matchKeys: ['LA2_1001', 'LA2_1002'],
      currentMedian: 5.5,
      personalTarget: 5,
      highEloCeiling: 3.5,
      normalizedGap: 0.72,
      winVsLossHint: null,
    },
  ],
  contextMetrics: { avgKda: 3.25, avgDamagePerMin: 800, avgVisionScore: 22 },
  routine: {
    schemaVersion: 1,
    updatedAt: '2026-12-30T00:00:00.000Z',
    primary: {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes',
      recentResults: ['MET', 'MISSED'],
      masteredCount: 0,
    },
    secondaries: [
      { metric: 'csPerMin', label: 'CS/min', description: 'Subir CS', recentResults: [], masteredCount: 0 },
      { metric: 'controlWardsBought', label: 'Pinks', description: 'Más pinks', recentResults: [], masteredCount: 0 },
    ],
    history: [],
  },
  deathAnalysis: {
    deaths: [],
    countsByCause: {
      INVADE_SIN_INFO: 4,
      GANK_FORZADO: 1,
      PELEA_OBJETIVO: 0,
      UNO_V_UNO_SIN_FORMA: 0,
      SOBRE_EXTENSION: 0,
    },
    mostFrequentCause: 'INVADE_SIN_INFO',
  },
  matchupNotebook: [
    {
      enemyJunglerId: 64,
      enemyJunglerName: 'Lee Sin',
      games: 4,
      wins: 2,
      winrate: 50,
      avgGoldDiffAt10: -250,
      avgCsDiffAt10: -5,
      note: 'Respetar nivel 3',
    },
  ],
  recommenderAudit: {
    auditedGames: 4,
    matchedFormGames: 3,
    matchedFormWinrate: 75,
    divergedFormGames: 1,
    divergedFormWinrate: 0,
    note: 'Informativo.',
  },
  sessionTiltAlert: { active: false, lossStreak: 0, threshold: 3, message: null },
  availableSeasons: ['S16'],
  availablePatches: ['16.24'],
};

function makeFakeAi(output: string): AiProviderAdapter {
  return {
    providerName: 'fake',
    isConfigured: () => true,
    getUsageStatus: async () => ({
      allowed: true,
      usedLastHour: 0,
      maxPerHour: 30,
      usedLastDay: 0,
      maxPerDay: 120,
      reason: null,
    }),
    generateText: async () => ({ text: output, modelUsed: 'fake-model' }),
  };
}

describe('coachChatEngine anti-hallucination guard', () => {
  it('rejects invented numbers and falls back to verified deterministic answer', async () => {
    const hallucinatingAi = makeFakeAi(
      JSON.stringify({
        answer: 'Tu mediana de muertes es 9.7 y tu winrate oculto es 83% en LA2_1001.',
        citations: ['LA2_1001'],
      })
    );

    const res = await runCoachChatTurn({
      mode: 'WEEKLY_REVIEW',
      question: '¿Qué estoy haciendo mal esta semana?',
      matches: [makeMatch(1001), makeMatch(1002)],
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      aiAdapter: hallucinatingAi,
    });

    expect(res.source).toBe('DETERMINISTIC_FALLBACK');
    expect(res.fallbackReason).toBe('ANTI_HALLUCINATION_GUARD');
    expect(res.answer).not.toContain('9.7');
    expect(res.answer).not.toContain('83%');
    expect(res.citations).toContain('LA2_1001');
  });

  it('rejects non-existent matchKey citations', async () => {
    const badCiteAi = makeFakeAi(
      JSON.stringify({
        answer: 'En LA2_9999999 tus muertes fueron 5.5.',
        citations: ['LA2_9999999'],
      })
    );

    const res = await runCoachChatTurn({
      mode: 'POST_MATCH',
      question: 'Analizá mi última partida',
      matches: [makeMatch(1001), makeMatch(1002)],
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      aiAdapter: badCiteAi,
    });

    expect(res.source).toBe('DETERMINISTIC_FALLBACK');
    expect(res.fallbackReason).toBe('ANTI_HALLUCINATION_GUARD');
    expect(res.citations).not.toContain('LA2_9999999');
  });

  it('accepts a verified AI response that cites only grounded numbers and real matchKeys', async () => {
    const goodAi = makeFakeAi(
      JSON.stringify({
        answer: 'Tu mediana de Muertes totales está en 5.5 (meta 5, techo 3.5) en 12 partidas.',
        citations: ['LA2_1001', 'LA2_1002'],
      })
    );

    const res = await runCoachChatTurn({
      mode: 'FREE_QUESTION',
      question: '¿Cómo voy con muertes?',
      matches: [makeMatch(1001), makeMatch(1002)],
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      aiAdapter: goodAi,
    });

    expect(res.source).toBe('GEMINI');
    expect(res.verified).toBe(true);
    expect(res.citations).toEqual(['LA2_1001', 'LA2_1002']);
  });

  it('explicitly states when there is not enough data for a matchup question', async () => {
    const res = await runCoachChatTurn({
      mode: 'PRE_MATCH_MATCHUP',
      question: '¿Cómo jugar contra Shaco?',
      enemyJunglerQuery: 'Shaco',
      matches: [makeMatch(1001)],
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      aiAdapter: makeFakeAi('{"answer":"No hay datos","citations":[]}'),
    });

    expect(res.answer.toLowerCase()).toContain('no hay datos');
    expect(res.toolsUsed).toContain('queryMatchupStats');
  });

  it('never leaks Riot IDs or puuid into the prompt sent to AI', async () => {
    let capturedPrompt = '';
    const spyAi: AiProviderAdapter = {
      ...makeFakeAi('{"answer":"Mediana 5.5.","citations":["LA2_1001"]}'),
      generateText: async (opts) => {
        capturedPrompt = `${opts.systemInstruction ?? ''}\n${opts.prompt}`;
        return {
          text: JSON.stringify({
            answer: 'Tu mediana de muertes es 5.5.',
            citations: ['LA2_1001'],
          }),
          modelUsed: 'spy',
        };
      },
    };

    await runCoachChatTurn({
      mode: 'PRE_MATCH_MATCHUP',
      question: '¿Cómo jugar vs Lee Sin?',
      enemyJunglerQuery: 'Lee Sin',
      matches: [makeMatch(1001)],
      diagnosis: {
        ...SAMPLE_DIAG,
        matchupNotebook: [
          {
            ...SAMPLE_DIAG.matchupNotebook[0]!,
            note: 'BULLAK#MyM puuid-secret-12345 respetar lvl 3',
          },
        ],
      },
      memory: defaultCoachMemory(),
      otpComparison: null,
      aiAdapter: spyAi,
    });

    expect(capturedPrompt).not.toContain('BULLAK#MyM');
    expect(capturedPrompt).not.toContain('puuid-secret-12345');
  });
});
