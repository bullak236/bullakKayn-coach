import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { WarmupSessionSummary } from '@/engine/warmup/types';
import {
  readWarmupStats,
  recordWarmupSession,
  updateWarmupSettings,
} from '@/lib/warmupStore';

const tempDirs: string[] = [];

async function makeTempDataDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bullakkayn-warmup-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function makeSummary(overrides: Partial<WarmupSessionSummary> = {}): WarmupSessionSummary {
  return {
    phase: 'PHASE_3',
    form: 'RHAAST',
    seed: 99,
    dailyDateKey: null,
    score: 1000,
    survivalSec: 65,
    avgReactionMs: 185,
    dodgeRate: 84,
    nearMisses: 3,
    hitsByKind: { LINEAR: 1, AOE_CIRCLE: 1, CONE: 1 },
    hitsDuringWCast: 1,
    qClutchDodges: 2,
    eWallCrosses: 1,
    flashSaves: 1,
    wAccuracy: 70,
    wqCombos: 2,
    smiteAttempts: [],
    avgSmiteErrorAbsHp: null,
    finalAdaptiveMult: 1.0,
    ghostFrames: [
      { t: 0, x: 240, y: 270, e: 0 },
      { t: 100, x: 260, y: 270, e: 0 },
    ],
    ...overrides,
  };
}

describe('warmupStore', () => {
  it('returns safe defaults when warmup-stats.json does not exist yet', async () => {
    const dir = await makeTempDataDir();
    const stats = await readWarmupStats(dir);
    expect(stats.soundEnabled).toBe(false);
    expect(stats.ghostEnabled).toBe(true);
    expect(stats.keybinds.flash).toBe('D');
    expect(stats.keybinds.smite).toBe('F');
    expect(stats.keybinds.moveMode).toBe('RIGHT_CLICK');
    expect(stats.recentSessions).toEqual([]);
  });

  it('saves ghost replay on new record without overwriting it on a worse run, and tracks daily history', async () => {
    const dir = await makeTempDataDir();

    const first = await recordWarmupSession(
      makeSummary({
        score: 1200,
        dailyDateKey: '2027-01-02',
        ghostFrames: [
          { t: 0, x: 240, y: 270, e: 0 },
          { t: 100, x: 300, y: 250, e: 1 },
        ],
      }),
      dir
    );
    expect(first.feedback.isNewRecord).toBe(true);
    expect(first.stats.bestBySlot['PHASE_3::RHAAST']?.score).toBe(1200);
    expect(first.stats.bestBySlot['PHASE_3::RHAAST']?.ghostFrames).toHaveLength(2);
    expect(first.stats.dailyHistory['2027-01-02']?.bestScore).toBe(1200);

    // Worse run must NOT overwrite best score or best ghost replay
    const second = await recordWarmupSession(
      makeSummary({
        score: 850,
        dailyDateKey: '2027-01-02',
        ghostFrames: [{ t: 0, x: 100, y: 100, e: 0 }],
      }),
      dir
    );
    expect(second.feedback.isNewRecord).toBe(false);
    expect(second.stats.bestBySlot['PHASE_3::RHAAST']?.score).toBe(1200);
    expect(second.stats.bestBySlot['PHASE_3::RHAAST']?.ghostFrames[1]?.x).toBe(300);
    expect(second.stats.dailyHistory['2027-01-02']?.bestScore).toBe(1200);
    expect(second.stats.dailyHistory['2027-01-02']?.attempts).toBe(2);
    // recentSessions never duplicates ghostFrames
    expect(second.stats.recentSessions).toHaveLength(2);
    expect('ghostFrames' in second.stats.recentSessions[0]!).toBe(false);
  });

  it('caps recentSessions at 50 entries and updates keybinds atomically', async () => {
    const dir = await makeTempDataDir();
    for (let i = 0; i < 55; i++) {
      await recordWarmupSession(makeSummary({ score: 500 + i }), dir);
    }
    const afterRuns = await readWarmupStats(dir);
    expect(afterRuns.recentSessions).toHaveLength(50);

    const updated = await updateWarmupSettings(
      {
        soundEnabled: true,
        ghostEnabled: false,
        keybinds: { flash: 'F', smite: 'D', moveMode: 'FOLLOW_CURSOR' },
      },
      dir
    );
    expect(updated.soundEnabled).toBe(true);
    expect(updated.ghostEnabled).toBe(false);
    expect(updated.keybinds.flash).toBe('F');
    expect(updated.keybinds.smite).toBe('D');
    expect(updated.keybinds.moveMode).toBe('FOLLOW_CURSOR');
  });
});
