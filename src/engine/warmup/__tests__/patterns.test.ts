import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveDifficulty,
  computeThiefChance,
  createSeededRng,
  createSmiteRaceSpec,
  deriveDailySeed,
  generatePatternWave,
} from '@/engine/warmup/patterns';
import {
  ADAPTIVE_MAX_MULT,
  ADAPTIVE_MIN_MULT,
  GHOST_SAMPLE_INTERVAL_MS,
  MAX_GHOST_FRAMES,
  THIEF_CHANCE_MAX,
  THIEF_CHANCE_MIN,
  type WarmupPhase,
} from '@/engine/warmup/types';

describe('warmup patterns & determinism', () => {
  it('produces the exact same threat sequence for the same seed across all phases', () => {
    const phases: WarmupPhase[] = ['PHASE_1', 'PHASE_2', 'PHASE_3', 'PHASE_4'];

    for (const phase of phases) {
      const rngA = createSeededRng(424242);
      const rngB = createSeededRng(424242);

      const seqA = Array.from({ length: 12 }, (_, idx) =>
        generatePatternWave({
          phase,
          elapsedMs: idx * 3000,
          adaptiveMult: 1.0,
          playerX: 280,
          playerY: 270,
          rng: rngA,
          nextId: idx * 10 + 1,
        })
      );
      const seqB = Array.from({ length: 12 }, (_, idx) =>
        generatePatternWave({
          phase,
          elapsedMs: idx * 3000,
          adaptiveMult: 1.0,
          playerX: 280,
          playerY: 270,
          rng: rngB,
          nextId: idx * 10 + 1,
        })
      );

      expect(seqA).toEqual(seqB);
      expect(seqA.every((wave) => wave.threats.length >= 1)).toBe(true);
    }
  });

  it('derives deterministic daily seeds that differ across consecutive dates', () => {
    const s1 = deriveDailySeed('2027-01-02');
    const s1Repeat = deriveDailySeed('2027-01-02');
    const s2 = deriveDailySeed('2027-01-03');

    expect(s1).toBe(s1Repeat);
    expect(s1).not.toBe(s2);
    expect(s1).toBeGreaterThan(0);
  });

  it('never breaks adaptive difficulty floor or ceiling over 50 consecutive windows', () => {
    let high = 1.0;
    for (let i = 0; i < 50; i++) {
      high = computeAdaptiveDifficulty(high, 1.0, 10);
      expect(high).toBeLessThanOrEqual(ADAPTIVE_MAX_MULT);
      expect(high).toBeGreaterThanOrEqual(ADAPTIVE_MIN_MULT);
    }
    expect(high).toBe(ADAPTIVE_MAX_MULT);

    let low = 1.0;
    for (let i = 0; i < 50; i++) {
      low = computeAdaptiveDifficulty(low, 0.0, 10);
      expect(low).toBeLessThanOrEqual(ADAPTIVE_MAX_MULT);
      expect(low).toBeGreaterThanOrEqual(ADAPTIVE_MIN_MULT);
    }
    expect(low).toBe(ADAPTIVE_MIN_MULT);
  });

  it('holds adaptive multiplier steady when dodge rate is inside [60%, 85%] and requires min sample', () => {
    expect(computeAdaptiveDifficulty(1.05, 0.72, 10)).toBe(1.05);
    expect(computeAdaptiveDifficulty(1.05, 1.0, 1)).toBe(1.05);
    expect(computeAdaptiveDifficulty(1.0, 0.9, 8)).toBeGreaterThan(1.0);
    expect(computeAdaptiveDifficulty(1.0, 0.5, 8)).toBeLessThan(1.0);
  });

  it('generates deterministic simulated Smite thief specs from seed', () => {
    const specsA = Array.from({ length: 10 }, () =>
      createSmiteRaceSpec(createSeededRng(777))
    );
    const specsB = Array.from({ length: 10 }, () =>
      createSmiteRaceSpec(createSeededRng(777))
    );
    expect(specsA).toEqual(specsB);
    expect(specsA.some((s) => s.thiefActive)).toBe(true);
    for (const s of specsA) {
      if (s.thiefActive) {
        expect(s.thiefAttemptHp).toBeGreaterThanOrEqual(s.lethalHp);
      }
    }
  });

  it('modulates Smite thief chance deterministically within strict bounds based on recent attempts', () => {
    const perfectStreak = [
      { raceId: 1, playerHpOnCast: 1180, lethalHp: 1200, deltaHp: -20, thiefActive: false, thiefAttemptHp: null, outcome: 'EXACT_KILL' as const, elapsedMs: 2500 },
      { raceId: 2, playerHpOnCast: 1190, lethalHp: 1200, deltaHp: -10, thiefActive: true, thiefAttemptHp: 1290, outcome: 'EXACT_KILL' as const, elapsedMs: 2400 },
      { raceId: 3, playerHpOnCast: 1260, lethalHp: 1200, deltaHp: 60, thiefActive: true, thiefAttemptHp: 1280, outcome: 'PREEMPTIVE_BEAT_THIEF' as const, elapsedMs: 2300 },
    ];
    const missStreak = [
      { raceId: 1, playerHpOnCast: 1500, lethalHp: 1200, deltaHp: 300, thiefActive: false, thiefAttemptHp: null, outcome: 'EARLY_LEFT_ALIVE' as const, elapsedMs: 2000 },
      { raceId: 2, playerHpOnCast: null, lethalHp: 1200, deltaHp: null, thiefActive: true, thiefAttemptHp: 1320, outcome: 'LATE_STOLEN_BY_THIEF' as const, elapsedMs: 3100 },
      { raceId: 3, playerHpOnCast: 1480, lethalHp: 1200, deltaHp: 280, thiefActive: false, thiefAttemptHp: null, outcome: 'EARLY_LEFT_ALIVE' as const, elapsedMs: 2100 },
    ];

    const baseChance = computeThiefChance([]);
    const harderChance = computeThiefChance(perfectStreak);
    const easierChance = computeThiefChance(missStreak);

    expect(harderChance).toBeGreaterThan(baseChance);
    expect(easierChance).toBeLessThan(baseChance);
    expect(harderChance).toBeLessThanOrEqual(THIEF_CHANCE_MAX);
    expect(easierChance).toBeGreaterThanOrEqual(THIEF_CHANCE_MIN);
  });

  it('caps ghost replay buffer to cover at least a full 180s Phase 4 run', () => {
    const coverageSec = (MAX_GHOST_FRAMES * GHOST_SAMPLE_INTERVAL_MS) / 1000;
    expect(coverageSec).toBeGreaterThanOrEqual(180);
  });
});
