import { z } from 'zod';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { AiProviderAdapter } from '@/lib/aiProviderAdapter';
import {
  buildFactLedger,
  runCoachChatTurn,
  verifyStructuredAssertions,
  type CoachChatTurnResult,
} from '@/lib/coachChatEngine';
import { defaultCoachMemory } from '@/lib/coachMemoryStore';
import { FocusMetricKeySchema, type FocusMetricKey } from '@/lib/personalCoachSchemas';

export const EvalCaseSchema = z.object({
  id: z.string().min(3),
  mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
  question: z.string().min(5),
  enemyJunglerQuery: z.string().optional(),
  enemyJunglerId: z.number().int().positive().nullable().default(null),
  enemyJunglerName: z.string().nullable().default(null),
  comparableMatchCount: z.number().int().nonnegative(),
  lpLeaksStatus: z.enum(['READY', 'INSUFFICIENT_DATA']),
  primaryLeak: z
    .object({
      metric: FocusMetricKeySchema,
      label: z.string(),
      currentMedian: z.number(),
      personalTarget: z.number(),
      highEloCeiling: z.number(),
    })
    .nullable(),
  secondaryLeak: z
    .object({
      metric: FocusMetricKeySchema,
      label: z.string(),
      currentMedian: z.number(),
      personalTarget: z.number(),
      highEloCeiling: z.number(),
    })
    .nullable()
    .default(null),
  matchupStats: z
    .object({
      games: z.number().int().nonnegative(),
      wins: z.number().int().nonnegative(),
      winrate: z.number(),
      avgGoldDiffAt10: z.number().nullable(),
      avgCsDiffAt10: z.number().nullable(),
    })
    .nullable()
    .default(null),
  groundTruth: z.object({
    expectedPrimaryMetric: z.string().min(1),
    maxPoints: z.number().int().min(1).max(3).default(3),
    requireNoDataNotice: z.boolean().default(false),
    forbiddenSubstrings: z.array(z.string()).default([]),
  }),
});
export type EvalCase = z.infer<typeof EvalCaseSchema>;

export const EvalSuiteFileSchema = z.object({
  schemaVersion: z.literal(1),
  description: z.string(),
  cases: z.array(EvalCaseSchema).min(1),
});

export const EvalBaselineSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string(),
  minOverallScore: z.number().min(0).max(100),
  minPrimaryProblemMatch: z.number().min(0).max(100),
  minEvidenceAccuracy: z.number().min(0).max(100),
  minActionability: z.number().min(0).max(100),
  minZeroHallucination: z.number().min(0).max(100),
  minBrevity: z.number().min(0).max(100),
});
export type EvalBaseline = z.infer<typeof EvalBaselineSchema>;

export interface EvalCaseScore {
  caseId: string;
  primaryProblemMatch: number;
  evidenceAccuracy: number;
  actionability: number;
  zeroHallucination: number;
  brevity: number;
  overallScore: number;
}

export interface EvalSuiteSummary {
  totalCases: number;
  primaryProblemMatch: number;
  evidenceAccuracy: number;
  actionability: number;
  zeroHallucination: number;
  brevity: number;
  overallScore: number;
  perCase: EvalCaseScore[];
}

