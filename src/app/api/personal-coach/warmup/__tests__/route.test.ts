import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/personal-coach/warmup/route';

let tempRoot = '';
let prevProjectRoot: string | undefined;

beforeEach(async () => {
  prevProjectRoot = process.env.KAYN_PROJECT_ROOT;
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bullakkayn-warmup-api-'));
  process.env.KAYN_PROJECT_ROOT = tempRoot;
});

afterEach(async () => {
  if (prevProjectRoot === undefined) {
    delete process.env.KAYN_PROJECT_ROOT;
  } else {
    process.env.KAYN_PROJECT_ROOT = prevProjectRoot;
  }
  if (tempRoot) {
    await fs.rm(tempRoot, { recursive: true, force: true });
    tempRoot = '';
  }
});

describe('/api/personal-coach/warmup', () => {
  it('GET returns default stats, referenceTiers and disclaimer', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      stats: { soundEnabled: boolean; ghostEnabled: boolean };
      referenceTiers: unknown[];
      tierDisclaimer: string;
    };
    expect(body.stats.soundEnabled).toBe(false);
    expect(body.stats.ghostEnabled).toBe(true);
    expect(body.referenceTiers).toHaveLength(5);
    expect(body.tierDisclaimer.toLowerCase()).toContain('estimadas');
  });

  it('POST validates payloads and persists settings and sessions cleanly', async () => {
    const badRes = await POST(
      new Request('http://localhost/api/personal-coach/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'invalid' }),
      })
    );
    expect(badRes.status).toBe(400);

    const settingsRes = await POST(
      new Request('http://localhost/api/personal-coach/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_settings',
          ghostEnabled: false,
          soundEnabled: true,
        }),
      })
    );
    expect(settingsRes.status).toBe(200);
    const sBody = (await settingsRes.json()) as {
      stats: { ghostEnabled: boolean; soundEnabled: boolean };
    };
    expect(sBody.stats.ghostEnabled).toBe(false);
    expect(sBody.stats.soundEnabled).toBe(true);

    const recordRes = await POST(
      new Request('http://localhost/api/personal-coach/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_session',
          summary: {
            phase: 'PHASE_4',
            form: 'SHADOW_ASSASSIN',
            seed: 555,
            dailyDateKey: '2027-01-02',
            score: 1120,
            survivalSec: 74,
            avgReactionMs: 188,
            dodgeRate: 85,
            nearMisses: 5,
            hitsByKind: { LINEAR: 1, AOE_CIRCLE: 1, CONE: 1 },
            hitsDuringWCast: 0,
            qClutchDodges: 3,
            eWallCrosses: 2,
            flashSaves: 1,
            wAccuracy: 80,
            wqCombos: 4,
            smiteAttempts: [],
            avgSmiteErrorAbsHp: null,
            finalAdaptiveMult: 1.12,
            ghostFrames: [{ t: 0, x: 240, y: 270, e: 0 }],
          },
        }),
      })
    );
    expect(recordRes.status).toBe(200);
    const rBody = (await recordRes.json()) as {
      feedback: { isNewRecord: boolean; failureCategory: string };
      stats: { bestBySlot: Record<string, { score: number }> };
    };
    expect(rBody.feedback.isNewRecord).toBe(true);
    expect(rBody.stats.bestBySlot['PHASE_4::SHADOW_ASSASSIN']?.score).toBe(1120);
  });
});
