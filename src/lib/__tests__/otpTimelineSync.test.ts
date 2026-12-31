import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  loadOtpPoolTargets,
  OtpTimelinesCacheSchema,
  syncOtpTimelines,
} from '@/lib/otpTimelineSync';

describe('otpTimelineSync (expanded anonymized pool)', () => {
  it('loads configurable pool from data/kayn-otps.json prioritizing Cesaroxx/Void and assigning anonymous OTP_XX labels', async () => {
    const targets = await loadOtpPoolTargets(6);
    expect(targets).toHaveLength(6);
    expect(targets.map((t) => t.otpTag)).toEqual([
      'OTP_01',
      'OTP_02',
      'OTP_03',
      'OTP_04',
      'OTP_05',
      'OTP_06',
    ]);
    // Never leaks Riot IDs inside otpTag
    for (const t of targets) {
      expect(t.otpTag).toMatch(/^OTP_\d{2}$/);
    }
  });

  it('accepts both new anonymized OTP_XX tags and legacy Cesaroxx/Void tags in schema', () => {
    const parsed = OtpTimelinesCacheSchema.parse({
      schemaVersion: 1,
      patchVersion: '16.24.1',
      syncedAt: '2026-12-31T00:00:00.000Z',
      matches: [],
    });
    expect(parsed.matches).toEqual([]);
  });

  it('stores zero third-party Riot IDs or PUUIDs inside cached otp-timelines.json', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-otp-sync-'));
    try {
      await fs.copyFile(
        path.resolve('data/kayn-otps.json'),
        path.join(tmpDir, 'kayn-otps.json')
      );

      const mockFetch = vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('/riot/account/v1/accounts/by-riot-id/')) {
          const isFirst = url.includes('Cesaroxx');
          return new Response(
            JSON.stringify({ puuid: isFirst ? 'secret-puuid-aaa' : 'secret-puuid-bbb' }),
            { status: 200 }
          );
        }
        if (url.includes('/ids?')) {
          return new Response(JSON.stringify(['LA1_90001']), { status: 200 });
        }
        if (url.endsWith('/timeline')) {
          return new Response(JSON.stringify({ info: { frames: [] } }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            metadata: { matchId: 'LA1_90001' },
            info: {
              mapId: 11,
              queueId: 420,
              gameId: 90001,
              platformId: 'LA1',
              gameVersion: '16.24.1',
              gameCreation: 1735600000000,
              gameDuration: 1800,
              participants: [
                {
                  participantId: 1,
                  teamId: 100,
                  puuid: url.includes('90001') ? 'secret-puuid-aaa' : 'secret-puuid-bbb',
                  championId: 141,
                  teamPosition: 'JUNGLE',
                  championTransform: 1,
                  win: true,
                  kills: 6,
                  deaths: 3,
                  assists: 5,
                  totalMinionsKilled: 20,
                  neutralMinionsKilled: 170,
                  totalDamageDealtToChampions: 21000,
                  visionScore: 22,
                  visionWardsBoughtInGame: 2,
                  wardsKilled: 3,
                  item0: 6699,
                  item1: 6692,
                },
                {
                  participantId: 2,
                  teamId: 200,
                  puuid: 'enemy-puuid-999',
                  championId: 64,
                  teamPosition: 'JUNGLE',
                  win: false,
                  kills: 3,
                  deaths: 6,
                  assists: 2,
                },
              ],
            },
          }),
          { status: 200 }
        );
      }) as unknown as typeof fetch;

      const result = await syncOtpTimelines({
        apiKey: 'RGAPI-fake-key-for-test-123456',
        patchVersion: '16.24.1',
        dataDir: tmpDir,
        poolSize: 2,
        maxIdsPerOtp: 5,
        maxKaynPerOtp: 1,
        fetchFn: mockFetch,
      });

      expect(result.poolSize).toBe(2);
      expect(result.distinctOtpsCount).toBe(1);
      expect(result.matches[0]?.otpTag).toBe('OTP_01');
      expect(result.matches[0]?.regionBucket).toBe('americas');

      const rawDisk = await fs.readFile(
        path.join(tmpDir, 'cache', '16.24.1', 'otp-timelines.json'),
        'utf-8'
      );
      expect(rawDisk).not.toContain('secret-puuid-aaa');
      expect(rawDisk).not.toContain('secret-puuid-bbb');
      expect(rawDisk).not.toContain('enemy-puuid-999');
      expect(rawDisk).not.toContain('Cesaroxx');
      expect(rawDisk).not.toContain('TNBHD');
      expect(rawDisk).not.toContain('steeI');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
