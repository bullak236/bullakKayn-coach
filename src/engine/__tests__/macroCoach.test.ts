import { describe, expect, it } from 'vitest';
import { buildMacroAndPathingPlan } from '@/engine/macroCoach';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
} from '@/engine/roleResolver';
import type { EngineContext, PathingPlan } from '@/engine/types';
import { champIdByKey, getRealEngineContext } from './testFixtures';

function assertPathingInvariants(plan: PathingPlan, ctx: EngineContext) {
  const validNodeIds = new Set(Object.keys(ctx.mapNodes.nodes));
  expect(plan.steps.length).toBeGreaterThanOrEqual(5);

  plan.steps.forEach((step, idx) => {
    expect(step.stepNumber).toBe(idx + 1);
    expect(validNodeIds.has(step.nodeId)).toBe(true);
    expect(step.note.length).toBeGreaterThan(5);
  });

  for (const dz of plan.dangerZones) {
    expect(validNodeIds.has(dz.nodeId)).toBe(true);
  }
}

describe('macroCoach', () => {
  it('warns against Lee Sin 1v1, prioritizes BOT, and builds Top-to-Bot BLUE_SIDE full clear on Golden Draft 1', async () => {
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

    const noAlliesResult = buildMacroAndPathingPlan(
      'BLUE_SIDE',
      'BLUE',
      enemies,
      [],
      ctx
    );

    assertPathingInvariants(noAlliesResult.pathingPlan, ctx);
    expect(noAlliesResult.macroPlan.jungleMatchup.enemyJunglerName).toBe('Lee Sin');
    expect(noAlliesResult.macroPlan.jungleMatchup.canFightEarly1v1).toBe(false);
    expect(noAlliesResult.macroPlan.jungleMatchup.threatLevel).toBe(3);
    expect(noAlliesResult.macroPlan.priorityLane).toBe('BOT');
    expect(noAlliesResult.pathingPlan.dangerZones.length).toBeGreaterThanOrEqual(1);
    expect(
      noAlliesResult.pathingPlan.steps[noAlliesResult.pathingPlan.steps.length - 1]?.nodeId
    ).toBe('LANE_BOT');
    expect(noAlliesResult.macroPlan.teamfightPlan).toHaveLength(3);

    // Enemy Key Cooldowns extracted from championFull.json real spell cooldowns
    const keyCds = noAlliesResult.macroPlan.enemyKeyCooldowns;
    expect(keyCds.length).toBeGreaterThanOrEqual(3);
    expect(keyCds.length).toBeLessThanOrEqual(4);
    for (const cd of keyCds) {
      expect(cd.cooldownRank1).toBeGreaterThan(0);
      expect(cd.cooldownMaxRank).toBeGreaterThan(0);
      expect(cd.spellIconUrl).toContain('ddragon.leagueoflegends.com');
      expect(cd.windowNote.length).toBeGreaterThan(10);
    }
    expect(keyCds.some((c) => c.championName === 'Lulu' && c.slot === 'W')).toBe(true);
    expect(keyCds.some((c) => c.championName === 'Lee Sin' && c.slot === 'R')).toBe(true);
    expect(keyCds.some((c) => c.championName === 'Orianna' && c.slot === 'R')).toBe(true);

    // Loading Leona SUPPORT increases BOT gank score further
    const withLeona = resolveAllyParticipants(
      [{ championId: champIdByKey(ctx, 'Leona'), role: 'SUPPORT' }],
      ctx
    );
    const withLeonaResult = buildMacroAndPathingPlan(
      'BLUE_SIDE',
      'BLUE',
      enemies,
      withLeona,
      ctx
    );
    expect(withLeonaResult.macroPlan.laneScores.BOT.score).toBeGreaterThan(
      noAlliesResult.macroPlan.laneScores.BOT.score
    );
  });

  it('enables enemy Raptors invade against Amumu (earlyJgThreat = 0) on Golden Draft 2 (RED_SIDE)', async () => {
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

    const { macroPlan, pathingPlan } = buildMacroAndPathingPlan(
      'RED_SIDE',
      'RED',
      enemies,
      [],
      ctx
    );

    assertPathingInvariants(pathingPlan, ctx);
    expect(macroPlan.jungleMatchup.enemyJunglerName).toBe('Amumu');
    expect(macroPlan.jungleMatchup.canInvadeRaptors).toBe(true);
    expect(pathingPlan.steps[0]?.action).toBe('INVADE');
    expect(pathingPlan.steps[0]?.nodeId).toBe('BLUE_RAPTORS');
    expect(macroPlan.teamfightPlan.join(' ')).toMatch(/Dr\. Mundo|Amumu|Nautilus/);
  });

  it('generates Bot-to-Top full clear when TOP is the priority RED-orb lane against ranged mobile Mid/Bot', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Darius'), role: 'TOP' },
        { championId: champIdByKey(ctx, 'LeeSin'), role: 'JUNGLE' },
        { championId: champIdByKey(ctx, 'Ahri'), role: 'MID' },
        { championId: champIdByKey(ctx, 'Ezreal'), role: 'ADC' },
        { championId: champIdByKey(ctx, 'Rakan'), role: 'SUPPORT' },
      ],
      ctx
    );
    const allies = resolveAllyParticipants(
      [{ championId: champIdByKey(ctx, 'Camille'), role: 'TOP' }],
      ctx
    );

    const { macroPlan, pathingPlan } = buildMacroAndPathingPlan(
      'RED_SIDE',
      'RED',
      enemies,
      allies,
      ctx
    );

    assertPathingInvariants(pathingPlan, ctx);
    expect(macroPlan.priorityLane).toBe('TOP');
    expect(pathingPlan.steps[pathingPlan.steps.length - 1]?.nodeId).toBe('LANE_TOP');
  });

  it('generates Raptors-start tempo route when MID has extreme gank setup + immobile target', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Gnar'), role: 'TOP' },
        { championId: champIdByKey(ctx, 'Viego'), role: 'JUNGLE' },
        { championId: champIdByKey(ctx, 'Syndra'), role: 'MID' },
        { championId: champIdByKey(ctx, 'Ezreal'), role: 'ADC' },
        { championId: champIdByKey(ctx, 'Karma'), role: 'SUPPORT' },
      ],
      ctx
    );
    const allies = resolveAllyParticipants(
      [{ championId: champIdByKey(ctx, 'Lissandra'), role: 'MID' }],
      ctx
    );

    const { macroPlan, pathingPlan } = buildMacroAndPathingPlan(
      'BLUE_SIDE',
      'BLUE',
      enemies,
      allies,
      ctx
    );

    assertPathingInvariants(pathingPlan, ctx);
    expect(macroPlan.priorityLane).toBe('MID');
    expect(pathingPlan.steps[0]?.nodeId).toBe('BLUE_RAPTORS');
    expect(pathingPlan.steps.some((s) => s.nodeId === 'LANE_MID' && s.action === 'GANK')).toBe(
      true
    );
  });
});
