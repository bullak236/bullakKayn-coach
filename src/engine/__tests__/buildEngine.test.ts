import { describe, expect, it } from 'vitest';
import {
  ARMOR_PEN_ITEM_IDS,
  buildOrderedPlanAndRunes,
  HYDRA_ITEM_IDS,
  LIFELINE_ITEM_IDS,
} from '@/engine/buildEngine';
import { scoreDraftForm } from '@/engine/formScorer';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
} from '@/engine/roleResolver';
import type { EngineContext, OrderedBuildPlan } from '@/engine/types';
import { champIdByKey, getRealEngineContext } from './testFixtures';

function extractOrderedItemIds(plan: OrderedBuildPlan): number[] {
  return [
    plan.starter.itemId,
    plan.firstCore.itemId,
    plan.boots.itemId,
    plan.secondCore.itemId,
    plan.thirdSlot.itemId,
    plan.fourthSlot.itemId,
    plan.fifthSlot.itemId,
  ];
}

function assertBuildInvariants(plan: OrderedBuildPlan, ctx: EngineContext) {
  const validCatalogIds = new Set(ctx.items.map((i) => i.id));
  const ids = extractOrderedItemIds(plan);

  // 1. Exactly 7 unique items
  expect(ids).toHaveLength(7);
  expect(new Set(ids).size).toBe(7);

  // 2. Every primary item & alternative exists in normalized patch catalog (never disabled Opportunity 6701)
  const allSlots = [
    plan.starter,
    plan.firstCore,
    plan.boots,
    plan.secondCore,
    plan.thirdSlot,
    plan.fourthSlot,
    plan.fifthSlot,
  ];
  for (const slot of allSlots) {
    expect(validCatalogIds.has(slot.itemId)).toBe(true);
    expect(slot.itemId).not.toBe(6701);
    expect(slot.reason.length).toBeGreaterThan(10);
    expect(slot.alternatives.length).toBeLessThanOrEqual(2);
    for (const alt of slot.alternatives) {
      expect(validCatalogIds.has(alt.itemId)).toBe(true);
      expect(ids).not.toContain(alt.itemId);
    }
  }

  // 3. Exclusive group invariants: max 1 LIFELINE, max 1 ARMOR_PEN, max 1 HYDRA
  const lifelineCount = ids.filter((id) => LIFELINE_ITEM_IDS.has(id)).length;
  const armorPenCount = ids.filter((id) => ARMOR_PEN_ITEM_IDS.has(id)).length;
  const hydraCount = ids.filter((id) => HYDRA_ITEM_IDS.has(id)).length;

  expect(lifelineCount).toBeLessThanOrEqual(1);
  expect(armorPenCount).toBeLessThanOrEqual(1);
  expect(hydraCount).toBeLessThanOrEqual(1);
}

