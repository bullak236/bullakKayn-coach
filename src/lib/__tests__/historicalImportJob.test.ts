import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  readImportJobState,
  runHistoricalImportJob,
} from '@/lib/historicalImportJob';
import { RiotRateLimiter } from '@/lib/riotOtpSync';
import { listPersonalMatches, saveRawAndUpsertMatches } from '@/lib/personalCoachStore';
import { normalizeRiotApiPersonalMatch } from '@/lib/personalMatchIngest';

const tempDirs: string[] = [];

async function makeTempDataDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-import-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

function buildMatchPayload(gameId: number, champId: number, puuid: string) {
  return {
    metadata: { matchId: `LA2_${gameId}` },
    info: {
      platformId: 'LA2',
      gameId,
      queueId: 420,
      mapId: 11,
      gameVersion: '16.24.846.9498',
      gameCreation: 1735600000000 + gameId,
      gameDuration: 1650,
      participants: [
        {
          participantId: 1,
          puuid,
          teamId: 100,
          championId: champId,
          championTransform: champId === 141 ? 1 : 0,
          teamPosition: 'JUNGLE',
          win: true,
          kills: 7,
          deaths: 2,
          assists: 5,
          totalMinionsKilled: 20,
          neutralMinionsKilled: 160,
          item0: 6699,
        },
        {
          participantId: 6,
          puuid: 'enemy-puuid',
          teamId: 200,
          championId: 64,
          teamPosition: 'JUNGLE',
          win: false,
          kills: 2,
          deaths: 7,
          assists: 3,
        },
      ],
    },
  };
}

function buildTimelinePayload() {
  return {
    info: {
      frames: [
        {
          timestamp: 600_000,
          participantFrames: {
            '1': { totalGold: 3400, currentGold: 500, xp: 4200, level: 7, minionsKilled: 6, jungleMinionsKilled: 66, position: { x: 4000, y: 4000 } },
            '6': { totalGold: 2900, currentGold: 100, xp: 3700, level: 6, minionsKilled: 4, jungleMinionsKilled: 56, position: { x: 9000, y: 9000 } },
          },
          events: [
            { type: 'ITEM_PURCHASED', timestamp: 220_000, participantId: 1, itemId: 1036 },
            { type: 'SKILL_LEVEL_UP', timestamp: 60_000, participantId: 1, skillSlot: 1 },
          ],
        },
      ],
    },
  };
}

describe('historicalImportJob', () => {
  it('pages through match-v5 ids, skips already-rich matches, persists checkpoints and completes', async () => {
    const dataDir = await makeTempDataDir();
    const puuid = 'test-puuid-123';

    // Seed LA2_1001 as already imported from RIOT_API with timeline
    const existing = normalizeRiotApiPersonalMatch({
      match: buildMatchPayload(1001, 141, puuid),
      timeline: buildTimelinePayload(),
      trackedPuuid: puuid,
    })!;
    await saveRawAndUpsertMatches(
      [{ match: existing, rawPayload: {}, source: 'RIOT_API' }],
      dataDir
    );

    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/ids?start=0&count=2')) {
        return new Response(JSON.stringify(['LA2_1001', 'LA2_1002']), { status: 200 });
      }
      if (url.includes('/ids?start=2&count=2')) {
        return new Response(JSON.stringify(['LA2_1003']), { status: 200 });
      }
      if (url.includes('/ids?start=4&count=2') || url.includes('/ids?start=3&count=2')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_1002')) {
        return new Response(JSON.stringify(buildMatchPayload(1002, 141, puuid)), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_1002/timeline')) {
        return new Response(JSON.stringify(buildTimelinePayload()), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_1003')) {
        // Non-Kayn match
        return new Response(JSON.stringify(buildMatchPayload(1003, 64, puuid)), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const fastLimiter = new RiotRateLimiter({ minIntervalMs: 0, maxTwoMinuteRequests: 500, sleepFn: async () => {} });
    const finalState = await runHistoricalImportJob({
      apiKey: 'RGAPI-test',
      puuid,
      region: 'americas',
      dataDir,
      pageSize: 2,
      fetchFn: mockFetch,
      rateLimiter: fastLimiter,
    });

    expect(finalState.status).toBe('COMPLETED');
    expect(finalState.exhausted).toBe(true);
    expect(finalState.totalIdsScanned).toBe(3);
    expect(finalState.skippedAlreadyRich).toBe(1);
    expect(finalState.kaynFound).toBe(1);
    expect(finalState.added).toBe(1);
    expect(requestedUrls.some((u) => u.includes('/ids?start=0&count=2&queue=420'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('/matches/LA2_1001'))).toBe(false);

    const savedState = await readImportJobState(dataDir);
    expect(savedState.status).toBe('COMPLETED');
    const stored = await listPersonalMatches(dataDir);
    expect(stored.map((m) => m.matchKey).sort()).toEqual(['LA2_1001', 'LA2_1002']);
  });

  it('pauses cleanly when shouldPause returns true and resumes from checkpoint', async () => {
    const dataDir = await makeTempDataDir();
    const puuid = 'test-puuid-resume';

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/ids?start=0&count=1')) {
        return new Response(JSON.stringify(['LA2_2001']), { status: 200 });
      }
      if (url.includes('/ids?start=1&count=1')) {
        return new Response(JSON.stringify(['LA2_2002']), { status: 200 });
      }
      if (url.includes('/ids?start=2&count=1')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_2001')) {
        return new Response(JSON.stringify(buildMatchPayload(2001, 141, puuid)), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_2001/timeline')) {
        return new Response(JSON.stringify(buildTimelinePayload()), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_2002')) {
        return new Response(JSON.stringify(buildMatchPayload(2002, 141, puuid)), { status: 200 });
      }
      if (url.endsWith('/matches/LA2_2002/timeline')) {
        return new Response(JSON.stringify(buildTimelinePayload()), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const fastLimiter = new RiotRateLimiter({ minIntervalMs: 0, maxTwoMinuteRequests: 500, sleepFn: async () => {} });
    let fetchedMatches = 0;
    const countingFetch: typeof fetch = async (input) => {
      if (String(input).endsWith('/matches/LA2_2001/timeline')) {
        fetchedMatches++;
      }
      return mockFetch(input);
    };
    const paused = await runHistoricalImportJob({
      apiKey: 'RGAPI-test',
      puuid,
      region: 'americas',
      dataDir,
      pageSize: 1,
      fetchFn: countingFetch,
      rateLimiter: fastLimiter,
      shouldPause: () => fetchedMatches >= 1,
    });

    expect(paused.status).toBe('PAUSED');
    expect(paused.pageStart).toBe(1);
    expect(paused.added).toBe(1);

    const resumed = await runHistoricalImportJob({
      apiKey: 'RGAPI-test',
      puuid,
      region: 'americas',
      dataDir,
      pageSize: 1,
      reset: false,
      fetchFn: mockFetch,
      rateLimiter: fastLimiter,
    });

    expect(resumed.status).toBe('COMPLETED');
    expect(resumed.added).toBe(2);
    expect(resumed.totalIdsScanned).toBe(2);
  });
});
