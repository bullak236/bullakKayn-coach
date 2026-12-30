import { describe, expect, it, vi } from 'vitest';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

vi.mock('@/lib/patchSync', () => ({
  syncPatchData: () => loadPatchFixtureBundle(),
}));

import { dynamic, POST } from '@/app/api/analyze/route';
import { champIdByKey, getRealEngineContext } from '@/engine/__tests__/testFixtures';

describe('POST /api/analyze', () => {
  it('forces dynamic execution and returns 200 DraftAnalysisResult for valid Golden Draft 1', async () => {
    expect(dynamic).toBe('force-dynamic');
    const ctx = await getRealEngineContext();

    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapSide: 'BLUE_SIDE',
        enemies: [
          { championId: champIdByKey(ctx, 'Darius') },
          { championId: champIdByKey(ctx, 'LeeSin') },
          { championId: champIdByKey(ctx, 'Orianna') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Lulu') },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.formRecommendation.recommendedForm).toBe('BLUE');
    expect(body.orderedBuild.secondCore.itemId).toBe(6695);
    expect(body.pathingPlan.priorityLane).toBe('BOT');
    expect(typeof body.computeTimeMs).toBe('number');
  });

  it('returns 400 Bad Request when payload fails DraftInputSchema validation', async () => {
    const badReq = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mapSide: 'BLUE_SIDE',
        enemies: [{ championId: 64 }], // Only 1 enemy instead of 5
      }),
    });

    const res = await POST(badReq);
    expect(res.status).toBe(400);
  });
});