describe('buildEngine', () => {
  it('rushes Serpents Fang in secondCore for BLUE on Golden Draft 1 (Lulu + Orianna + Lee Sin shields) and validates runes', async () => {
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
    const form = scoreDraftForm(enemies, [], ctx.weights);
    expect(form.recommendedForm).toBe('BLUE');

    const { orderedBuild, runes, firstBackPlan } = buildOrderedPlanAndRunes(
      form.recommendedForm,
      enemies,
      [],
      ctx
    );

    assertBuildInvariants(orderedBuild, ctx);

    expect(orderedBuild.starter.itemId).toBe(1102); // Gustwalker
    expect(orderedBuild.secondCore.itemId).toBe(6695); // Serpent's Fang rushed!
    expect(orderedBuild.secondCore.reason).toMatch(/Lulu|Orianna/);

    // Verify First Back breakpoints match item-components catalog & firstCore recipe tree
    expect(firstBackPlan.firstCoreItemId).toBe(orderedBuild.firstCore.itemId);
    expect(firstBackPlan.tiers).toHaveLength(3);
    const compMap = new Map(ctx.itemComponents.map((c) => [c.id, c]));
    for (const tier of firstBackPlan.tiers) {
      expect(tier.components.length).toBeGreaterThanOrEqual(1);
      for (const comp of tier.components) {
        expect(compMap.get(comp.id)?.totalGold).toBe(comp.totalGold);
      }
      const sumGold = tier.components.reduce(
        (acc, c) => acc + c.totalGold * c.quantity,
        0
      );
      expect(tier.totalGold).toBe(sumGold);
    }

    const runeCatalogIds = new Set(ctx.runes.map((r) => r.id));
    expect(runeCatalogIds.has(runes.keystone.id)).toBe(true);
    expect(runes.keystone.isKeystone).toBe(true);
    for (const p of [...runes.primaryPerks, ...runes.secondaryPerks]) {
      expect(runeCatalogIds.has(p.id)).toBe(true);
      expect(p.isKeystone).toBe(false);
    }
  });

  it('builds RED anti-tank/anti-heal + Spirit Visage (avoiding double LIFELINE with Sterak) on Golden Draft 2', async () => {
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
    const form = scoreDraftForm(enemies, [], ctx.weights);
    expect(form.recommendedForm).toBe('RED');

    const { orderedBuild, runes } = buildOrderedPlanAndRunes(
      form.recommendedForm,
      enemies,
      [],
      ctx
    );

    assertBuildInvariants(orderedBuild, ctx);

    const ids = extractOrderedItemIds(orderedBuild);
    expect(orderedBuild.starter.itemId).toBe(1103); // Mosstomper
    expect(orderedBuild.boots.itemId).toBe(3111); // Mercury's Treads vs Amumu/Nautilus/AP
    expect(ids).toContain(3071); // Black Cleaver
    expect(ids).toContain(6609); // Chempunk Chainsword vs Mundo + Swain healing
    expect(ids).toContain(3065); // Spirit Visage vs heavy AP while respecting LIFELINE
    expect(runes.keystone.id).toBe(8010); // Conqueror
  });

  it('builds PURPLE hybrid Rhaast items (including 16.23.1 Endless Hunger / Voltaic / Serylda or Mortal) on Golden Draft 3', async () => {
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
    const form = scoreDraftForm(enemies, [], ctx.weights);
    expect(form.recommendedForm).toBe('PURPLE');

    const { orderedBuild, runes } = buildOrderedPlanAndRunes(
      form.recommendedForm,
      enemies,
      [],
      ctx
    );

    assertBuildInvariants(orderedBuild, ctx);

    const ids = extractOrderedItemIds(orderedBuild);
    expect(ids).toContain(2517); // Endless Hunger (Season 16 Rhaast/Purple powerhouse)
    expect(ids).toContain(6695); // Serpent's Fang vs Sett + Karma + Yone shields
    expect(runes.keystone.id).toBe(8010); // Conqueror
    expect(runes.secondaryTree).toBe('Domination');
  });

  it('switches BLUE armor-pen slot from Seryldas Grudge to Mortal Reminder when enemy healing exceeds threshold', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Aatrox') },
        { championId: champIdByKey(ctx, 'Nidalee') },
        { championId: champIdByKey(ctx, 'Ahri') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Soraka') },
      ],
      ctx
    );
    // Soraka(3) + Aatrox(3) + Nidalee(2) + Ahri(1) + Jinx(1) = 10 healing!
    const { orderedBuild } = buildOrderedPlanAndRunes('BLUE', enemies, [], ctx);
    assertBuildInvariants(orderedBuild, ctx);

    const ids = extractOrderedItemIds(orderedBuild);
    expect(ids).toContain(3033); // Mortal Reminder
    expect(ids).not.toContain(6694); // Never pairs Serylda + Mortal Reminder
  });

  it('prioritizes early Black Cleaver when optional allies are Full AD', async () => {
    const ctx = await getRealEngineContext();
    const enemies = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Ornn') },
        { championId: champIdByKey(ctx, 'LeeSin') },
        { championId: champIdByKey(ctx, 'Orianna') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Nautilus') },
      ],
      ctx
    );
    const allies = resolveAllyParticipants(
      [
        { championId: champIdByKey(ctx, 'Jayce'), role: 'TOP' },
        { championId: champIdByKey(ctx, 'Zed'), role: 'MID' },
        { championId: champIdByKey(ctx, 'Caitlyn'), role: 'ADC' },
        { championId: champIdByKey(ctx, 'Pyke'), role: 'SUPPORT' },
      ],
      ctx
    );

    const { orderedBuild } = buildOrderedPlanAndRunes('RED', enemies, allies, ctx);
    assertBuildInvariants(orderedBuild, ctx);
    expect(orderedBuild.firstCore.itemId).toBe(3071); // Black Cleaver rushed in firstCore!
  });
});
