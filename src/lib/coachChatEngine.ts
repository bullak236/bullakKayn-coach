import { z } from 'zod';
import {
  retrieveRelevantKnowledge,
  type KaynKnowledgeEntry,
} from '@/engine/kaynKnowledgeBase';
import type { MatchSignalsReport } from '@/engine/matchSignalsEngine';
import type { OtpComparisonResult } from '@/engine/otpComparisonEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { AiModelTier, AiProviderAdapter } from '@/lib/aiProviderAdapter';
import {
  selectToolsForTurn,
  type CoachChatMode,
} from '@/lib/coachChatTools';
import type { CoachMemoryFile } from '@/lib/coachMemoryStore';
import {
  FocusMetricKeySchema,
  type FocusMetricKey,
  type NormalizedPersonalMatch,
} from '@/lib/personalCoachSchemas';

export const StructuredAssertionSchema = z.object({
  claim: z.string().trim().min(5).max(400),
  metric: z.string().trim().min(1).max(60),
  value: z.union([z.number(), z.string(), z.null()]),
  matchKey: z.string().trim().nullable().default(null),
  knowledgeId: z.string().trim().nullable().default(null),
  action: z.string().trim().min(4).max(400),
});
export type StructuredAssertion = z.infer<typeof StructuredAssertionSchema>;

const StageOutputSchema = z.object({
  assertions: z.array(StructuredAssertionSchema).min(1).max(6),
  suggestedRecommendation: z
    .object({
      text: z.string().min(1),
      targetMetric: FocusMetricKeySchema.nullable().default(null),
    })
    .nullable()
    .optional(),
});

function parseStageAssertions(rawText: string): {
  assertions: StructuredAssertion[];
  suggestedRecommendation?: z.infer<typeof StageOutputSchema>['suggestedRecommendation'];
} {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const json: unknown = JSON.parse(cleaned);
  if (Array.isArray(json)) {
    return {
      assertions: z.array(StructuredAssertionSchema).min(1).max(6).parse(json),
    };
  }
  const parsed = StageOutputSchema.parse(json);
  return {
    assertions: parsed.assertions,
    suggestedRecommendation: parsed.suggestedRecommendation,
  };
}

export interface VerifiedAssertion extends StructuredAssertion {
  verified: true;
  knowledgeTitle: string | null;
  knowledgeVerifiedByUser: boolean | null;
}

export interface FactLedger {
  /** Exact aggregate facts keyed by metric name (matchKey === null) */
  aggregate: Map<string, Set<string>>;
  /** Exact per-match facts keyed by `${matchKey}::${metric}` */
  perMatch: Map<string, Set<string>>;
  /** Valid match keys present in scope */
  matchKeys: Set<string>;
}

export interface CoachChatTurnResult {
  source: 'GEMINI' | 'DETERMINISTIC_FALLBACK';
  verified: boolean;
  fallbackReason:
    | 'NO_AI_KEY'
    | 'QUOTA_OR_ERROR'
    | 'ANTI_HALLUCINATION_GUARD'
    | 'NO_DATA'
    | null;
  answer: string;
  citations: string[];
  toolsUsed: string[];
  assertions: VerifiedAssertion[];
  knowledgeUsed: Array<{
    id: string;
    title: string;
    verifiedByUser: boolean;
  }>;
  pipelineStages: {
    analystModel: string | null;
    reviewerApplied: boolean;
    droppedByVerifier: number;
  };
  suggestedRecommendation: {
    text: string;
    targetMetric: FocusMetricKey | null;
    baselineMedian: number | null;
  } | null;
}

function normVal(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    return String(Math.round(v * 100) / 100);
  }
  const trimmed = v.trim();
  if (!trimmed) return null;
  const numeric = Number(trimmed.replace(',', '.'));
  if (Number.isFinite(numeric)) return String(Math.round(numeric * 100) / 100);
  return trimmed.toLowerCase();
}

function addFact(map: Map<string, Set<string>>, key: string, raw: number | string | null | undefined) {
  const n = normVal(raw);
  if (n === null) return;
  let set = map.get(key);
  if (!set) {
    set = new Set<string>();
    map.set(key, set);
  }
  set.add(n);
}

/**
 * Builds an exact metric + matchKey fact ledger so cross-metric swaps,
 * cross-match swaps and small fabricated integers (1..5) cannot slip through.
 */