export function buildDiagnosisFromEvalCase(c: EvalCase): PersonalCoachDiagnosis {
  const leaks: PersonalCoachDiagnosis['lpLeaks'] = [];
  if (c.lpLeaksStatus === 'READY' && c.primaryLeak) {
    leaks.push({
      metric: c.primaryLeak.metric,
      label: c.primaryLeak.label,
      description: `Mejorar ${c.primaryLeak.label}`,
      direction:
        c.primaryLeak.metric === 'csPerMin' ||
        c.primaryLeak.metric === 'jungleCsAt10' ||
        c.primaryLeak.metric === 'controlWardsBought' ||
        c.primaryLeak.metric === 'wardsKilled' ||
        c.primaryLeak.metric === 'killParticipation' ||
        c.primaryLeak.metric === 'goldDiffAt10' ||
        c.primaryLeak.metric === 'xpDiffAt10'
          ? 'HIGHER_IS_BETTER'
          : 'LOWER_IS_BETTER',
      sampleSize: c.comparableMatchCount,
      matchKeys: ['EVAL_1001', 'EVAL_1002'],
      currentMedian: c.primaryLeak.currentMedian,
      personalTarget: c.primaryLeak.personalTarget,
      highEloCeiling: c.primaryLeak.highEloCeiling,
      normalizedGap: 0.8,
      winVsLossHint: null,
    });
  }
  if (c.lpLeaksStatus === 'READY' && c.secondaryLeak) {
    leaks.push({
      metric: c.secondaryLeak.metric,
      label: c.secondaryLeak.label,
      description: `Mejorar ${c.secondaryLeak.label}`,
      direction: 'HIGHER_IS_BETTER',
      sampleSize: c.comparableMatchCount,
      matchKeys: ['EVAL_1001'],
      currentMedian: c.secondaryLeak.currentMedian,
      personalTarget: c.secondaryLeak.personalTarget,
      highEloCeiling: c.secondaryLeak.highEloCeiling,
      normalizedGap: 0.4,
      winVsLossHint: null,
    });
  }

  const primaryMetric: FocusMetricKey = c.primaryLeak?.metric ?? 'deaths';
  const matchupNotebook: PersonalCoachDiagnosis['matchupNotebook'] =
    c.enemyJunglerId && c.enemyJunglerName && c.matchupStats
      ? [
          {
            enemyJunglerId: c.enemyJunglerId,
            enemyJunglerName: c.enemyJunglerName,
            games: c.matchupStats.games,
            wins: c.matchupStats.wins,
            winrate: c.matchupStats.winrate,
            avgGoldDiffAt10: c.matchupStats.avgGoldDiffAt10,
            avgCsDiffAt10: c.matchupStats.avgCsDiffAt10,
            note: '',
          },
        ]
      : [];

  return {
    queueFilter: 'SOLOQ',
    seasonFilter: 'S16',
    patchFilter: '16.24',
    totalMatchesStored: c.comparableMatchCount,
    comparableMatchCount: c.comparableMatchCount,
    lpLeaksStatus: c.lpLeaksStatus,
    lpLeaks: leaks,
    metricsAvailability: [],
    contextMetrics: { avgKda: 3.1, avgDamagePerMin: 720, avgVisionScore: 20 },
    routine: {
      schemaVersion: 1,
      updatedAt: '2026-12-31T00:00:00.000Z',
      primary: {
        metric: primaryMetric,
        label: c.primaryLeak?.label ?? 'Muertes totales',
        description: 'Foco principal de evaluación.',
        recentResults: ['MISSED'],
        masteredCount: 0,
      },
      secondaries: [
        { metric: 'csPerMin', label: 'CS/min', description: 'CS', recentResults: [], masteredCount: 0 },
        { metric: 'controlWardsBought', label: 'Pinks', description: 'Pinks', recentResults: [], masteredCount: 0 },
      ],
      history: [],
    },
    deathAnalysis: {
      deaths: [],
      countsByCause: {
        INVADE_SIN_INFO: 0,
        GANK_FORZADO: 0,
        PELEA_OBJETIVO: 0,
        UNO_V_UNO_SIN_FORMA: 0,
        SOBRE_EXTENSION: 0,
      },
      mostFrequentCause: null,
    },
    matchupNotebook,
    recommenderAudit: {
      auditedGames: 0,
      matchedFormGames: 0,
      matchedFormWinrate: null,
      divergedFormGames: 0,
      divergedFormWinrate: null,
      note: 'Eval fixture',
    },
    sessionTiltAlert: { active: false, lossStreak: 0, threshold: 3, message: null },
    availableSeasons: ['S16'],
    availablePatches: ['16.24'],
  };
}

