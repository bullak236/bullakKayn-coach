import { describe, expect, it } from 'vitest';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
} from '@/engine/roleResolver';
import { champIdByKey, getRealEngineContext } from './testFixtures';

describe('roleResolver', () => {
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
});
