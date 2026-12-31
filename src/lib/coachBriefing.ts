import { z } from 'zod';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import type {
  CoachBriefingResponse,
  DraftAnalysisResult,
  KaynForm,
} from '@/engine/types';

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';

const FORM_SPANISH_NAMES: Readonly<Record<KaynForm, string>> = {
  BLUE: 'Asesino Sombrío (Azul)',
  RED: 'Rhaast Bruiser (Rojo)',
  PURPLE: 'Rhaast Letalidad / Híbrido (Morado)',
};

const StructuredBulletsSchema = z.object({
  bullets: z.array(z.string().trim().min(8)).min(4),
});

export function resolveActiveGeminiModel(requestedModel?: string): string {
  const clean = (requestedModel ?? getRuntimeSecret('GEMINI_MODEL')).trim();
  if (!clean) return DEFAULT_GEMINI_MODEL;
  // Upgrade deprecated 1.5 / 2.0 / 2.5 model IDs to current gemini-3.8-flash
  if (/^gemini-(1\.5|2\.0|2\.5)-/i.test(clean)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return clean;
}

export function buildDeterministicBriefingFallback(
  analysis: DraftAnalysisResult
): [string, string, string, string] {
  const formLabel =
    FORM_SPANISH_NAMES[analysis.formRecommendation.recommendedForm];
  const { firstCore, secondCore } = analysis.orderedBuild;
  const { jungleMatchup, priorityLane, teamfightPlan } = analysis.macroPlan;

  return [
    `Forma cerrada: ${formLabel} (${analysis.formRecommendation.confidencePercent}% confianza) priorizando presión y orbes hacia ${priorityLane}.`,
    `Pico de compra: cerrá ${firstCore.itemName} y pasá a ${secondCore.itemName} en 2.º core (${secondCore.reason})`,
    `Jungla vs ${jungleMatchup.enemyJunglerName}: ${jungleMatchup.summary}`,
    `Pelea 5v5: ${teamfightPlan[0]} ${teamfightPlan[1]}`,
  ];
}

function extractInteractionOutputText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    output_text?: unknown;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  if (Array.isArray(obj.steps)) {
    const texts: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string') {
            texts.push(part.text);
          }
        }
      }
    }
    if (texts.length > 0) {
      return texts.join('\n').trim();
    }
  }

  return null;
}

function contradictsRecommendedForm(
  bullets: readonly string[],
  recommendedForm: KaynForm
): boolean {
  const joined = bullets.join(' ').toLowerCase();
  if (
    recommendedForm === 'BLUE' &&
    /jug[aá]\s+rhaast|eleg[ií]\s+rhaast|forma\s+roja/i.test(joined)
  ) {
    return true;
  }
  if (
    recommendedForm === 'RED' &&
    /jug[aá]\s+asesino\s+sombr[ií]o|eleg[ií]\s+kayn\s+azul/i.test(joined)
  ) {
    return true;
  }
  return false;
}

export interface GenerateCoachBriefingOptions {
  apiKey?: string;
  requestedModel?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export async function generateCoachBriefing(
  analysis: DraftAnalysisResult,
  options: GenerateCoachBriefingOptions = {}
): Promise<CoachBriefingResponse> {
  const fallbackBullets = buildDeterministicBriefingFallback(analysis);
  const apiKey = (options.apiKey ?? getRuntimeSecret('GEMINI_API_KEY')).trim();

  if (!apiKey) {
    return {
      source: 'DETERMINISTIC_FALLBACK',
      model: null,
      bullets: fallbackBullets,
    };
  }

  const model = resolveActiveGeminiModel(options.requestedModel);
  const timeoutMs = options.timeoutMs ?? 4_000;
  const fetchFn = options.fetchFn ?? fetch;

  const formName =
    FORM_SPANISH_NAMES[analysis.formRecommendation.recommendedForm];
  const enemySummary = analysis.resolvedEnemies
    .map((e) => `${e.name} (${e.role})`)
    .join(', ');
  const allySummary =
    analysis.resolvedAllies.length > 0
      ? analysis.resolvedAllies.map((a) => `${a.name} (${a.role})`).join(', ')
      : 'No especificados';
  const buildChain = [
    analysis.orderedBuild.firstCore.itemName,
    analysis.orderedBuild.boots.itemName,
    analysis.orderedBuild.secondCore.itemName,
    analysis.orderedBuild.thirdSlot.itemName,
  ].join(' -> ');

  const systemInstruction = [
    'Sos un coach Challenger de Kayn en League of Legends.',
    'REGLA ESTRICTA INQUEBRANTABLE: tenés PROHIBIDO contradecir o cambiar la forma elegida por el motor determinístico o el orden de ítems.',
    'Devolvé exactamente 4 bullets ultra concisos en español rioplatense/neutro (máximo 22 palabras cada uno, lectura total < 10 segundos) conectando interacciones concretas de habilidades (Q, W, E desde muros, R Invasión Umbría) contra los campeones específicos de este draft.',
  ].join(' ');

  const promptInput = [
    `Forma obligatoria cerrada: ${formName}`,
    `Lado del mapa: ${analysis.mapSide} | Foco de línea: ${analysis.macroPlan.priorityLane}`,
    `Rivales: ${enemySummary}`,
    `Aliados: ${allySummary}`,
    `Secuencia core obligatoria: ${buildChain}`,
    `Duelo jungla: vs ${analysis.macroPlan.jungleMatchup.enemyJunglerName} (${analysis.macroPlan.jungleMatchup.summary})`,
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model,
        store: false,
        system_instruction: systemInstruction,
        input: promptInput,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              bullets: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['bullets'],
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        source: 'DETERMINISTIC_FALLBACK',
        model: null,
        bullets: fallbackBullets,
      };
    }

    const rawPayload = await res.json();
    const outputText = extractInteractionOutputText(rawPayload);
    if (!outputText) {
      return {
        source: 'DETERMINISTIC_FALLBACK',
        model: null,
        bullets: fallbackBullets,
      };
    }

    const parsedJson = StructuredBulletsSchema.parse(JSON.parse(outputText));
    const fourBullets = parsedJson.bullets.slice(0, 4) as [
      string,
      string,
      string,
      string,
    ];

    if (
      contradictsRecommendedForm(
        fourBullets,
        analysis.formRecommendation.recommendedForm
      )
    ) {
      return {
        source: 'DETERMINISTIC_FALLBACK',
        model: null,
        bullets: fallbackBullets,
      };
    }

    return {
      source: 'GEMINI',
      model,
      bullets: fourBullets,
    };
  } catch {
    return {
      source: 'DETERMINISTIC_FALLBACK',
      model: null,
      bullets: fallbackBullets,
    };
  } finally {
    clearTimeout(timer);
  }
}
