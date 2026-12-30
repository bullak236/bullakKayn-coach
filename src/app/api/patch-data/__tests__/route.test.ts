import { describe, expect, it, vi } from 'vitest';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

vi.mock('@/lib/patchSync', () => ({
  syncPatchData: () => loadPatchFixtureBundle(),
}));

import { dynamic, GET } from '@/app/api/patch-data/route';

describe('GET /api/patch-data', () => {
  it('forces dynamic rendering and returns full normalized patch payload + mapNodes', async () => {
    expect(dynamic).toBe('force-dynamic');

    const response = await GET();
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(typeof body.patchVersion).toBe('string');
    expect(['SYNCED', 'PARTIAL_MERAKI_FALLBACK']).toContain(body.dataFreshness);
    expect(body.minimapUrl).toBe(
      `https://ddragon.leagueoflegends.com/cdn/${body.patchVersion}/img/map/map11.png`
    );
    expect(body.championCount).toBe(body.champions.length);
    expect(body.itemCount).toBe(body.items.length);
    expect(body.runeCount).toBe(body.runes.length);
    expect(body.championCount).toBeGreaterThanOrEqual(168);
    expect(body.itemCount).toBeGreaterThanOrEqual(30);
    expect(body.runeCount).toBeGreaterThanOrEqual(60);
    expect(body.mapNodes.mapId).toBe(11);
    expect(Object.keys(body.mapNodes.nodes)).toHaveLength(17);
  }, 30_000);
});
