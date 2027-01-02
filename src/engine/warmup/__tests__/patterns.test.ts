import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveDifficulty,
  createSeededRng,
  createSmiteRaceSpec,
  deriveDailySeed,
  generatePatternWave,
} from '@/engine/warmup/patterns';
import {
  ADAPTIVE_MAX_MULT,
  ADAPTIVE_MIN_MULT,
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
});
