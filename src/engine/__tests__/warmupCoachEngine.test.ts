import { describe, expect, it } from 'vitest';
import type { WarmupSessionSummary } from '@/engine/warmup/types';
import {
  buildWarmupCoachFeedback,
  WARMUP_REFERENCE_TIERS,
  WARMUP_TIER_DISCLAIMER,
} from '@/engine/warmupCoachEngine';

function makeSummary(
  overrides: Partial<WarmupSessionSummary> = {}
): WarmupSessionSummary {
  return {
    phase: 'PHASE_3',
    form: 'RHAAST',
    seed: 1234,
    dailyDateKey: null,
    score: 980,
    survivalSec: 68,
    avgReactionMs: 185,
    dodgeRate: 86,
    nearMisses: 4,
    hitsByKind: { LINEAR: 1, AOE_CIRCLE: 1, CONE: 0 },
    hitsDuringWCast: 0,
    qClutchDodges: 2,
    eWallCrosses: 1,
    flashSaves: 1,
    wAccuracy: 75,
    wqCombos: 3,
    smiteAttempts: [],
    avgSmiteErrorAbsHp: null,
    finalAdaptiveMult: 1.08,
    ghostFrames: [],
    ...overrides,
  };
}

describe('warmupCoachEngine', () => {
  it('distinguishes DECISION_TIMING when Smite is cast early out of rush or W cast causes hits', () => {
    const rushedSmite = makeSummary({
      avgReactionMs: 175,
      hitsDuringWCast: 2,
      smiteAttempts: [
        {
          raceId: 1,
          playerHpOnCast: 1490,
          lethalHp: 1200,
          deltaHp: 290,
          thiefActive: false,
          thiefAttemptHp: null,
          outcome: 'EARLY_LEFT_ALIVE',
          elapsedMs: 2600,
        },
      ],
      avgSmiteErrorAbsHp: 290,
    });

    const fb = buildWarmupCoachFeedback(rushedSmite, null);
    expect(fb.failureCategory).toBe('DECISION_TIMING');
    expect(fb.failureCategoryLabel.toLowerCase()).toContain('decisión');
    expect(fb.whatToImprove.join(' ').toLowerCase()).toMatch(/apuro|temprano|decisión/);
    expect(fb.whatToImprove.join(' ').toLowerCase()).toMatch(/casteo de w|antes de esquivar/);
  });

  it('distinguishes DECISION_TIMING when thief steals Smite despite solid reaction time', () => {
    const lateVsThief = makeSummary({
      avgReactionMs: 178,
      hitsByKind: { LINEAR: 0, AOE_CIRCLE: 0, CONE: 0 },
      hitsDuringWCast: 0,
      smiteAttempts: [
        {
          raceId: 2,
          playerHpOnCast: null,
          lethalHp: 1200,
          deltaHp: null,
          thiefActive: true,
          thiefAttemptHp: 1320,
          outcome: 'LATE_STOLEN_BY_THIEF',
          elapsedMs: 3100,
        },
      ],
    });

    const fb = buildWarmupCoachFeedback(lateVsThief, null);
    expect(fb.failureCategory).toBe('DECISION_TIMING');
    expect(fb.whatToImprove.join(' ').toLowerCase()).toContain('ladrón');
    expect(fb.recommendedPhase).toBe('PHASE_3');
  });

  it('distinguishes EXECUTION_REACTION when reaction is slow or linear/AoE hits dominate without decision errors', () => {
    const slowExecution = makeSummary({
      phase: 'PHASE_2',
      avgReactionMs: 265,
      dodgeRate: 58,
      hitsByKind: { LINEAR: 2, AOE_CIRCLE: 1, CONE: 0 },
      hitsDuringWCast: 0,
      smiteAttempts: [],
    });

    const fb = buildWarmupCoachFeedback(slowExecution, null);
    expect(fb.failureCategory).toBe('EXECUTION_REACTION');
    expect(fb.failureCategoryLabel.toLowerCase()).toMatch(/reacción|ejecución/);
    expect(fb.recommendedPhase).toBe('PHASE_1');
  });

  it('computes tier progress gaps, new record delta, and always includes estimated-target disclaimer', () => {
    const summary = makeSummary({
      phase: 'PHASE_4',
      score: 1450,
      survivalSec: 95,
      avgReactionMs: 183,
      dodgeRate: 88,
      avgSmiteErrorAbsHp: 52,
    });

    const fb = buildWarmupCoachFeedback(summary, {
      score: 1200,
      survivalSec: 82,
      avgReactionMs: 196,
      dodgeRate: 84,
      avgSmiteErrorAbsHp: 64,
    });

    expect(WARMUP_REFERENCE_TIERS.length).toBe(5);
    expect(fb.tierDisclaimer).toBe(WARMUP_TIER_DISCLAIMER);
    expect(fb.tierDisclaimer.toLowerCase()).toMatch(/estimadas|referencia/);
    expect(fb.tierDisclaimer.toLowerCase()).toMatch(/no.*reales/);
    expect(fb.isNewRecord).toBe(true);
    expect(fb.scoreDeltaVsRecord).toBe(250);
    expect(fb.tierProgress.currentTier.id).toBe('DIAMOND');
    expect(fb.tierProgress.nextTier?.id).toBe('MASTER_PLUS');
    expect(fb.tierProgress.reactionGapMs).toBe(18);
    expect(fb.tierProgress.survivalGapSec).toBe(15);
    expect(fb.tierProgress.smiteGapHp).toBe(17);
  });
});