export function buildFactLedger(params: {
  matches: readonly NormalizedPersonalMatch[];
  diagnosis: PersonalCoachDiagnosis;
  otpComparison: OtpComparisonResult | null;
  matchSignals: readonly MatchSignalsReport[];
}): FactLedger {
  const aggregate = new Map<string, Set<string>>();
  const perMatch = new Map<string, Set<string>>();
  const matchKeys = new Set<string>();

  addFact(aggregate, 'comparableMatchCount', params.diagnosis.comparableMatchCount);
  addFact(aggregate, 'totalMatchesStored', params.diagnosis.totalMatchesStored);
  addFact(aggregate, 'lossStreak', params.diagnosis.sessionTiltAlert.lossStreak);

  if (params.diagnosis.contextMetrics.avgKda !== null) {
    addFact(aggregate, 'avgKda', params.diagnosis.contextMetrics.avgKda);
  }
  if (params.diagnosis.contextMetrics.avgDamagePerMin !== null) {
    addFact(aggregate, 'avgDamagePerMin', params.diagnosis.contextMetrics.avgDamagePerMin);
  }

  for (const leak of params.diagnosis.lpLeaks) {
    addFact(aggregate, leak.metric, leak.currentMedian);
    addFact(aggregate, `${leak.metric}_target`, leak.personalTarget);
    addFact(aggregate, `${leak.metric}_ceiling`, leak.highEloCeiling);
    addFact(aggregate, `${leak.metric}_sampleSize`, leak.sampleSize);
    for (const mk of leak.matchKeys) matchKeys.add(mk);
  }

  for (const [cause, count] of Object.entries(params.diagnosis.deathAnalysis.countsByCause)) {
    addFact(aggregate, `deathCause_${cause}`, count);
  }

  for (const row of params.diagnosis.matchupNotebook) {
    addFact(aggregate, 'matchup_games', row.games);
    addFact(aggregate, 'matchup_wins', row.wins);
    addFact(aggregate, 'matchup_winrate', row.winrate);
    addFact(aggregate, `matchup_${row.enemyJunglerName.toLowerCase()}_games`, row.games);
    addFact(aggregate, `matchup_${row.enemyJunglerName.toLowerCase()}_winrate`, row.winrate);
    if (row.avgGoldDiffAt10 !== null) {
      addFact(aggregate, 'matchup_avgGoldDiffAt10', row.avgGoldDiffAt10);
      addFact(aggregate, `matchup_${row.enemyJunglerName.toLowerCase()}_goldDiffAt10`, row.avgGoldDiffAt10);
    }
    if (row.avgCsDiffAt10 !== null) {
      addFact(aggregate, 'matchup_avgCsDiffAt10', row.avgCsDiffAt10);
    }
  }

  if (params.otpComparison) {
    addFact(aggregate, 'otp_mySampleSize', params.otpComparison.mySampleSize);
    addFact(aggregate, 'otp_sampleSize', params.otpComparison.otpSampleSize);
    for (const m of params.otpComparison.metrics) {
      if (m.mine !== null) addFact(aggregate, `otp_${m.key}_mine`, m.mine);
      if (m.otp !== null) addFact(aggregate, `otp_${m.key}_otp`, m.otp);
      if (m.delta !== null) addFact(aggregate, `otp_${m.key}_delta`, m.delta);
    }
  }

  for (const m of params.matches) {
    matchKeys.add(m.matchKey);
    const durMin = Math.round((m.gameDurationSec / 60) * 10) / 10;
    addFact(perMatch, `${m.matchKey}::kills`, m.stats.kills);
    addFact(perMatch, `${m.matchKey}::deaths`, m.stats.deaths);
    addFact(perMatch, `${m.matchKey}::assists`, m.stats.assists);
    addFact(perMatch, `${m.matchKey}::totalCs`, m.stats.totalCs);
    addFact(perMatch, `${m.matchKey}::durationMin`, durMin);
    if (m.stats.totalCs !== null && durMin > 0) {
      addFact(perMatch, `${m.matchKey}::csPerMin`, Math.round((m.stats.totalCs / durMin) * 100) / 100);
    }
    addFact(perMatch, `${m.matchKey}::controlWardsBought`, m.stats.controlWardsBought);
    addFact(perMatch, `${m.matchKey}::wardsKilled`, m.stats.wardsKilled);
  }

  for (const sig of params.matchSignals) {
    matchKeys.add(sig.matchKey);
    addFact(perMatch, `${sig.matchKey}::firstClearCsAt4`, sig.firstClearEfficiency.jungleCsAt4);
    addFact(perMatch, `${sig.matchKey}::firstClearLevelAt4`, sig.firstClearEfficiency.levelAt4);
    addFact(
      perMatch,
      `${sig.matchKey}::deathsWithLossAfter`,
      sig.deaths.filter((d) => d.lostAfterDeath.length > 0).length
    );
    addFact(perMatch, `${sig.matchKey}::earlyLaneKills`, sig.gankConversion.earlyLaneKills);
    addFact(perMatch, `${sig.matchKey}::earlyLaneDeaths`, sig.gankConversion.earlyLaneDeaths);
    addFact(perMatch, `${sig.matchKey}::objectivePrepRate`, sig.objectivePreparation.preparedRate);
  }

  return { aggregate, perMatch, matchKeys };
}

