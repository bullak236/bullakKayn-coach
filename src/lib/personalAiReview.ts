import { z } from 'zod';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';

export const PersonalAiReviewResponseSchema = z.object({
  source: z.enum(['GEMINI', 'DETERMINISTIC_FALLBACK']),
  summary: z.string().min(1),
  bullets: z.array(z.string().min(1)).min(1).max(4),
});

export type PersonalAiReviewResponse = z.infer<
  typeof PersonalAiReviewResponseSchema
>;

export function buildSanitizedDiagnosisPayload(
  diag: PersonalCoachDiagnosis
) {
  return {
    queueFilter: diag.queueFilter,
    patchFilter: diag.patchFilter,
    comparableMatchCount: diag.comparableMatchCount,
    lpLeaksStatus: diag.lpLeaksStatus,
    lpLeaks: diag.lpLeaks.slice(0, 4).map((l) => ({
      label: l.label,
      currentMedian: l.currentMedian,
      personalTarget: l.personalTarget,
      highEloCeiling: l.highEloCeiling,
      normalizedGap: l.normalizedGap,
      sampleSize: l.sampleSize,
    })),
    routine: {
      primary: diag.routine.primary.label,
      secondaries: diag.routine.secondaries.map((s) => s.label),
    },
    mostFrequentDeathCause: diag.deathAnalysis.mostFrequentCause,
    deathCauseCounts: diag.deathAnalysis.countsByCause,
    recommenderAudit: {
      auditedGames: diag.recommenderAudit.auditedGames,
      matchedFormGames: diag.recommenderAudit.matchedFormGames,
      matchedFormWinrate: diag.recommenderAudit.matchedFormWinrate,
      divergedFormGames: diag.recommenderAudit.divergedFormGames,
      divergedFormWinrate: diag.recommenderAudit.divergedFormWinrate,
    },
    sessionTiltLossStreak: diag.sessionTiltAlert.lossStreak,
  };
}

function buildDeterministicReview(
  diag: PersonalCoachDiagnosis
): PersonalAiReviewResponse {
  if (diag.lpLeaksStatus === 'INSUFFICIENT_DATA') {
    return {
      source: 'DETERMINISTIC_FALLBACK',
      summary: `Todavía tenés ${diag.comparableMatchCount} partidas comparables (mínimo 10 para diagnosticar fugas de LP).`,
      bullets: [
        `Foco principal actual: ${diag.routine.primary.label}.`,
        `Focos secundarios: ${diag.routine.secondaries.map((s) => s.label).join(' y ')}.`,
        'Usá la post-partida rápida de 10 segundos y etiquetá tus muertes para sumar evidencia real.',
      ],
    };
  }

  const topLeak = diag.lpLeaks[0];
  const bullets: string[] = [];
  if (topLeak) {
    bullets.push(
      `Prioridad #1 (${topLeak.label}): mediana actual ${topLeak.currentMedian} hacia tu meta personal ${topLeak.personalTarget} (techo ${topLeak.highEloCeiling}).`
    );
  } else {
    bullets.push('Todas tus métricas evaluadas están dentro de los techos de referencia.');
  }
  bullets.push(
    `Rutina activa: principal "${diag.routine.primary.label}" y secundarios "${diag.routine.secondaries.map((s) => s.label).join('", "')}".`
  );
  if (diag.deathAnalysis.mostFrequentCause) {
    bullets.push(
      `Causa de muerte más repetida: ${diag.deathAnalysis.mostFrequentCause}. Anotalo antes del próximo clear.`
    );
  } else {
    bullets.push(
      'Etiquetá tus muertes en la pestaña Coach Personal para detectar qué patrón te está costando más LP.'
    );
  }

  return {
    source: 'DETERMINISTIC_FALLBACK',
    summary: `Diagnóstico determinístico sobre ${diag.comparableMatchCount} partidas (${diag.queueFilter}).`,
    bullets,
  };
}

function extractAllowedNumbers(obj: unknown, set = new Set<string>()): Set<string> {
  if (typeof obj === 'number' && Number.isFinite(obj)) {
    set.add(String(obj));
    set.add(String(Math.round(obj)));
    set.add(String(Math.abs(obj)));
  } else if (Array.isArray(obj)) {
    for (const item of obj) extractAllowedNumbers(item, set);
  } else if (obj && typeof obj === 'object') {
    for (const val of Object.values(obj)) extractAllowedNumbers(val, set);
  }
  return set;
}

function containsInventedNumbers(
  text: string,
  allowed: ReadonlySet<string>
): boolean {
  const matches = text.match(/\b\d+(?:[.,]\d+)?\b/g) ?? [];
  for (const raw of matches) {
    const normalized = raw.replace(',', '.');
    if (['1', '2', '3', '4', '5', '10'].includes(normalized)) continue;
    if (!allowed.has(normalized) && !allowed.has(String(Math.round(Number(normalized))))) {
      return true;
    }
  }
  return false;
}

export async function generatePersonalAiReview(
  diag: PersonalCoachDiagnosis,
  options: { apiKey?: string; requestedModel?: string; fetchFn?: typeof fetch } = {}
): Promise<PersonalAiReviewResponse> {
  const apiKey = (options.apiKey ?? getRuntimeSecret('GEMINI_API_KEY')).trim();
  const fallback = buildDeterministicReview(diag);
  if (!apiKey) return fallback;

  const sanitized = buildSanitizedDiagnosisPayload(diag);
  const allowedNumbers = extractAllowedNumbers(sanitized);
  const fetchFn = options.fetchFn ?? fetch;
  const model =
    options.requestedModel?.trim() ||
    getRuntimeSecret('GEMINI_MODEL') ||
    'gemini-3.8-flash';

  try {
    const prompt = [
      'Sos un coach de jungla de League of Legends. Respondé SOLO en JSON válido con {"summary": string, "bullets": string[3]}.',
      'Redactá en español rioplatense. NO inventes ningún número que no aparezca en el JSON de entrada.',
      JSON.stringify(sanitized),
    ].join('\n');

    const res = await fetchFn(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({ model, input: prompt }),
        signal: AbortSignal.timeout(4_500),
      }
    );

    if (!res.ok) return fallback;
    const body = (await res.json()) as { output_text?: string };
    if (!body.output_text) return fallback;

    const parsedJson = JSON.parse(body.output_text) as {
      summary?: string;
      bullets?: string[];
    };
    const combinedText = `${parsedJson.summary ?? ''} ${(parsedJson.bullets ?? []).join(' ')}`;
    if (containsInventedNumbers(combinedText, allowedNumbers)) {
      return fallback;
    }

    return PersonalAiReviewResponseSchema.parse({
      source: 'GEMINI',
      summary: parsedJson.summary,
      bullets: parsedJson.bullets,
    });
  } catch {
    return fallback;
  }
}
