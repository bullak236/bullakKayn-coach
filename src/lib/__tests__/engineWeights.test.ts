import { describe, expect, it } from 'vitest';
import { loadEngineWeights } from '@/lib/engineWeights';
import { EngineWeightsSchema } from '@/lib/schemas';

describe('data/engine-weights.json and EngineWeightsSchema', () => {
  it('loads and validates all declarative formScoring, buildThresholds, and gankMatrix weights', async () => {
    const weights = await loadEngineWeights();

    expect(weights.schemaVersion).toBe(1);
    expect(weights.formScoring.blueSquishyBonus).toBeGreaterThan(0);
    expect(weights.formScoring.redTankBonus).toBeGreaterThan(0);
    expect(weights.formScoring.purpleHybridZoneBonus).toBeGreaterThan(0);

    expect(weights.buildThresholds.shieldThreshold).toBeGreaterThan(0);
    expect(weights.buildThresholds.healingThreshold).toBeGreaterThan(0);
    expect(weights.buildThresholds.armorThreshold).toBeGreaterThan(0);
    expect(weights.buildThresholds.pointAndClickCcThreshold).toBeGreaterThan(0);
    expect(weights.buildThresholds.apShareThreshold).toBeGreaterThan(0);
    expect(weights.buildThresholds.adBurstThreshold).toBeGreaterThan(0);

    expect(weights.gankMatrix.enemyVulnerability).toBeGreaterThan(0);
    expect(weights.gankMatrix.allySetup).toBeGreaterThan(0);
    expect(weights.gankMatrix.orbAlignmentBonus).toBeGreaterThan(0);
    expect(weights.gankMatrix.orbMismatchPenalty).toBeLessThan(0);

    // Rejects positive orbMismatchPenalty
    expect(() =>
      EngineWeightsSchema.parse({
        ...weights,
        gankMatrix: { ...weights.gankMatrix, orbMismatchPenalty: 5 },
      })
    ).toThrow();
  });
});
