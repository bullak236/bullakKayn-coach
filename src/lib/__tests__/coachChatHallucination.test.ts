import { describe, expect, it } from 'vitest';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { AiProviderAdapter } from '@/lib/aiProviderAdapter';
import {
  buildFactLedger,
  runCoachChatTurn,
  verifyStructuredAssertions,
  type StructuredAssertion,
} from '@/lib/coachChatEngine';
import { defaultCoachMemory } from '@/lib/coachMemoryStore';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeMatch(gameId: number, deaths: number, totalCs = 200): NormalizedPersonalMatch {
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
      jungleMinionsKilled: totalCs - 20,
      totalCs,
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
    {
      metric: 'csPerMin',
      label: 'CS por minuto',
      description: 'Subir CS por minuto',
      direction: 'HIGHER_IS_BETTER',
      sampleSize: 12,
      matchKeys: ['LA2_1001', 'LA2_1002'],
      currentMedian: 6.9,
      personalTarget: 7.4,
      highEloCeiling: 7.8,
      normalizedGap: 0.4,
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

const SAMPLE_KB: KaynKnowledgeEntry[] = [
  {
    id: 'mu_leesin_64',
    category: 'MATCHUP',
    title: 'Vs Lee Sin',
    patch: '16.24',
    source: 'Interna',
    confidence: 'HIGH',
    verifiedByUser: true,
    conditions: { enemyJunglerIds: [64], phases: ['EARLY'] },
    summary: 'Lee Sin castiga nivel 3.',
    actionableRule: 'Empezá opuesto y evitá primer cangrejo sin prio.',
  },
  {
    id: 'mistake_no_form_duel',
    category: 'COMMON_MISTAKE',
    title: 'No pelear 1v1 sin forma',
    patch: '16.24',
    source: 'Interna',
    confidence: 'HIGH',
    verifiedByUser: false,
    conditions: { metrics: ['deaths'] },
    summary: 'Kayn base pierde duelos tempranos.',
    actionableRule: 'Priorizá farm y ganks con ventaja numérica.',
  },
];

function makeFakeAi(outputs: string[]): AiProviderAdapter {
  let idx = 0;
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
    generateText: async () => {
      const text = outputs[Math.min(idx, outputs.length - 1)]!;
      idx++;
      return { text, modelUsed: idx === 1 ? 'analyst-model' : 'reviewer-model' };
    },
  };
}

describe('coachChatEngine structured verifier (adversarial suite)', () => {
  const matches = [makeMatch(1001, 4, 200), makeMatch(1002, 7, 175)];
  const ledger = buildFactLedger({
    matches,
    diagnosis: SAMPLE_DIAG,
    otpComparison: null,
    matchSignals: [],
  });

  it('ADVERSARIAL 1: rejects cross-metric number swap (csPerMin value attributed to deaths)', () => {
    const swapped: StructuredAssertion[] = [
      {
        claim: 'Tu mediana de muertes es 6.9.',
        metric: 'deaths',
        value: 6.9, // real csPerMin, NOT deaths (5.5)!
        matchKey: null,
        knowledgeId: null,
        action: 'Morí menos.',
      },
    ];
    const result = verifyStructuredAssertions(swapped, ledger, new Set(['mistake_no_form_duel']));
    expect(result.verified).toHaveLength(0);
    expect(result.droppedCount).toBe(1);
    expect(result.reasons[0]).toContain('deaths');
  });

  it('ADVERSARIAL 2: rejects cross-match number swap (LA2_1001 deaths assigned to LA2_1002)', () => {
    const swapped: StructuredAssertion[] = [
      {
        claim: 'En LA2_1002 tuviste 4 muertes.',
        metric: 'deaths',
        value: 4, // LA2_1001 had 4, LA2_1002 had 7!
        matchKey: 'LA2_1002',
        knowledgeId: null,
        action: 'Cuidá los objetivos.',
      },
    ];
    const result = verifyStructuredAssertions(swapped, ledger, new Set());
    expect(result.verified).toHaveLength(0);
    expect(result.droppedCount).toBe(1);
    expect(result.reasons[0]).toContain('LA2_1002');
  });

  it('ADVERSARIAL 3: rejects fabricated small numbers (1..5 are no longer ignored)', () => {
    const smallFab: StructuredAssertion[] = [
      {
        claim: 'En LA2_1001 tuviste 2 muertes.',
        metric: 'deaths',
        value: 2, // actual is 4!
        matchKey: 'LA2_1001',
        knowledgeId: null,
        action: 'Seguí así.',
      },
    ];
    const result = verifyStructuredAssertions(smallFab, ledger, new Set());
    expect(result.verified).toHaveLength(0);
    expect(result.droppedCount).toBe(1);
  });

  it('ADVERSARIAL 4: rejects invented knowledgeId not present in retrieved knowledge', () => {
    const fakeKb: StructuredAssertion[] = [
      {
        claim: 'Tu mediana de muertes es 5.5.',
        metric: 'deaths',
        value: 5.5,
        matchKey: null,
        knowledgeId: 'kb_inventado_999',
        action: 'Reducí muertes.',
      },
    ];
    const result = verifyStructuredAssertions(fakeKb, ledger, new Set(['mistake_no_form_duel']));
    expect(result.verified).toHaveLength(0);
    expect(result.droppedCount).toBe(1);
    expect(result.reasons[0]).toContain('knowledgeId');
  });

  it('ADVERSARIAL 5: enforces max 3 points ordered by priority and drops invalid claims in 3-stage pipeline', async () => {
    const analystOutput = JSON.stringify({
      assertions: [
        { claim: 'Muertes mediana 5.5 vs meta 5.', metric: 'deaths', value: 5.5, matchKey: null, knowledgeId: 'mistake_no_form_duel', action: 'No pelees 1v1 pre-forma.' },
        { claim: 'En LA2_1002 tuviste 7 muertes.', metric: 'deaths', value: 7, matchKey: 'LA2_1002', knowledgeId: null, action: 'Backeá 60 s antes de dragón.' },
        { claim: 'CS/min mediana 6.9.', metric: 'csPerMin', value: 6.9, matchKey: null, knowledgeId: null, action: 'Encadená campamentos sin idle.' },
        { claim: 'En LA2_1001 tuviste 4 muertes.', metric: 'deaths', value: 4, matchKey: 'LA2_1001', knowledgeId: null, action: 'Mantené ese piso.' },
        { claim: 'Dato falso 99 muertes.', metric: 'deaths', value: 99, matchKey: 'LA2_1001', knowledgeId: null, action: 'Inventado.' },
      ],
    });
    const reviewerOutput = JSON.stringify({
      assertions: [
        { claim: 'Muertes mediana 5.5 vs meta 5.', metric: 'deaths', value: 5.5, matchKey: null, knowledgeId: 'mistake_no_form_duel', action: 'No pelees 1v1 pre-forma.' },
        { claim: 'En LA2_1002 tuviste 7 muertes.', metric: 'deaths', value: 7, matchKey: 'LA2_1002', knowledgeId: null, action: 'Backeá 60 s antes de dragón.' },
        { claim: 'CS/min mediana 6.9.', metric: 'csPerMin', value: 6.9, matchKey: null, knowledgeId: null, action: 'Encadená campamentos sin idle.' },
        { claim: 'En LA2_1001 tuviste 4 muertes.', metric: 'deaths', value: 4, matchKey: 'LA2_1001', knowledgeId: null, action: 'Mantené ese piso.' },
      ],
    });

    const spyTiers: Array<string | undefined> = [];
    const baseAi = makeFakeAi([analystOutput, reviewerOutput]);
    const spyAi: AiProviderAdapter = {
      ...baseAi,
      generateText: async (opts) => {
        spyTiers.push(opts.tier);
        return baseAi.generateText(opts);
      },
    };

    const res = await runCoachChatTurn({
      mode: 'WEEKLY_REVIEW',
      question: '¿Qué tengo que corregir esta semana?',
      matches,
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      knowledgeEntries: SAMPLE_KB,
      aiAdapter: spyAi,
    });

    expect(res.source).toBe('GEMINI');
    expect(res.verified).toBe(true);
    expect(res.assertions.length).toBeLessThanOrEqual(3);
    expect(res.assertions[0]?.metric).toBe('deaths');
    expect(res.pipelineStages.reviewerApplied).toBe(true);
    expect(spyTiers).toEqual(['CAPABLE', 'CAPABLE']);
  });

  it('accepts direct JSON array and longer claims from Reviewer while still enforcing FactLedger verification', async () => {
    const longClaim =
      'Tu mediana de muertes totales está en 5.5 frente a tu meta personal de 5 en las últimas 12 partidas comparables de SoloQ, lo que frena tu escalado de LP especialmente cuando no asegurás prioridad antes de objetivos mayores.';
    const longAction =
      'Antes de cada objetivo mayor (dragón, larvas o heraldo), hacé un recall limpio con 60 segundos de margen para llegar con vida completa y componentes comprados, evitando peleas 1v1 aisladas sin tu transformación.';
    const analystOutput = JSON.stringify({
      assertions: [
        { claim: 'Muertes mediana 5.5 vs meta 5.', metric: 'deaths', value: 5.5, matchKey: null, knowledgeId: 'mistake_no_form_duel', action: 'No pelees 1v1 pre-forma.' },
      ],
    });
    const reviewerArrayOutput = JSON.stringify([
      { claim: longClaim, metric: 'deaths', value: 5.5, matchKey: null, knowledgeId: 'mistake_no_form_duel', action: longAction },
      { claim: 'Valor falso 88 muertes.', metric: 'deaths', value: 88, matchKey: null, knowledgeId: null, action: 'Descartado por FactLedger.' },
    ]);

    const res = await runCoachChatTurn({
      mode: 'WEEKLY_REVIEW',
      question: '¿Qué corrijo?',
      matches,
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      knowledgeEntries: SAMPLE_KB,
      aiAdapter: makeFakeAi([analystOutput, reviewerArrayOutput]),
    });

    expect(res.source).toBe('GEMINI');
    expect(res.pipelineStages.reviewerApplied).toBe(true);
    expect(res.pipelineStages.droppedByVerifier).toBe(1);
    expect(res.assertions).toHaveLength(1);
    expect(res.assertions[0]?.metric).toBe('deaths');
    expect(res.assertions[0]?.value).toBe(5.5);
  });

  it('falls back deterministically when all AI assertions fail structured verification', async () => {
    const badAi = makeFakeAi([
      JSON.stringify({
        assertions: [
          { claim: 'Tuviste 9.7 muertes.', metric: 'deaths', value: 9.7, matchKey: null, knowledgeId: null, action: 'Algo.' },
        ],
      }),
      JSON.stringify({
        assertions: [
          { claim: 'Tuviste 9.7 muertes.', metric: 'deaths', value: 9.7, matchKey: null, knowledgeId: null, action: 'Algo.' },
        ],
      }),
    ]);

    const res = await runCoachChatTurn({
      mode: 'WEEKLY_REVIEW',
      question: '¿Qué estoy haciendo mal?',
      matches,
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      knowledgeEntries: SAMPLE_KB,
      aiAdapter: badAi,
    });

    expect(res.source).toBe('DETERMINISTIC_FALLBACK');
    expect(res.fallbackReason).toBe('ANTI_HALLUCINATION_GUARD');
    expect(res.answer).not.toContain('9.7');
    expect(res.assertions.length).toBeGreaterThan(0);
    expect(res.assertions.length).toBeLessThanOrEqual(3);
  });

  it('explicitly states when there is not enough data for a matchup question', async () => {
    const res = await runCoachChatTurn({
      mode: 'PRE_MATCH_MATCHUP',
      question: '¿Cómo jugar contra Shaco?',
      enemyJunglerQuery: 'Shaco',
      matches: [makeMatch(1001, 4)],
      diagnosis: SAMPLE_DIAG,
      memory: defaultCoachMemory(),
      otpComparison: null,
      knowledgeEntries: SAMPLE_KB,
      aiAdapter: makeFakeAi(['{}']),
    });

    expect(res.answer.toLowerCase()).toContain('no hay datos');
    expect(res.toolsUsed).toContain('queryMatchupStats');
  });

  it('never leaks Riot IDs or puuid into the prompt sent to AI', async () => {
    let capturedPrompt = '';
    const spyAi: AiProviderAdapter = {
      ...makeFakeAi([]),
      generateText: async (opts) => {
        capturedPrompt += `${opts.systemInstruction ?? ''}\n${opts.prompt}`;
        return {
          text: JSON.stringify({
            assertions: [
              { claim: 'En LA2_1001 tuviste 4 muertes.', metric: 'deaths', value: 4, matchKey: 'LA2_1001', knowledgeId: 'mu_leesin_64', action: 'Empezá lado opuesto.' },
            ],
          }),
          modelUsed: 'spy',
        };
      },
    };

    await runCoachChatTurn({
      mode: 'PRE_MATCH_MATCHUP',
      question: '¿Cómo jugar vs Lee Sin?',
      enemyJunglerQuery: 'Lee Sin',
      matches: [makeMatch(1001, 4)],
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
      knowledgeEntries: SAMPLE_KB,
      aiAdapter: spyAi,
    });

    expect(capturedPrompt).not.toContain('BULLAK#MyM');
    expect(capturedPrompt).not.toContain('puuid-secret-12345');
  });
});
