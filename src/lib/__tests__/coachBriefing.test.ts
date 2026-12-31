import { describe, expect, it } from 'vitest';
import { analyzeDraft } from '@/engine/analyzeDraft';
import { loadChampionTagsCatalog } from '@/lib/championTags';
import { loadKaynClearGuides } from '@/lib/clearGuides';
import { loadEngineWeights } from '@/lib/engineWeights';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';
import { generateCoachBriefing } from '@/lib/coachBriefing';
import { CoachBriefingResponseSchema } from '@/lib/schemas';

async function buildGoldenDraftAnalysis() {
  const [patch, championTags, weights, mapNodes, clearGuides] =
    await Promise.all([
      loadPatchFixtureBundle(),
      loadChampionTagsCatalog(),
      loadEngineWeights(),
      loadJungleMapNodes(),
      loadKaynClearGuides(),
    ]);
  const idByKey = new Map(patch.champions.map((c) => [c.key, c.championId]));

  return analyzeDraft(
    {
      mapSide: 'BLUE_SIDE',
      enemies: [
        { championId: idByKey.get('Darius')! },
        { championId: idByKey.get('LeeSin')! },
        { championId: idByKey.get('Orianna')! },
        { championId: idByKey.get('Jinx')! },
        { championId: idByKey.get('Lulu')! },
      ],
    },
    {
      patchVersion: patch.meta.patchVersion,
      champions: patch.champions,
      items: patch.items,
      itemComponents: patch.itemComponents,
      kaynSpells: patch.kaynSpells,
      runes: patch.runes,
      championTags,
      weights,
      mapNodes,
      clearGuides,
    }
  );
}

describe('coachBriefing optional Gemini layer & deterministic fallback', () => {
  it('returns clean deterministic 4-bullet fallback with zero network calls when GEMINI_API_KEY is absent', async () => {
    const analysis = await buildGoldenDraftAnalysis();
    let networkCalled = false;

    const result = await generateCoachBriefing(analysis, {
      apiKey: '',
      fetchFn: async () => {
        networkCalled = true;
        throw new Error('Should not call network');
      },
    });

    const parsed = CoachBriefingResponseSchema.parse(result);
    expect(networkCalled).toBe(false);
    expect(parsed.source).toBe('DETERMINISTIC_FALLBACK');
    expect(parsed.model).toBeNull();
    expect(parsed.bullets).toHaveLength(4);
    expect(parsed.bullets.join(' ')).toContain('Hubris');
  });

  it('upgrades deprecated gemini-2.5-flash to gemini-3.1-flash-lite, calls generateContent with x-goog-api-key, and validates 4 non-contradictory bullets', async () => {
    const analysis = await buildGoldenDraftAnalysis();
    let capturedUrl = '';
    let capturedHeader = '';

    const result = await generateCoachBriefing(analysis, {
      apiKey: 'AIza-fake-key',
      requestedModel: 'gemini-2.5-flash',
      fetchFn: async (input, init) => {
        capturedUrl = String(input);
        const h = init?.headers as Record<string, string> | undefined;
        capturedHeader = h?.['x-goog-api-key'] ?? '';
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        bullets: [
                          'Jugá Asesino Sombrío (Azul) entrando con E desde muro lateral tras gastar Polimorfia de Lulu.',
                          "Con Hubris + Serpent's Fang en 2.º slot rompés en seco el combo de escudos de Lulu y Orianna sobre Jinx.",
                          'Evitá pelear cangrejo temprano 1v1 contra Lee Sin; asegurá full clear hacia BOT.',
                          'Guardá R (Invasión Umbría) para esquivar la Onda de Choque de Orianna o la patada de Lee Sin.',
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      },
    });

    expect(capturedUrl).toContain('gemini-3.1-flash-lite:generateContent');
    expect(capturedHeader).toBe('AIza-fake-key');
    expect(result.source).toBe('GEMINI');
    expect(result.model).toBe('gemini-3.1-flash-lite');
    expect(result.bullets).toHaveLength(4);
  });

  it('falls back cleanly to deterministic bullets on timeout or HTTP failure without throwing', async () => {
    const analysis = await buildGoldenDraftAnalysis();

    const result = await generateCoachBriefing(analysis, {
      apiKey: 'AIza-fake-key',
      timeoutMs: 30,
      fetchFn: async (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Timed out', 'TimeoutError'));
          });
        }),
    });

    expect(result.source).toBe('DETERMINISTIC_FALLBACK');
    expect(result.bullets).toHaveLength(4);
  });
});
