import { z } from 'zod';
import {
  DEFAULT_GEMINI_MODEL,
  GeminiProviderAdapter,
  resolveGeminiModelChain,
} from '@/lib/aiProviderAdapter';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import type {
  CoachBriefingResponse,
  DraftAnalysisResult,
  KaynForm,
} from '@/engine/types';

const FORM_SPANISH_NAMES: Readonly<Record<KaynForm, string>> = {
  BLUE: 'Asesino Sombrío (Azul)',
  RED: 'Rhaast Bruiser (Rojo)',
  PURPLE: 'Rhaast Letalidad / Híbrido (Morado)',
};

const StructuredBulletsSchema = z.object({
  bullets: z.array(z.string().trim().min(8)).min(4),
});

export function resolveActiveGeminiModel(requestedModel?: string): string {
  return resolveGeminiModelChain(requestedModel)[0] ?? DEFAULT_GEMINI_MODEL;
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

  try {
    const adapter = new GeminiProviderAdapter({
      apiKey,
      requestedModel: model,
      fetchFn,
    });
    const generated = await adapter.generateText({
      systemInstruction,
      prompt: promptInput,
      jsonMode: true,
      tier: 'FAST',
      timeoutMs,
      maxOutputTokens: 1000,
    });
    if (!generated) {
      return {
        source: 'DETERMINISTIC_FALLBACK',
        model: null,
        bullets: fallbackBullets,
      };
    }

    const parsedJson = StructuredBulletsSchema.parse(JSON.parse(generated.text));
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
      model: generated.modelUsed,
      bullets: fourBullets,
    };
  } catch {
    return {
      source: 'DETERMINISTIC_FALLBACK',
      model: null,
      bullets: fallbackBullets,
    };
  }
}
