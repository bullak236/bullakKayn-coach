import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  handleRiotKeyChanged,
  testGeminiApiConnection,
  testRiotApiConnection,
} from '@/lib/connectionVerifier';
import { listPersonalMatches, saveRawAndUpsertMatches } from '@/lib/personalCoachStore';
import { normalizeLcuPersonalMatch } from '@/lib/personalMatchIngest';

describe('connectionVerifier (Riot, Gemini AQ./AIza, PUUID re-resolution)', () => {
  let tempDataDir: string;

  beforeEach(async () => {
    tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-conn-verify-'));
  });

  afterEach(async () => {
    await fs.rm(tempDataDir, { recursive: true, force: true });
  });

  it('validates Riot API key via account-v1 or status-v4 using X-Riot-Token without leaking key or puuid', async () => {
    let seenHeader = '';
    let seenUrl = '';
    const okRes = await testRiotApiConnection({
      apiKey: 'DUMMY-RIOT-TOKEN',
      riotKeyType: 'PERSONAL',
      gameName: 'BullakTest',
      tagLine: 'LAS',
      region: 'americas',
      platform: 'la2',
      fetchFn: async (input, init) => {
        seenUrl = String(input);
        seenHeader = new Headers(init?.headers).get('X-Riot-Token') ?? '';
        return new Response(
          JSON.stringify({
            puuid: 'secret-puuid-123456',
            gameName: 'BullakTest',
            tagLine: 'LAS',
          }),
          { status: 200 }
        );
      },
    });
    expect(seenUrl).toContain('/riot/account/v1/accounts/by-riot-id/BullakTest/LAS');
    expect(seenHeader).toBe('DUMMY-RIOT-TOKEN');
    expect(okRes.ok).toBe(true);
    expect(okRes.accountLabel).toBe('BullakTest#LAS');
    expect(JSON.stringify(okRes)).not.toContain('DUMMY-RIOT-TOKEN');
    expect(JSON.stringify(okRes)).not.toContain('secret-puuid-123456');

    const expiredRes = await testRiotApiConnection({
      apiKey: 'DUMMY-RIOT-EXPIRED',
      riotKeyType: 'DEVELOPMENT',
      fetchFn: async () => new Response('Forbidden', { status: 403 }),
    });
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.expired).toBe(true);
    expect(expiredRes.message).toContain('24');
  });

  it('validates Gemini keys (AQ. and AIza) strictly via x-goog-api-key header, never query string', async () => {
    for (const sampleKey of ['AQ.SYNTHETIC-TEST', 'AIzaSYNTHETIC-TEST']) {
      let seenUrl = '';
      let seenHeader = '';
      const res = await testGeminiApiConnection({
        apiKey: sampleKey,
        fetchFn: async (input, init) => {
          seenUrl = String(input);
          seenHeader = new Headers(init?.headers).get('x-goog-api-key') ?? '';
          return new Response(
            JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash' }] }),
            { status: 200 }
          );
        },
      });
      expect(seenUrl).not.toContain('?key=');
      expect(seenUrl).toContain('generativelanguage.googleapis.com');
      expect(seenHeader).toBe(sampleKey);
      expect(res.ok).toBe(true);
      expect(JSON.stringify(res)).not.toContain(sampleKey);
    }
  });

  it('clears cached PUUIDs and re-resolves from Riot ID on key change without touching stored matches', async () => {
    const rawDetail = {
      gameId: 123456789,
      platformId: 'LA2',
      queueId: 420,
      mapId: 11,
      gameVersion: '16.24.642.1234',
      gameCreation: 1735500000000,
      gameDuration: 1500,
      participantIdentities: [{ participantId: 1, player: { summonerId: 111 } }],
      participants: [
        { participantId: 1, teamId: 100, championId: 141, stats: { win: true } },
      ],
    };
    const m = normalizeLcuPersonalMatch({
      gameDetail: rawDetail,
      timeline: null,
      localSummonerId: 111,
    })!;
    await saveRawAndUpsertMatches(
      [{ match: m, rawPayload: rawDetail, source: 'LCU' }],
      tempDataDir
    );

    const oldOtpCache = path.join(tempDataDir, 'cache', 'otp-puuids.json');
    await fs.mkdir(path.dirname(oldOtpCache), { recursive: true });
    await fs.writeFile(oldOtpCache, JSON.stringify({ old: { puuid: 'old-puuid' } }));

    const result = await handleRiotKeyChanged({
      dataDir: tempDataDir,
      apiKey: 'DUMMY-NEW-KEY',
      gameName: 'BullakTest',
      tagLine: 'LAS',
      region: 'americas',
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            puuid: 'new-encrypted-puuid-999',
            gameName: 'BullakTest',
            tagLine: 'LAS',
          }),
          { status: 200 }
        ),
    });

    expect(result.clearedOtpPuuidCache).toBe(true);
    expect(result.resolvedAccount?.gameName).toBe('BullakTest');
    const oldCacheStillExists = await fs.stat(oldOtpCache).then(() => true, () => false);
    expect(oldCacheStillExists).toBe(false);

    // Match history remains completely intact and un-duplicated
    const matches = await listPersonalMatches(tempDataDir);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.matchKey).toBe('LA2_123456789');
  });
});
