import { describe, expect, it } from 'vitest';
import {
  buildSanitizedDiagnosisPayload,
  generatePersonalAiReview,
} from '@/lib/personalAiReview';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';

const SAMPLE_DIAGNOSIS: PersonalCoachDiagnosis = {
  queueFilter: 'SOLOQ',
  seasonFilter: 'S16',
  patchFilter: '16.24',
  totalMatchesStored: 12,
  comparableMatchCount: 12,
  lpLeaksStatus: 'READY',
  metricsAvailability: [],
  lpLeaks: [
    {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes evitables.',
      direction: 'LOWER_IS_BETTER',
      sampleSize: 12,
      matchKeys: ['LA2_1'],
      currentMedian: 6.5,
      personalTarget: 6,
      highEloCeiling: 3.5,
      normalizedGap: 0.86,
      winVsLossHint: null,
    },
  ],
  contextMetrics: { avgKda: 2.5, avgDamagePerMin: 610, avgVisionScore: 22 },
  routine: {
    schemaVersion: 1,
    updatedAt: '2026-12-30T00:00:00.000Z',
    primary: {
      metric: 'deaths',
      label: 'Muertes totales',
      description: 'Reducir muertes',
      recentResults: ['MET', 'MISSED'],
      masteredCount: 1,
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
      INVADE_SIN_INFO: 3,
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
      games: 3,
      wins: 1,
      winrate: 33.3,
      avgGoldDiffAt10: -320,
      avgCsDiffAt10: -6,
      note: 'SecretFriendName',
    },
  ],
  recommenderAudit: {
    auditedGames: 4,
    matchedFormGames: 3,
    matchedFormWinrate: 66.7,
    divergedFormGames: 1,
    divergedFormWinrate: 0,
    note: 'Informativo.',
  },
  sessionTiltAlert: { active: false, lossStreak: 0, threshold: 3, message: null },
  availableSeasons: ['S16'],
  availablePatches: ['16.24'],
};

describe('personalAiReview', () => {
  it('strips matchKeys, Riot IDs, puuids and third-party names before calling Gemini', () => {
    const clean = buildSanitizedDiagnosisPayload(SAMPLE_DIAGNOSIS);
    const json = JSON.stringify(clean);
    expect(json).not.toContain('LA2_1');
    expect(json).not.toContain('SecretFriendName');
    expect(json).not.toContain('puuid');
  });

  it('falls back to deterministic review when GEMINI_API_KEY is missing or model hallucinates numbers', async () => {
    const noKey = await generatePersonalAiReview(SAMPLE_DIAGNOSIS, { apiKey: '' });
    expect(noKey.source).toBe('DETERMINISTIC_FALLBACK');
    expect(noKey.bullets.length).toBe(3);

    const hallucinated = await generatePersonalAiReview(SAMPLE_DIAGNOSIS, {
      apiKey: 'AIza-fake',
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        summary: 'Tu winrate global fue de 94% en 999 partidas.',
                        bullets: [
                          'Bajá muertes de 6.5 a 6.',
                          'Revisá invades sin info (3).',
                          'Sostené tu foco principal.',
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        ),
    });
    expect(hallucinated.source).toBe('DETERMINISTIC_FALLBACK');
  });
});
