import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addCoachFeedback,
  evaluateFeedbackOutcomes,
  type CoachFeedbackEntry,
} from '@/lib/coachEvaluationStore';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeSoloqMatch(params: {
  gameId: number;
  gameCreation: number;
  deaths: number;
  totalCs?: number;
  gameDurationSec?: number;
  controlWardsBought?: number;
}): NormalizedPersonalMatch {
  const totalCs = params.totalCs ?? 180;
  return {
    schemaVersion: 1,
    matchKey: `LA2_${params.gameId}`,
    platformId: 'LA2',
    gameId: params.gameId,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.1',
    gameCreation: params.gameCreation,
    gameDurationSec: params.gameDurationSec ?? 1800,
    isRemake: false,
    win: true,
    sources: ['RIOT_API'],
    fieldProvenance: { stats: 'RIOT_API' },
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
      deaths: params.deaths,
      assists: 6,
      laneMinionsKilled: 20,
      jungleMinionsKilled: totalCs - 20,
      totalCs,
      totalDamageToChampions: 22000,
      visionScore: 20,
      controlWardsBought: params.controlWardsBought ?? 1,
      wardsKilled: 2,
      teamKills: 20,
      items: [6699, 6692],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 60,
      challenges: null,
    },
    timeline: null,
    postGameReview: null,
  };
}

describe('coachEvaluationStore', () => {
  it('evaluates feedback outcomes as IMPROVED, UNCHANGED or AWAITING_MATCHES using later SoloQ matches', () => {
    const baseMs = Date.parse('2026-12-30T12:00:00.000Z');
    const entries: CoachFeedbackEntry[] = [
      {
        id: 'fb_deaths_improved',
        createdAt: '2026-12-30T12:00:00.000Z',
        mode: 'WEEKLY_REVIEW',
        question: '¿Cómo mejoro?',
        answer: 'Bajá muertes.',
        rating: 'UP',
        reason: 'HELPFUL',
        targetMetric: 'deaths',
        baselineMedian: 6,
        note: '',
      },
      {
        id: 'fb_cs_unchanged',
        createdAt: '2026-12-30T12:00:00.000Z',
        mode: 'WEEKLY_REVIEW',
        question: '¿Cómo mejoro CS?',
        answer: 'Subí CS/min.',
        rating: 'UP',
        reason: 'HELPFUL',
        targetMetric: 'csPerMin',
        baselineMedian: 7.5,
        note: '',
      },
      {
        id: 'fb_awaiting',
        createdAt: '2026-12-31T12:00:00.000Z',
        mode: 'WEEKLY_REVIEW',
        question: '¿Más pinks?',
        answer: 'Comprá pinks.',
        rating: 'UP',
        reason: 'HELPFUL',
        targetMetric: 'controlWardsBought',
        baselineMedian: 0,
        note: '',
      },
    ];

    const matches: NormalizedPersonalMatch[] = [
      // Before feedback — must NOT count for fb_deaths_improved
      makeSoloqMatch({ gameId: 1, gameCreation: baseMs - 60_000, deaths: 9 }),
      // After Dec 30 feedback, before Dec 31 feedback
      makeSoloqMatch({ gameId: 2, gameCreation: baseMs + 60_000, deaths: 3, totalCs: 180 }),
      makeSoloqMatch({ gameId: 3, gameCreation: baseMs + 120_000, deaths: 5, totalCs: 180 }),
    ];

    const evaluated = evaluateFeedbackOutcomes(entries, matches, new Set([6699, 6692]));

    expect(evaluated[0]?.outcome).toBe('IMPROVED');
    expect(evaluated[0]?.afterMedian).toBe(4);
    expect(evaluated[0]?.afterSampleSize).toBe(2);

    expect(evaluated[1]?.outcome).toBe('UNCHANGED');
    expect(evaluated[1]?.afterMedian).toBe(6);
    expect(evaluated[1]?.afterSampleSize).toBe(2);

    expect(evaluated[2]?.outcome).toBe('AWAITING_MATCHES');
    expect(evaluated[2]?.afterMedian).toBeNull();
    expect(evaluated[2]?.afterSampleSize).toBe(0);
  });

  it('appends DOWN feedback entries automatically into local eval-cases.json', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-fb-eval-'));
    try {
      const res = await addCoachFeedback({
        mode: 'POST_MATCH',
        question: '¿Qué pasó?',
        answer: 'Prioridad equivocada.',
        rating: 'DOWN',
        reason: 'WRONG_PRIORITY',
        targetMetric: 'deaths',
        baselineMedian: 6,
        note: 'Lo más caro fue no backear.',
        dataDir: tmpDir,
      });

      expect(res.addedToEvalCases).toBe(true);
      const raw = JSON.parse(
        await fs.readFile(path.join(tmpDir, 'personal-coach', 'eval-cases.json'), 'utf-8')
      ) as { cases: Array<{ sourceFeedbackId: string; reason: string }> };

      expect(raw.cases).toHaveLength(1);
      expect(raw.cases[0]?.sourceFeedbackId).toBe(res.entry.id);
      expect(raw.cases[0]?.reason).toBe('WRONG_PRIORITY');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
