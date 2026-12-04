import { describe, expect, it } from 'vitest';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
  resolvePartialRoles,
} from '@/engine/roleResolver';
import { champIdByKey, getRealEngineContext } from './testFixtures';

describe('roleResolver & partial progressive draft solver', () => {
  it('assigns 5 unique coherent roles across heavy flex-pick drafts (Pantheon, Poppy, Gragas, Jinx, Lulu)', async () => {
    const ctx = await getRealEngineContext();

    const resolved = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Pantheon') },
        { championId: champIdByKey(ctx, 'Poppy') },
        { championId: champIdByKey(ctx, 'Gragas') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Lulu') },
      ],
      ctx
    );

    expect(resolved).toHaveLength(5);
    const assignedRoles = resolved.map((p) => p.role);
    expect(new Set(assignedRoles).size).toBe(5);

    const byKey = new Map(resolved.map((p) => [p.key, p]));
    expect(byKey.get('Jinx')?.role).toBe('ADC');
    expect(byKey.get('Lulu')?.role).toBe('SUPPORT');
    expect(byKey.get('Pantheon')?.role).toBe('MID');
    expect(['TOP', 'JUNGLE']).toContain(byKey.get('Poppy')?.role);
    expect(['TOP', 'JUNGLE']).toContain(byKey.get('Gragas')?.role);
    expect(resolved.every((p) => p.roleLockedByUser === false)).toBe(true);
  });

  it('strictly respects user-locked enemy roles and resolves remaining flex slots around them', async () => {
    const ctx = await getRealEngineContext();

    const resolved = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Pantheon'), role: 'JUNGLE' },
        { championId: champIdByKey(ctx, 'Poppy'), role: 'SUPPORT' },
        { championId: champIdByKey(ctx, 'Gragas') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Lulu') },
      ],
      ctx
    );

    const byKey = new Map(resolved.map((p) => [p.key, p]));
    expect(byKey.get('Pantheon')?.role).toBe('JUNGLE');
    expect(byKey.get('Pantheon')?.roleLockedByUser).toBe(true);
    expect(byKey.get('Poppy')?.role).toBe('SUPPORT');
    expect(byKey.get('Poppy')?.roleLockedByUser).toBe(true);
    expect(byKey.get('Gragas')?.role).toBe('TOP');
    expect(byKey.get('Lulu')?.role).toBe('MID');
    expect(byKey.get('Jinx')?.role).toBe('ADC');
  });

  it('applies deterministic fallback when an off-meta 5-marksman draft lacks explicit weights for leftover roles', async () => {
    const ctx = await getRealEngineContext();

    const resolved = resolveEnemyRoles(
      [
        { championId: champIdByKey(ctx, 'Vayne') },
        { championId: champIdByKey(ctx, 'Graves') },
        { championId: champIdByKey(ctx, 'Ezreal') },
        { championId: champIdByKey(ctx, 'Jinx') },
        { championId: champIdByKey(ctx, 'Ashe') },
      ],
      ctx
    );

    expect(new Set(resolved.map((p) => p.role)).size).toBe(5);
    const byKey = new Map(resolved.map((p) => [p.key, p]));
    expect(byKey.get('Graves')?.role).toBe('JUNGLE');
  });

  it('resolves optional allies (0..4) into unique non-Jungle roles by default', async () => {
    const ctx = await getRealEngineContext();

    expect(resolveAllyParticipants(undefined, ctx)).toEqual([]);

    const allies = resolveAllyParticipants(
      [
        { championId: champIdByKey(ctx, 'Leona') },
        { championId: champIdByKey(ctx, 'Orianna') },
      ],
      ctx
    );

    expect(allies).toHaveLength(2);
    expect(allies.find((a) => a.key === 'Leona')?.role).toBe('SUPPORT');
    expect(allies.find((a) => a.key === 'Orianna')?.role).toBe('MID');
  });

  it('places partial 2-pick botlane (Aphelios + Seraphine) directly into ADC and SUPPORT leaving TOP, JUNGLE, and MID null', async () => {
    const ctx = await getRealEngineContext();
    const aphelios = ctx.champions.find((c) => c.key === 'Aphelios')!;
    const seraphine = ctx.champions.find((c) => c.key === 'Seraphine')!;

    const partial = resolvePartialRoles(
      [aphelios, seraphine],
      ctx.championTags,
      {}
    );

    expect(partial.TOP).toBeNull();
    expect(partial.JUNGLE).toBeNull();
    expect(partial.MID).toBeNull();
    expect(partial.ADC).toEqual({
      championId: aphelios.championId,
      roleLockedByUser: false,
    });
    expect(partial.SUPPORT).toEqual({
      championId: seraphine.championId,
      roleLockedByUser: false,
    });
  });

  it('keeps Vayne locked in TOP across progressive picks while Jinx, Lulu, Lee Sin, and Orianna auto-sort around her', async () => {
    const ctx = await getRealEngineContext();
    const byKey = new Map(ctx.champions.map((c) => [c.key, c]));
    const vayne = byKey.get('Vayne')!;
    const jinx = byKey.get('Jinx')!;
    const lulu = byKey.get('Lulu')!;
    const leeSin = byKey.get('LeeSin')!;
    const orianna = byKey.get('Orianna')!;

    const locks = { [vayne.championId]: 'TOP' as const };

    // Step 1: Vayne picked and manually moved to TOP
    const step1 = resolvePartialRoles([vayne], ctx.championTags, locks);
    expect(step1.TOP).toEqual({
      championId: vayne.championId,
      roleLockedByUser: true,
    });
    expect(step1.ADC).toBeNull();

    // Step 2: Jinx and Lulu enter -> Vayne stays TOP, Jinx -> ADC, Lulu -> SUPPORT
    const step2 = resolvePartialRoles(
      [vayne, jinx, lulu],
      ctx.championTags,
      locks
    );
    expect(step2.TOP?.championId).toBe(vayne.championId);
    expect(step2.TOP?.roleLockedByUser).toBe(true);
    expect(step2.ADC?.championId).toBe(jinx.championId);
    expect(step2.SUPPORT?.championId).toBe(lulu.championId);
    expect(step2.JUNGLE).toBeNull();
    expect(step2.MID).toBeNull();

    // Step 3: Lee Sin and Orianna complete the draft -> all 5 roles cleanly filled with Vayne still TOP
    const step3 = resolvePartialRoles(
      [vayne, jinx, lulu, leeSin, orianna],
      ctx.championTags,
      locks
    );
    expect(step3.TOP?.championId).toBe(vayne.championId);
    expect(step3.JUNGLE?.championId).toBe(leeSin.championId);
    expect(step3.MID?.championId).toBe(orianna.championId);
    expect(step3.ADC?.championId).toBe(jinx.championId);
    expect(step3.SUPPORT?.championId).toBe(lulu.championId);
  });

  it('has accurate primary roleWeights across all 173 champions without alphabetical Meraki inversion', async () => {
    const ctx = await getRealEngineContext();
    expect(Object.keys(ctx.championTags).length).toBeGreaterThanOrEqual(170);

    const topRoleOf = (key: string) => {
      const weights = ctx.championTags[key]?.roleWeights ?? {};
      return Object.entries(weights).sort((a, b) => b[1] - a[1])[0]?.[0];
    };

    expect(topRoleOf('Aphelios')).toBe('ADC');
    expect(topRoleOf('Jinx')).toBe('ADC');
    expect(topRoleOf('Lulu')).toBe('SUPPORT');
    expect(topRoleOf('Seraphine')).toBe('SUPPORT');
    expect(topRoleOf('Senna')).toBe('SUPPORT');
    expect(topRoleOf('Taric')).toBe('SUPPORT');
    expect(topRoleOf('Malphite')).toBe('TOP');
    expect(topRoleOf('Shen')).toBe('TOP');
    expect(topRoleOf('Gwen')).toBe('TOP');
    expect(topRoleOf('Jax')).toBe('TOP');
    expect(topRoleOf('Rumble')).toBe('TOP');
    expect(topRoleOf('TwistedFate')).toBe('MID');
  });
});
