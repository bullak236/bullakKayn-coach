import { describe, expect, it } from 'vitest';
import { scoreDraftForm } from '@/engine/formScorer';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
} from '@/engine/roleResolver';
import { champIdByKey, getRealEngineContext } from './testFixtures';

describe('formScorer', () => {
  it('recommends BLUE on Golden Draft 1 (Darius, Lee Sin, Orianna, Jinx, Lulu) with Spanish champion-specific reasons', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Darius') },
        { championId: champIdByKey(ctx, 'LeeSin') },
        { championId: champIdByKey(ctx, 'Orianna') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Lulu') },
      ],
      ctx
    );

    const result = scoreDraftForm(enemies, [], ctx.weights);

    expect(result.recommendedForm).toBe('BLUE');
    expect(result.confidencePercent).toBeGreaterThanOrEqual(65);
    expect(result.ranking[0]?.form).toBe('BLUE');
    expect(result.topReasons.length).toBeGreaterThanOrEqual(2);
    expect(result.topReasons.join(' ')).toMatch(/Orianna|Jinx|Lulu/);
    expect(result.topReasons.join(' ')).toMatch(/rango\/kiteo/i);
    expect(result.topReasons.join(' ')).not.toMatch(/movilidad/i);
    expect(result.orbConflictAlert).toBeNull();
  });

  it('mentions movilidad ONLY for champions with mobilityScore >= 2', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Darius') },
        { championId: champIdByKey(ctx, 'Amumu') },
        { championId: champIdByKey(ctx, 'Ahri') },
        { championId: champIdByKey(ctx, 'Ezreal') },
        { championId: champIdByKey(ctx, 'Karma') },
      ],
      ctx
    );

    const result = scoreDraftForm(enemies, [], ctx.weights);
    const blueMobilityRule = result.ruleBreakdown.find(
      (r) => r.target === 'BLUE' && /movilidad/i.test(r.reason)
    );
    expect(blueMobilityRule).toBeDefined();
    expect(blueMobilityRule?.reason).toMatch(/Ahri.*Ezreal|Ezreal.*Ahri/);
    expect(blueMobilityRule?.reason).not.toContain('Darius');
    expect(blueMobilityRule?.reason).not.toContain('Amumu');
  });

  it('recommends RED on Golden Draft 2 (Dr. Mundo, Amumu, Swain, KaiSa, Nautilus)', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'DrMundo') },
        { championId: champIdByKey(ctx, 'Amumu') },
        { championId: champIdByKey(ctx, 'Swain') },
        { championId: champIdByKey(ctx, 'Kaisa') },
        { championId: champIdByKey(ctx, 'Nautilus') },
      ],
      ctx
    );

    const result = scoreDraftForm(enemies, [], ctx.weights);

    expect(result.recommendedForm).toBe('RED');
    expect(result.confidencePercent).toBeGreaterThanOrEqual(80);
    expect(result.topReasons.join(' ')).toMatch(/Dr\. Mundo|Amumu|Nautilus|Swain/);
  });

  it('recommends PURPLE on Golden Draft 3 (Sett, Viego, Yone, Ezreal, Karma — skirmisher/hybrid zone without armor tanks)', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Sett') },
        { championId: champIdByKey(ctx, 'Viego') },
        { championId: champIdByKey(ctx, 'Yone') },
        { championId: champIdByKey(ctx, 'Ezreal') },
        { championId: champIdByKey(ctx, 'Karma') },
      ],
      ctx
    );

    const result = scoreDraftForm(enemies, [], ctx.weights);

    expect(result.recommendedForm).toBe('PURPLE');
    expect(result.ranking[0]?.form).toBe('PURPLE');
    expect(result.topReasons.length).toBeGreaterThanOrEqual(2);
  });

  it('triggers orbConflictAlert when RED wins against 4 BLUE-orb champions (Ornn, Graves, Swain, Jinx, Thresh)', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Ornn') },
        { championId: champIdByKey(ctx, 'Graves') },
        { championId: champIdByKey(ctx, 'Swain') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Thresh') },
      ],
      ctx
    );

    const result = scoreDraftForm(enemies, [], ctx.weights);

    expect(result.recommendedForm).toBe('RED');
    expect(result.orbConflictAlert).not.toBeNull();
    expect(result.orbConflictAlert?.hasConflict).toBe(true);
    expect(result.orbConflictAlert?.targetOrbColor).toBe('RED');
    expect(result.orbConflictAlert?.matchingLanes).toContain('TOP');
    expect(result.orbConflictAlert?.opposingCount).toBe(4);
    expect(result.orbConflictAlert?.message).toContain('Ornn');
  });

  it('boosts RED score when optional allies have zero frontline and Full AD', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Darius') },
        { championId: champIdByKey(ctx, 'LeeSin') },
        { championId: champIdByKey(ctx, 'Orianna') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Lulu') },
      ],
      ctx
    );

    const noAllies = scoreDraftForm(enemies, [], ctx.weights);

    const fullAdSquishyAllies = resolveAllyParticipants(
      [
        { championId: champIdByKey(ctx, 'Jayce'), role: 'TOP' },
        { championId: champIdByKey(ctx, 'Zed'), role: 'MID' },
        { championId: champIdByKey(ctx, 'Caitlyn'), role: 'ADC' },
        { championId: champIdByKey(ctx, 'Pyke'), role: 'SUPPORT' },
      ],
      ctx
    );

    const withFullAdNoFrontline = scoreDraftForm(
      enemies,
      fullAdNoFrontlineSlice(fullAdSquishyAllies),
      ctx.weights
    );

    expect(withFullAdNoFrontline.scores.RED).toBeGreaterThan(
      noAllies.scores.RED + 20
    );
  });
});

function fullAdNoFrontlineSlice<T>(items: T[]): T[] {
  return items;
}