/**
 * Deterministic verifier: checks EVERY assertion against the exact metric +
 * matchKey slot in `FactLedger` and confirms `knowledgeId` was actually retrieved.
 * Numbers 1..5 are NOT exempt.
 */
export function verifyStructuredAssertions(
  assertions: readonly StructuredAssertion[],
  ledger: FactLedger,
  allowedKnowledgeIds: ReadonlySet<string>,
  knowledgeMap?: ReadonlyMap<string, KaynKnowledgeEntry>
): {
  verified: VerifiedAssertion[];
  droppedCount: number;
  reasons: string[];
} {
  const verified: VerifiedAssertion[] = [];
  const reasons: string[] = [];

  for (const a of assertions) {
    if (a.knowledgeId !== null && a.knowledgeId !== '') {
      if (!allowedKnowledgeIds.has(a.knowledgeId)) {
        reasons.push(`knowledgeId no autorizado: ${a.knowledgeId}`);
        continue;
      }
    }

    if (a.matchKey !== null && a.matchKey !== '') {
      if (!ledger.matchKeys.has(a.matchKey)) {
        reasons.push(`matchKey inexistente: ${a.matchKey}`);
        continue;
      }
      if (a.value !== null && a.value !== undefined) {
        const expected = ledger.perMatch.get(`${a.matchKey}::${a.metric}`);
        const got = normVal(a.value);
        if (!expected || got === null || !expected.has(got)) {
          reasons.push(
            `Valor ${String(a.value)} no coincide con ${a.metric} en ${a.matchKey}`
          );
          continue;
        }
      }
    } else if (a.value !== null && a.value !== undefined) {
      const expected = ledger.aggregate.get(a.metric);
      const got = normVal(a.value);
      if (!expected || got === null || !expected.has(got)) {
        reasons.push(`Valor ${String(a.value)} no coincide con métrica agregada ${a.metric}`);
        continue;
      }
    }

    const kb = a.knowledgeId ? knowledgeMap?.get(a.knowledgeId) : undefined;
    verified.push({
      ...a,
      verified: true,
      knowledgeTitle: kb?.title ?? null,
      knowledgeVerifiedByUser: kb ? kb.verifiedByUser : null,
    });
  }

  return {
    verified: verified.slice(0, 3),
    droppedCount: assertions.length - verified.length,
    reasons,
  };
}

function formatAssertionsAsAnswer(assertions: readonly VerifiedAssertion[]): string {
  return assertions
    .slice(0, 3)
    .map((a, idx) => `${idx + 1}. ${a.claim} Acción: ${a.action}`)
    .join('\n');
}