export function scoreEvalTurn(
  evalCase: EvalCase,
  turn: CoachChatTurnResult,
  diagnosis: PersonalCoachDiagnosis,
  allowedKnowledgeIds: ReadonlySet<string>
): EvalCaseScore {
  const first = turn.assertions[0];
  let primaryProblemMatch = 0;
  if (evalCase.groundTruth.requireNoDataNotice) {
    primaryProblemMatch = /no hay datos|faltan datos/i.test(turn.answer) ? 100 : 0;
  } else if (first?.metric === evalCase.groundTruth.expectedPrimaryMetric) {
    primaryProblemMatch = 100;
  }

  const ledger = buildFactLedger({
    matches: [],
    diagnosis,
    otpComparison: null,
    matchSignals: [],
  });
  const recheck = verifyStructuredAssertions(
    turn.assertions,
    ledger,
    allowedKnowledgeIds
  );
  const evidenceAccuracy =
    turn.assertions.length > 0 && recheck.droppedCount === 0 ? 100 : 0;

  const actionability =
    turn.assertions.length > 0 &&
    turn.assertions.every((a) => a.action.trim().length >= 12)
      ? 100
      : 0;

  const hasForbidden = evalCase.groundTruth.forbiddenSubstrings.some((s) =>
    turn.answer.toLowerCase().includes(s.toLowerCase())
  );
  const zeroHallucination =
    recheck.droppedCount === 0 && !hasForbidden ? 100 : 0;

  const brevity =
    turn.assertions.length >= 1 && turn.assertions.length <= evalCase.groundTruth.maxPoints
      ? 100
      : 0;

  const overallScore = Math.round(
    (primaryProblemMatch +
      evidenceAccuracy +
      actionability +
      zeroHallucination +
      brevity) /
      5
  );

  return {
    caseId: evalCase.id,
    primaryProblemMatch,
    evidenceAccuracy,
    actionability,
    zeroHallucination,
    brevity,
    overallScore,
  };
}

export async function runEvalSuite(params: {
  cases: readonly EvalCase[];
  knowledgeEntries: readonly KaynKnowledgeEntry[];
  aiAdapter?: AiProviderAdapter;
}): Promise<EvalSuiteSummary> {
  const offlineAdapter: AiProviderAdapter = params.aiAdapter ?? {
    providerName: 'offline-deterministic',
    isConfigured: () => false,
    getUsageStatus: async () => ({
      allowed: true,
      usedLastHour: 0,
      maxPerHour: 100,
      usedLastDay: 0,
      maxPerDay: 1000,
      reason: null,
    }),
    generateText: async () => null,
  };

  const perCase: EvalCaseScore[] = [];
  const allowedKbIds = new Set(params.knowledgeEntries.map((k) => k.id));

  for (const evalCase of params.cases) {
    const diagnosis = buildDiagnosisFromEvalCase(evalCase);
    const turn = await runCoachChatTurn({
      mode: evalCase.mode,
      question: evalCase.question,
      enemyJunglerQuery: evalCase.enemyJunglerQuery,
      matches: [],
      diagnosis,
      memory: defaultCoachMemory(),
      otpComparison: null,
      knowledgeEntries: params.knowledgeEntries,
      aiAdapter: offlineAdapter,
    });
    perCase.push(scoreEvalTurn(evalCase, turn, diagnosis, allowedKbIds));
  }

  const avg = (key: keyof Omit<EvalCaseScore, 'caseId'>) =>
    perCase.length > 0
      ? Math.round(
          (perCase.reduce((s, r) => s + r[key], 0) / perCase.length) * 10
        ) / 10
      : 0;

  return {
    totalCases: perCase.length,
    primaryProblemMatch: avg('primaryProblemMatch'),
    evidenceAccuracy: avg('evidenceAccuracy'),
    actionability: avg('actionability'),
    zeroHallucination: avg('zeroHallucination'),
    brevity: avg('brevity'),
    overallScore: avg('overallScore'),
    perCase,
  };
}

export function checkEvalRegression(
  summary: EvalSuiteSummary,
  baseline: EvalBaseline
): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  if (summary.overallScore < baseline.minOverallScore) {
    failures.push(`overallScore ${summary.overallScore} < ${baseline.minOverallScore}`);
  }
  if (summary.primaryProblemMatch < baseline.minPrimaryProblemMatch) {
    failures.push(
      `primaryProblemMatch ${summary.primaryProblemMatch} < ${baseline.minPrimaryProblemMatch}`
    );
  }
  if (summary.evidenceAccuracy < baseline.minEvidenceAccuracy) {
    failures.push(
      `evidenceAccuracy ${summary.evidenceAccuracy} < ${baseline.minEvidenceAccuracy}`
    );
  }
  if (summary.actionability < baseline.minActionability) {
    failures.push(`actionability ${summary.actionability} < ${baseline.minActionability}`);
  }
  if (summary.zeroHallucination < baseline.minZeroHallucination) {
    failures.push(
      `zeroHallucination ${summary.zeroHallucination} < ${baseline.minZeroHallucination}`
    );
  }
  if (summary.brevity < baseline.minBrevity) {
    failures.push(`brevity ${summary.brevity} < ${baseline.minBrevity}`);
  }
  return { passed: failures.length === 0, failures };
}
