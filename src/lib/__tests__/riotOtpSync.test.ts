import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  readCachedOtpStats,
  RiotRateLimiter,
  syncRiotOtpStats,
} from '@/lib/riotOtpSync';
import { GET as getOtpStatsRoute } from '@/app/api/otp-stats/route';
import { POST as postOtpSyncRoute } from '@/app/api/otp-stats/sync/route';

describe('riotOtpSync, rate-limiter & API resilience without keys', () => {
  let tempDir: string;
  const prevRiotKey = process.env.RIOT_API_KEY;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevDataDir = process.env.KAYN_DATA_DIR;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-otp-sync-'));
    // Copy versioned offline patch fixtures into isolated temp data dir (no data/cache dependency)
    const fixtureDir = path.resolve('src/test-fixtures/patch');
    const targetCacheDir = path.join(tempDir, 'cache', '16.24.1');
    await fs.mkdir(targetCacheDir, { recursive: true });
    const fileMap: ReadonlyArray<[string, string]> = [
      ['meta.json', 'meta.json'],
      ['champions.json', 'champions.normalized.json'],
      ['items.json', 'items.normalized.json'],
      ['runes.json', 'runes.normalized.json'],
    ];
    for (const [srcFile, dstFile] of fileMap) {
      await fs.copyFile(
        path.join(fixtureDir, srcFile),
        path.join(targetCacheDir, dstFile)
      );
    }
    await fs.writeFile(
      path.join(tempDir, 'kayn-otps.json'),
      JSON.stringify({
        schemaVersion: 1,
        players: [
          {
            gameName: 'Karasmai',
            tagLine: 'NA1',
            region: 'americas',
            label: 'NA Challenger Kayn OTP',
          },
        ],
      }),
      'utf-8'
    );
    process.env.KAYN_DATA_DIR = tempDir;
    delete process.env.RIOT_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(async () => {
    if (prevRiotKey === undefined) delete process.env.RIOT_API_KEY;
    else process.env.RIOT_API_KEY = prevRiotKey;

    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;

    if (prevDataDir === undefined) delete process.env.KAYN_DATA_DIR;
    else process.env.KAYN_DATA_DIR = prevDataDir;

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('returns synced=false cleanly on GET /api/otp-stats and 400 with setup instructions on POST /api/otp-stats/sync when RIOT_API_KEY is missing', async () => {
    const cached = await readCachedOtpStats(tempDir, '16.24.1');
    expect(cached).toBeNull();

    const getRes = await getOtpStatsRoute();
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.synced).toBe(false);
    expect(getBody.hasRiotApiKey).toBe(false);
    expect(getBody.hasGeminiApiKey).toBe(false);
    expect(getBody.stats).toBeNull();

    const syncRes = await postOtpSyncRoute();
    expect(syncRes.status).toBe(400);
    const syncBody = await syncRes.json();
    expect(syncBody.error).toContain('RIOT_API_KEY');
    expect(syncBody.error).toContain('.env.local');
  });

  it('respects 429 Retry-After in RiotRateLimiter, caches PUUIDs in otp-puuids.json, filters current patch Kayn SoloQ matches, and writes otp-stats.json', async () => {
    let accountLookups = 0;
    let rateLimitedOnce = false;
    let sleepTotalMs = 0;

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/riot/account/v1/accounts/by-riot-id/')) {
        accountLookups++;
        if (!rateLimitedOnce) {
          rateLimitedOnce = true;
          return new Response('Rate limit exceeded', {
            status: 429,
            headers: { 'Retry-After': '1' },
          });
        }
        return new Response(
          JSON.stringify({
            puuid: 'puuid-karasmai-1234567890',
            gameName: 'Karasmai',
            tagLine: 'NA1',
          }),
          { status: 200 }
        );
      }

      if (url.includes('/lol/match/v5/matches/by-puuid/')) {
        return new Response(
          JSON.stringify(['NA1_1001', 'NA1_1002', 'NA1_OLD_PATCH']),
          { status: 200 }
        );
      }

      if (url.endsWith('/NA1_1001')) {
        return new Response(
          JSON.stringify({
            metadata: { matchId: 'NA1_1001' },
            info: {
              gameDuration: 1740,
              gameVersion: '16.24.642.999',
              queueId: 420,
              participants: [
                {
                  puuid: 'puuid-karasmai-1234567890',
                  championId: 141,
                  championTransform: 2,
                  win: true,
                  item0: 6697,
                  item1: 6695,
                  item2: 6694,
                  item3: 3158,
                  perks: { styles: [{ selections: [{ perk: 8128 }] }] },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      if (url.endsWith('/NA1_1002')) {
        // Non-Kayn autofill game -> filtered out
        return new Response(
          JSON.stringify({
            metadata: { matchId: 'NA1_1002' },
            info: {
              gameDuration: 1800,
              gameVersion: '16.24.642.999',
              queueId: 420,
              participants: [
                {
                  puuid: 'puuid-karasmai-1234567890',
                  championId: 234, // Viego
                  championTransform: 0,
                  win: true,
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      // Previous patch -> filtered out
      return new Response(
        JSON.stringify({
          metadata: { matchId: 'NA1_OLD_PATCH' },
          info: {
            gameDuration: 1800,
            gameVersion: '16.22.500.111',
            queueId: 420,
            participants: [
              {
                puuid: 'puuid-karasmai-1234567890',
                championId: 141,
                championTransform: 1,
                win: true,
              },
            ],
          },
        }),
        { status: 200 }
      );
    };

    const limiter = new RiotRateLimiter({
      minIntervalMs: 1,
      sleepFn: async (ms) => {
        sleepTotalMs += ms;
      },
    });

    const stats = await syncRiotOtpStats({
      apiKey: 'RGAPI-fake-key',
      dataDir: tempDir,
      fetchFn: fakeFetch,
      rateLimiter: limiter,
      matchesPerPlayer: 20,
    });

    // Retried 429 after sleeping >= 1000ms
    expect(accountLookups).toBe(2);
    expect(sleepTotalMs).toBeGreaterThanOrEqual(1_000);
    expect(stats.totalAnalyzedMatches).toBe(1);
    expect(stats.forms.BLUE.games).toBe(1);

    // 2nd sync reuses cached PUUID from data/cache/otp-puuids.json (zero new account-v1 calls!)
    await syncRiotOtpStats({
      apiKey: 'RGAPI-fake-key',
      dataDir: tempDir,
      fetchFn: fakeFetch,
      rateLimiter: limiter,
      matchesPerPlayer: 20,
    });
    expect(accountLookups).toBe(2);
  });
});