function buildDeterministicTurn(params: {
  mode: CoachChatMode;
  enemyJunglerQuery?: string;
  diagnosis: PersonalCoachDiagnosis;
  matches: readonly NormalizedPersonalMatch[];
  knowledgeEntries: readonly KaynKnowledgeEntry[];
  toolsUsed: string[];
  reason: CoachChatTurnResult['fallbackReason'];
  droppedByVerifier?: number;
}): CoachChatTurnResult {
  const recentKeys = params.matches.slice(0, 3).map((m) => m.matchKey);
  const firstKb = params.knowledgeEntries[0] ?? null;

  if (params.mode === 'PRE_MATCH_MATCHUP' && params.enemyJunglerQuery) {
    const hit = params.diagnosis.matchupNotebook.find((r) =>
      r.enemyJunglerName.toLowerCase().includes(params.enemyJunglerQuery!.toLowerCase())
    );
    if (!hit) {
      const assertion: VerifiedAssertion = {
        claim: `No hay datos registrados todavía contra ${params.enemyJunglerQuery}.`,
        metric: 'matchup_games',
        value: null,
        matchKey: null,
        knowledgeId: firstKb?.id ?? null,
        action: firstKb?.actionableRule ?? 'Jugá seguro los primeros 10 minutos y anotá el matchup al terminar.',
        verified: true,
        knowledgeTitle: firstKb?.title ?? null,
        knowledgeVerifiedByUser: firstKb ? firstKb.verifiedByUser : null,
      };
      return {
        source: 'DETERMINISTIC_FALLBACK',
        verified: true,
        fallbackReason: 'NO_DATA',
        answer: formatAssertionsAsAnswer([assertion]),
        citations: [],
        toolsUsed: params.toolsUsed,
        assertions: [assertion],
        knowledgeUsed: firstKb
          ? [{ id: firstKb.id, title: firstKb.title, verifiedByUser: firstKb.verifiedByUser }]
          : [],
        pipelineStages: {
          analystModel: null,
          reviewerApplied: false,
          droppedByVerifier: params.droppedByVerifier ?? 0,
        },
        suggestedRecommendation: null,
      };
    }

    const assertion: VerifiedAssertion = {
      claim: `Contra ${hit.enemyJunglerName}: ${hit.games} partidas (${hit.wins}W, ${hit.winrate}% WR), oro @10: ${hit.avgGoldDiffAt10 ?? 'no disponible'}.`,
      metric: `matchup_${hit.enemyJunglerName.toLowerCase()}_games`,
      value: hit.games,
      matchKey: null,
      knowledgeId: firstKb?.id ?? null,
      action: firstKb?.actionableRule ?? 'Mantené tu plan de clear evitando 1v1 sin prioridad.',
      verified: true,
      knowledgeTitle: firstKb?.title ?? null,
      knowledgeVerifiedByUser: firstKb ? firstKb.verifiedByUser : null,
    };
    return {
      source: 'DETERMINISTIC_FALLBACK',
      verified: true,
      fallbackReason: params.reason,
      answer: formatAssertionsAsAnswer([assertion]),
      citations: recentKeys,
      toolsUsed: params.toolsUsed,
      assertions: [assertion],
      knowledgeUsed: firstKb
        ? [{ id: firstKb.id, title: firstKb.title, verifiedByUser: firstKb.verifiedByUser }]
        : [],
      pipelineStages: {
        analystModel: null,
        reviewerApplied: false,
        droppedByVerifier: params.droppedByVerifier ?? 0,
      },
      suggestedRecommendation: null,
    };
  }

  if (params.diagnosis.lpLeaksStatus === 'INSUFFICIENT_DATA' || params.diagnosis.lpLeaks.length === 0) {
    const assertion: VerifiedAssertion = {
      claim: `Con ${params.diagnosis.comparableMatchCount} partidas comparables todavía faltan datos para diagnosticar fugas (mínimo 10).`,
      metric: 'comparableMatchCount',
      value: params.diagnosis.comparableMatchCount,
      matchKey: null,
      knowledgeId: null,
      action: `Mantené el foco activo: ${params.diagnosis.routine.primary.label}.`,
      verified: true,
      knowledgeTitle: null,
      knowledgeVerifiedByUser: null,
    };
    return {
      source: 'DETERMINISTIC_FALLBACK',
      verified: true,
      fallbackReason: params.reason,
      answer: formatAssertionsAsAnswer([assertion]),
      citations: recentKeys,
      toolsUsed: params.toolsUsed,
      assertions: [assertion],
      knowledgeUsed: [],
      pipelineStages: {
        analystModel: null,
        reviewerApplied: false,
        droppedByVerifier: params.droppedByVerifier ?? 0,
      },
      suggestedRecommendation: null,
    };
  }

  const topLeaks = params.diagnosis.lpLeaks.slice(0, 3);
  const assertions: VerifiedAssertion[] = topLeaks.map((leak, idx) => {
    const kb = idx === 0 ? firstKb : null;
    return {
      claim: `${leak.label}: mediana ${leak.currentMedian} (meta ${leak.personalTarget}, techo ${leak.highEloCeiling} en ${leak.sampleSize} partidas).`,
      metric: leak.metric,
      value: leak.currentMedian,
      matchKey: null,
      knowledgeId: kb?.id ?? null,
      action: kb?.actionableRule ?? `Trabajá "${leak.label}" hacia ${leak.personalTarget} en tus próximas partidas.`,
      verified: true,
      knowledgeTitle: kb?.title ?? null,
      knowledgeVerifiedByUser: kb ? kb.verifiedByUser : null,
    };
  });

  const topLeak = topLeaks[0]!;
  return {
    source: 'DETERMINISTIC_FALLBACK',
    verified: true,
    fallbackReason: params.reason,
    answer: formatAssertionsAsAnswer(assertions),
    citations: topLeak.matchKeys.slice(0, 4),
    toolsUsed: params.toolsUsed,
    assertions,
    knowledgeUsed: firstKb
      ? [{ id: firstKb.id, title: firstKb.title, verifiedByUser: firstKb.verifiedByUser }]
      : [],
    pipelineStages: {
      analystModel: null,
      reviewerApplied: false,
      droppedByVerifier: params.droppedByVerifier ?? 0,
    },
    suggestedRecommendation: {
      text: `Mejorar ${topLeak.label} desde ${topLeak.currentMedian} hacia ${topLeak.personalTarget}.`,
      targetMetric: topLeak.metric,
      baselineMedian: topLeak.currentMedian,
    },
  };
}

