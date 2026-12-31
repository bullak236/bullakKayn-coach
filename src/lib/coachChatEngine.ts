import { z } from 'zod';
import type { OtpComparisonResult } from '@/engine/otpComparisonEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { AiProviderAdapter } from '@/lib/aiProviderAdapter';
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

const AiChatOutputSchema = z.object({
  answer: z.string().min(1),
  citations: z.array(z.string()).default([]),
  suggestedRecommendation: z
    .object({
      text: z.string().min(1),
      targetMetric: FocusMetricKeySchema.nullable().default(null),
    })
    .nullable()
    .optional(),
});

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
  suggestedRecommendation: {
    text: string;
    targetMetric: FocusMetricKey | null;
    baselineMedian: number | null;
  } | null;
}

function collectAllowedNumbers(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(String(value));
    out.add(String(Math.round(value)));
    out.add(String(Math.abs(value)));
    out.add(String(Math.abs(Math.round(value))));
  } else if (typeof value === 'string') {
    const inStr = value.match(/\d+(?:[.,]\d+)?/g) ?? [];
    for (const tok of inStr) out.add(tok.replace(',', '.'));
  } else if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
  } else if (value && typeof value === 'object') {
    for (const val of Object.values(value)) collectAllowedNumbers(val, out);
  }
  return out;
}

function collectAllowedMatchKeys(
  matches: readonly NormalizedPersonalMatch[],
  diagnosis: PersonalCoachDiagnosis
): Set<string> {
  const keys = new Set<string>();
  for (const m of matches) keys.add(m.matchKey);
  for (const l of diagnosis.lpLeaks) {
    for (const k of l.matchKeys) keys.add(k);
  }
  for (const d of diagnosis.deathAnalysis.deaths) keys.add(d.matchKey);
  return keys;
}

function hasHallucinatedNumbersOrCitations(
  answer: string,
  citations: readonly string[],
  allowedNumbers: ReadonlySet<string>,
  allowedMatchKeys: ReadonlySet<string>
): boolean {
  // Check citations
  for (const c of citations) {
    if (!allowedMatchKeys.has(c)) return true;
  }
  // Check inline matchKey tokens in text
  const inlineKeys = answer.match(/\b[A-Z]{2,4}\d?_\d{4,}\b/g) ?? [];
  for (const key of inlineKeys) {
    if (!allowedMatchKeys.has(key)) return true;
  }
  // Remove matchKeys before checking standalone numeric tokens
  const scrubbed = answer.replace(/\b[A-Z]{2,4}\d?_\d{4,}\b/g, ' ');
  const tokens = scrubbed.match(/\d+(?:[.,]\d+)?/g) ?? [];
  for (const raw of tokens) {
    const norm = raw.replace(',', '.');
    if (['1', '2', '3', '4', '5'].includes(norm)) continue;
    if (!allowedNumbers.has(norm) && !allowedNumbers.has(String(Math.round(Number(norm))))) {
      return true;
    }
  }
  return false;
}

