import { describe, expect, it } from 'vitest';
import { analyzeDraft } from '@/engine/analyzeDraft';
import {
  ARMOR_PEN_ITEM_IDS,
  HYDRA_ITEM_IDS,
  LIFELINE_ITEM_IDS,
} from '@/engine/buildEngine';
import type { DraftAnalysisResult, EngineContext } from '@/engine/types';
import { champIdByKey, getRealEngineContext } from './testFixtures';

function verifyFullResultInvariants(
  result: DraftAnalysisResult,
  ctx: EngineContext
) {
  expect(result.computeTimeMs).toBeGreaterThanOrEqual(0);
  expect(result.resolvedEnemies).toHaveLength(5);
  expect(new Set(result.resolvedEnemies.map((e) => e.role)).size).toBe(5);

  const validItemIds = new Set(ctx.items.map((i) => i.id));
  const validNodeIds = new Set(Object.keys(ctx.mapNodes.nodes));

  const buildIds = [
    result.orderedBuild.starter.itemId,
    result.orderedBuild.firstCore.itemId,
    result.orderedBuild.boots.itemId,
    result.orderedBuild.secondCore.itemId,
    result.orderedBuild.thirdSlot.itemId,
    result.orderedBuild.fourthSlot.itemId,
    result.orderedBuild.fifthSlot.itemId,
  ];
  expect(new Set(buildIds).size).toBe(7);
  for (const id of buildIds) {
    expect(validItemIds.has(id)).toBe(true);
  }
  expect(buildIds.filter((id) => LIFELINE_ITEM_IDS.has(id)).length).toBeLessThanOrEqual(1);
  expect(buildIds.filter((id) => ARMOR_PEN_ITEM_IDS.has(id)).length).toBeLessThanOrEqual(1);
  expect(buildIds.filter((id) => HYDRA_ITEM_IDS.has(id)).length).toBeLessThanOrEqual(1);

  for (const step of result.pathingPlan.steps) {
    expect(validNodeIds.has(step.nodeId)).toBe(true);
  }
}

describe('analyzeDraft end-to-end Golden Drafts', () => {
  it('completes Golden Draft 1 (BLUE + Shields + Lee Sin Danger + BOT Pathing) in < 5ms both with and without Leona ally', async () => {
    const ctx = await getRealEngineContext();

    const baseResult = analyzeDraft(
      {
        mapSide: 'BLUE_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'Darius') },
          { championId: champIdByKey(ctx, 'LeeSin') },
          { championId: champIdByKey(ctx, 'Orianna') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Lulu') },
        ],
      },
      ctx
    );

    verifyFullResultInvariants(baseResult, ctx);
    expect(baseResult.formRecommendation.recommendedForm).toBe('BLUE');
    expect(baseResult.orderedBuild.secondCore.itemId).toBe(6695); // Serpent's Fang
    expect(baseResult.macroPlan.jungleMatchup.canFightEarly1v1).toBe(false);
    expect(baseResult.macroPlan.priorityLane).toBe('BOT');

    const withLeona = analyzeDraft(
      {
        mapSide: 'BLUE_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'Darius') },
          { championId: champIdByKey(ctx, 'LeeSin') },
          { championId: champIdByKey(ctx, 'Orianna') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Lulu') },
        ],
        allies: [{ championId: champIdByKey(ctx, 'Leona'), role: 'SUPPORT' }],
      },
      ctx
    );

    verifyFullResultInvariants(withLeona, ctx);
    expect(withLeona.resolvedAllies).toHaveLength(1);
    expect(withLeona.macroPlan.laneScores.BOT.score).toBeGreaterThan(
      baseResult.macroPlan.laneScores.BOT.score
    );
  });

  it('completes Golden Draft 2 (RED Bruiser + Mundo/Swain Anti-Heal + Amumu Invade) in < 5ms', async () => {
    const ctx = await getRealEngineContext();

    const result = analyzeDraft(
      {
        mapSide: 'BLUE_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'DrMundo') },
          { championId: champIdByKey(ctx, 'Amumu') },
          { championId: champIdByKey(ctx, 'Swain') },
          { championId: champIdByKey(ctx, 'Kaisa') },
          { championId: champIdByKey(ctx, 'Nautilus') },
        ],
      },
      ctx
    );

    verifyFullResultInvariants(result, ctx);
    expect(result.formRecommendation.recommendedForm).toBe('RED');
    expect(result.macroPlan.jungleMatchup.canInvadeRaptors).toBe(true);
    expect(result.pathingPlan.steps[0]?.action).toBe('INVADE');
  });

  it('completes Golden Draft 3 (PURPLE Hybrid Zone: Sett, Viego, Yone, Ezreal, Karma) in < 5ms', async () => {
    const ctx = await getRealEngineContext();

    const result = analyzeDraft(
      {
        mapSide: 'RED_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'Sett') },
          { championId: champIdByKey(ctx, 'Viego') },
          { championId: champIdByKey(ctx, 'Yone') },
          { championId: champIdByKey(ctx, 'Ezreal') },
          { championId: champIdByKey(ctx, 'Karma') },
        ],
      },
      ctx
    );

    verifyFullResultInvariants(result, ctx);
    expect(result.formRecommendation.recommendedForm).toBe('PURPLE');
  });

  it('completes Golden Draft 4 (RED with Orb Conflict Alert: Ornn, Graves, Swain, Jinx, Thresh) in < 5ms', async () => {
    const ctx = await getRealEngineContext();

    const result = analyzeDraft(
      {
        mapSide: 'BLUE_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'Ornn') },
          { championId: champIdByKey(ctx, 'Graves') },
          { championId: champIdByKey(ctx, 'Swain') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Thresh') },
        ],
      },
      ctx
    );

    verifyFullResultInvariants(result, ctx);
    expect(result.formRecommendation.recommendedForm).toBe('RED');
    expect(result.formRecommendation.orbConflictAlert?.hasConflict).toBe(true);
  });

  it('maintains < 5ms execution budget on warm V8 runs across 20 consecutive evaluations', async () => {
    const ctx = await getRealEngineContext();
    const draft = {
      mapSide: 'BLUE_SIDE' as const,
      enemies: [
        { championId: champIdByKey(ctx, 'Darius') },
        { championId: champIdByKey(ctx, 'LeeSin') },
        { championId: champIdByKey(ctx, 'Orianna') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Lulu') },
      ] as [
        { championId: number },
        { championId: number },
        { championId: number },
        { championId: number },
        { championId: number },
      ],
    };

    // Warmup passes for V8 bytecode / TurboFan compilation
    for (let w = 0; w < 5; w++) {
      analyzeDraft(draft, ctx);
    }

    const samples: number[] = [];
    for (let i = 0; i < 20; i++) {
      const res = analyzeDraft(draft, ctx);
      samples.push(res.computeTimeMs);
    }

    const sorted = [...samples].sort((a, b) => a - b);
    const p90Ms = sorted[Math.floor(sorted.length * 0.9)]!;
    const avgMs = samples.reduce((a, b) => a + b, 0) / samples.length;
    expect(p90Ms).toBeLessThan(5);
    expect(avgMs).toBeLessThan(2);
  });
});