export async function runCoachChatTurn(params: {
  mode: CoachChatMode;
  question: string;
  enemyJunglerQuery?: string;
  matches: readonly NormalizedPersonalMatch[];
  diagnosis: PersonalCoachDiagnosis;
  memory: CoachMemoryFile;
  otpComparison: OtpComparisonResult | null;
  matchSignals?: readonly MatchSignalsReport[];
  knowledgeEntries?: readonly KaynKnowledgeEntry[];
  aiAdapter: AiProviderAdapter;
}): Promise<CoachChatTurnResult> {
  const matchSignals = params.matchSignals ?? [];
  const enemyJgHit = params.enemyJunglerQuery
    ? params.diagnosis.matchupNotebook.find((r) =>
        r.enemyJunglerName.toLowerCase().includes(params.enemyJunglerQuery!.toLowerCase())
      )
    : undefined;

  const relevantKnowledge = params.knowledgeEntries
    ? retrieveRelevantKnowledge(
        params.knowledgeEntries,
        {
          enemyJunglerId: enemyJgHit?.enemyJunglerId ?? null,
          metrics: params.diagnosis.lpLeaks.slice(0, 3).map((l) => l.metric),
          mode: params.mode,
        },
        4
      )
    : [];
  const allowedKnowledgeIds = new Set(relevantKnowledge.map((k) => k.id));
  const knowledgeMap = new Map(relevantKnowledge.map((k) => [k.id, k]));

  const { toolsUsed, payload } = selectToolsForTurn({
    mode: params.mode,
    question: params.question,
    enemyJunglerQuery: params.enemyJunglerQuery,
    matches: params.matches,
    diagnosis: params.diagnosis,
    memory: params.memory,
    otpComparison: params.otpComparison,
    matchSignals,
    knowledgeEntries: relevantKnowledge,
  });

  if (
    params.mode === 'PRE_MATCH_MATCHUP' &&
    params.enemyJunglerQuery &&
    Array.isArray(payload.matchups) &&
    payload.matchups.length === 0
  ) {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      knowledgeEntries: relevantKnowledge,
      toolsUsed,
      reason: 'NO_DATA',
    });
  }

  if (!params.aiAdapter.isConfigured()) {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      knowledgeEntries: relevantKnowledge,
      toolsUsed,
      reason: 'NO_AI_KEY',
    });
  }

  const tier: AiModelTier =
    params.mode === 'PRE_MATCH_MATCHUP' ? 'FAST' : 'CAPABLE';

  const analystSystem = [
    'Sos el ANALISTA de un coach Challenger de Kayn en español rioplatense.',
    'Devolvé SOLO JSON: {"assertions": [{"claim": string, "metric": string, "value": number|string|null, "matchKey": string|null, "knowledgeId": string|null, "action": string}], "suggestedRecommendation": {"text": string, "targetMetric": string|null} | null}.',
    'Cada afirmación DEBE citar el nombre EXACTO de la métrica (ej. "deaths", "csPerMin", "comparableMatchCount") y el valor EXACTO de los datos de herramientas. Si es sobre una partida específica, incluí su matchKey exacto; si es agregada, matchKey: null.',
    'PROHIBIDO juzgar micro-mecánicas o visión del jugador desde frames de 1 minuto. PROHIBIDO inventar números o knowledgeId. Máximo 3 puntos priorizados.',
  ].join(' ');

  const analystOut = await params.aiAdapter.generateText({
    systemInstruction: analystSystem,
    prompt: [
      `Modo: ${params.mode}`,
      `Pregunta: ${params.question}`,
      `Datos verificados:\n${JSON.stringify(payload)}`,
    ].join('\n'),
    jsonMode: true,
    tier,
    timeoutMs: 18_000,
    maxOutputTokens: 2048,
  });

  if (!analystOut) {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      knowledgeEntries: relevantKnowledge,
      toolsUsed,
      reason: 'QUOTA_OR_ERROR',
    });
  }

  let candidateAssertions: StructuredAssertion[];
  let suggestedRec: z.infer<typeof StageOutputSchema>['suggestedRecommendation'];
  try {
    const parsedAnalyst = parseStageAssertions(analystOut.text);
    candidateAssertions = parsedAnalyst.assertions;
    suggestedRec = parsedAnalyst.suggestedRecommendation;
  } catch {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      knowledgeEntries: relevantKnowledge,
      toolsUsed,
      reason: 'ANTI_HALLUCINATION_GUARD',
    });
  }

  // Stage 2: Reviewer pass (only in CAPABLE tier for post-match / weekly / free coaching)
  let reviewerApplied = false;
  if (tier === 'CAPABLE') {
    const reviewerSystem = [
      'Sos el REVISOR estricto de un coach Challenger de Kayn.',
      'Recibís afirmaciones propuestas y debés devolver SOLO JSON {"assertions": [...]} con un MÁXIMO de 3 afirmaciones ordenadas de mayor a menor impacto en LP.',
      'Eliminá cualquier comentario sobre mecánicas o visión no observables en frames de 1 minuto, preservando EXACTOS los campos metric, value, matchKey y knowledgeId.',
    ].join(' ');

    const reviewerOut = await params.aiAdapter.generateText({
      systemInstruction: reviewerSystem,
      prompt: JSON.stringify({ assertions: candidateAssertions }),
      jsonMode: true,
      tier: 'CAPABLE',
      timeoutMs: 20_000,
      maxOutputTokens: 2048,
    });

    if (reviewerOut) {
      try {
        const parsedReviewer = parseStageAssertions(reviewerOut.text);
        candidateAssertions = parsedReviewer.assertions;
        reviewerApplied = true;
      } catch {
        // Keep analyst assertions for deterministic verification
      }
    }
  }

  // Stage 3: Deterministic FactLedger verification
  const ledger = buildFactLedger({
    matches: params.matches,
    diagnosis: params.diagnosis,
    otpComparison: params.otpComparison,
    matchSignals,
  });

  const verification = verifyStructuredAssertions(
    candidateAssertions,
    ledger,
    allowedKnowledgeIds,
    knowledgeMap
  );

  if (verification.verified.length === 0) {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      knowledgeEntries: relevantKnowledge,
      toolsUsed,
      reason: 'ANTI_HALLUCINATION_GUARD',
      droppedByVerifier: verification.droppedCount,
    });
  }

  const citations = Array.from(
    new Set(
      verification.verified
        .map((a) => a.matchKey)
        .filter((k): k is string => Boolean(k))
    )
  );
  const knowledgeUsed = Array.from(
    new Map(
      verification.verified
        .filter((a) => a.knowledgeId && a.knowledgeTitle)
        .map((a) => [
          a.knowledgeId!,
          {
            id: a.knowledgeId!,
            title: a.knowledgeTitle!,
            verifiedByUser: Boolean(a.knowledgeVerifiedByUser),
          },
        ])
    ).values()
  );

  const baseline =
    suggestedRec?.targetMetric
      ? (params.diagnosis.lpLeaks.find((l) => l.metric === suggestedRec.targetMetric)
          ?.currentMedian ?? null)
      : null;

  return {
    source: 'GEMINI',
    verified: true,
    fallbackReason: null,
    answer: formatAssertionsAsAnswer(verification.verified),
    citations,
    toolsUsed,
    assertions: verification.verified,
    knowledgeUsed,
    pipelineStages: {
      analystModel: analystOut.modelUsed,
      reviewerApplied,
      droppedByVerifier: verification.droppedCount,
    },
    suggestedRecommendation: suggestedRec
      ? {
          text: suggestedRec.text,
          targetMetric: suggestedRec.targetMetric ?? null,
          baselineMedian: baseline,
        }
      : null,
  };
}
