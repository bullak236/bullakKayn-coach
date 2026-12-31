import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  captureRankSnapshot,
  computeTotalLpIndex,
  readRankSnapshots,
} from '@/lib/rankTracker';
import { RiotRateLimiter } from '@/lib/riotOtpSync';

const tempDirs: string[] = [];

async function makeTempDataDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-rank-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('rankTracker', () => {
  it('computes monotonic totalLpIndex across tiers and divisions', () => {
    expect(computeTotalLpIndex('IRON', 'IV', 0)).toBe(0);
    expect(computeTotalLpIndex('GOLD', 'II', 99)).toBeLessThan(
      computeTotalLpIndex('GOLD', 'I', 0)
    );
    expect(computeTotalLpIndex('GOLD', 'I', 36)).toBeLessThan(
      computeTotalLpIndex('PLATINUM', 'IV', 0)
    );
    expect(computeTotalLpIndex('EMERALD', 'I', 50)).toBeLessThan(
      computeTotalLpIndex('DIAMOND', 'IV', 0)
    );
    expect(computeTotalLpIndex('MASTER', 'I', 120)).toBeLessThan(
      computeTotalLpIndex('GRANDMASTER', 'I', 400)
    );
  });

  it('captures SoloQ and Flex rank snapshots and deduplicates unchanged entries', async () => {
    const dataDir = await makeTempDataDir();
    let soloLp = 36;
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            queueType: 'RANKED_SOLO_5x5',
            tier: 'GOLD',
            rank: 'I',
            leaguePoints: soloLp,
            wins: 195,
            losses: 187,
          },
          {
            queueType: 'RANKED_FLEX_SR',
            tier: 'BRONZE',
            rank: 'IV',
            leaguePoints: 31,
            wins: 4,
            losses: 1,
          },
        ]),
        { status: 200 }
      );

    const fastLimiter = new RiotRateLimiter({ minIntervalMs: 0, maxTwoMinuteRequests: 500, sleepFn: async () => {} });

    const first = await captureRankSnapshot({
      apiKey: 'RGAPI-test',
      puuid: 'puuid-1',
      platform: 'la2',
      afterMatchKey: 'LA2_1',
      dataDir,
      fetchFn: mockFetch,
      rateLimiter: fastLimiter,
    });
    expect(first.added).toBe(2);

    // Same response again -> deduplicated
    const dup = await captureRankSnapshot({
      apiKey: 'RGAPI-test',
      puuid: 'puuid-1',
      platform: 'la2',
      afterMatchKey: 'LA2_1',
      dataDir,
      fetchFn: mockFetch,
      rateLimiter: fastLimiter,
    });
    expect(dup.added).toBe(0);

    // SoloQ LP changes -> only SoloQ snapshot added
    soloLp = 58;
    const changed = await captureRankSnapshot({
      apiKey: 'RGAPI-test',
      puuid: 'puuid-1',
      platform: 'la2',
      afterMatchKey: 'LA2_2',
      dataDir,
      fetchFn: mockFetch,
      rateLimiter: fastLimiter,
    });
    expect(changed.added).toBe(1);

    const all = await readRankSnapshots(dataDir);
    expect(all.filter((s) => s.queueType === 'RANKED_SOLO_5x5')).toHaveLength(2);
    expect(all.filter((s) => s.queueType === 'RANKED_FLEX_SR')).toHaveLength(1);
    expect(all.at(-1)?.leaguePoints).toBe(58);
    expect(all.at(-1)?.afterMatchKey).toBe('LA2_2');
  });
});