function buildDeterministicTurn(params: {
  mode: CoachChatMode;
  enemyJunglerQuery?: string;
  diagnosis: PersonalCoachDiagnosis;
  matches: readonly NormalizedPersonalMatch[];
  toolsUsed: string[];
  reason: CoachChatTurnResult['fallbackReason'];
}): CoachChatTurnResult {
  const topLeak = params.diagnosis.lpLeaks[0];
  const recentKeys = params.matches.slice(0, 3).map((m) => m.matchKey);

  if (params.mode === 'PRE_MATCH_MATCHUP' && params.enemyJunglerQuery) {
    const hit = params.diagnosis.matchupNotebook.find((r) =>
      r.enemyJunglerName.toLowerCase().includes(params.enemyJunglerQuery!.toLowerCase())
    );
    if (!hit) {
      return {
        source: 'DETERMINISTIC_FALLBACK',
        verified: true,
        fallbackReason: 'NO_DATA',
        answer: `No hay datos registrados todavía contra ${params.enemyJunglerQuery}. Jugá la partida cuidando tus primeros 10 minutos y dejá tu nota en Coach Personal.`,
        citations: [],
        toolsUsed: params.toolsUsed,
        suggestedRecommendation: null,
      };
    }
    return {
      source: 'DETERMINISTIC_FALLBACK',
      verified: true,
      fallbackReason: params.reason,
      answer: `Contra ${hit.enemyJunglerName} tenés ${hit.games} partidas (${hit.wins}W, ${hit.winrate}% WR). Dif. oro @10: ${hit.avgGoldDiffAt10 ?? 'no disponible'}. Dif. CS @10: ${hit.avgCsDiffAt10 ?? 'no disponible'}.`,
      citations: recentKeys,
      toolsUsed: params.toolsUsed,
      suggestedRecommendation: null,
    };
  }

  if (params.diagnosis.lpLeaksStatus === 'INSUFFICIENT_DATA' || !topLeak) {
    return {
      source: 'DETERMINISTIC_FALLBACK',
      verified: true,
      fallbackReason: params.reason,
      answer: `Con ${params.diagnosis.comparableMatchCount} partidas comparables todavía faltan datos para diagnosticar fugas (mínimo 10). Tu foco activo es: ${params.diagnosis.routine.primary.label}.`,
      citations: recentKeys,
      toolsUsed: params.toolsUsed,
      suggestedRecommendation: null,
    };
  }

  return {
    source: 'DETERMINISTIC_FALLBACK',
    verified: true,
    fallbackReason: params.reason,
    answer: `Tu fuga #1 es "${topLeak.label}" (mediana ${topLeak.currentMedian} → meta personal ${topLeak.personalTarget}, techo ${topLeak.highEloCeiling} en ${topLeak.sampleSize} partidas). Foco activo: ${params.diagnosis.routine.primary.label}.`,
    citations: topLeak.matchKeys.slice(0, 4),
    toolsUsed: params.toolsUsed,
    suggestedRecommendation: {
      text: `Bajar/mejorar ${topLeak.label} desde ${topLeak.currentMedian} hacia ${topLeak.personalTarget}.`,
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
  aiAdapter: AiProviderAdapter;
}): Promise<CoachChatTurnResult> {
  const { toolsUsed, payload } = selectToolsForTurn({
    mode: params.mode,
    question: params.question,
    enemyJunglerQuery: params.enemyJunglerQuery,
    matches: params.matches,
    diagnosis: params.diagnosis,
    memory: params.memory,
    otpComparison: params.otpComparison,
  });

  // Explicit no-data short-circuit for missing matchup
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
      toolsUsed,
      reason: 'NO_AI_KEY',
    });
  }

  const allowedNumbers = collectAllowedNumbers(payload);
  const allowedMatchKeys = collectAllowedMatchKeys(params.matches, params.diagnosis);

  const systemInstruction = [
    'Sos un coach Challenger de Kayn en español rioplatense.',
    'Respondé SOLO en JSON: {"answer": string, "citations": string[], "suggestedRecommendation": {"text": string, "targetMetric": string|null} | null}.',
    'REGLA INQUEBRANTABLE: NO inventes ningún número ni matchKey que no esté en los datos de herramientas. Si falta un dato, decilo explícitamente.',
  ].join(' ');

  const prompt = [
    `Modo: ${params.mode}`,
    `Pregunta: ${params.question}`,
    `Datos verificados de herramientas:\n${JSON.stringify(payload)}`,
  ].join('\n');

  const generated = await params.aiAdapter.generateText({
    systemInstruction,
    prompt,
    jsonMode: true,
    timeoutMs: 12_000,
    maxOutputTokens: 700,
  });

  if (!generated) {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      toolsUsed,
      reason: 'QUOTA_OR_ERROR',
    });
  }

  try {
    const parsed = AiChatOutputSchema.parse(JSON.parse(generated.text));
    if (
      hasHallucinatedNumbersOrCitations(
        parsed.answer,
        parsed.citations,
        allowedNumbers,
        allowedMatchKeys
      )
    ) {
      return buildDeterministicTurn({
        mode: params.mode,
        enemyJunglerQuery: params.enemyJunglerQuery,
        diagnosis: params.diagnosis,
        matches: params.matches,
        toolsUsed,
        reason: 'ANTI_HALLUCINATION_GUARD',
      });
    }

    const rec = parsed.suggestedRecommendation;
    const baseline =
      rec?.targetMetric
        ? (params.diagnosis.lpLeaks.find((l) => l.metric === rec.targetMetric)
            ?.currentMedian ?? null)
        : null;

    return {
      source: 'GEMINI',
      verified: true,
      fallbackReason: null,
      answer: parsed.answer,
      citations: parsed.citations,
      toolsUsed,
      suggestedRecommendation: rec
        ? {
            text: rec.text,
            targetMetric: rec.targetMetric ?? null,
            baselineMedian: baseline,
          }
        : null,
    };
  } catch {
    return buildDeterministicTurn({
      mode: params.mode,
      enemyJunglerQuery: params.enemyJunglerQuery,
      diagnosis: params.diagnosis,
      matches: params.matches,
      toolsUsed,
      reason: 'ANTI_HALLUCINATION_GUARD',
    });
  }
}
