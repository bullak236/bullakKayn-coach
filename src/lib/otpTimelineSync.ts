import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { OtpCachedMatch, OtpTag } from '@/engine/otpComparisonEngine';
import type { ItemStaticData } from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';
import { NormalizedPersonalMatchSchema } from '@/lib/personalCoachSchemas';
import { normalizeRiotApiPersonalMatch } from '@/lib/personalMatchIngest';
import { RiotRateLimiter } from '@/lib/riotOtpSync';

const KAYN_CHAMPION_ID = 141;

const OTP_TARGETS: ReadonlyArray<{
  otpTag: OtpTag;
  gameName: string;
  tagLine: string;
  region: 'americas';
}> = [
  { otpTag: 'Cesaroxx', gameName: 'Cesaroxx', tagLine: 'TNBHD', region: 'americas' },
  { otpTag: 'Void', gameName: 'Void', tagLine: 'steeI', region: 'americas' },
];

export const OtpTimelinesCacheSchema = z.object({
  schemaVersion: z.literal(1),
  patchVersion: z.string().min(1),
  syncedAt: z.string().min(1),
  matches: z.array(
    z.object({
      otpTag: z.enum(['Cesaroxx', 'Void']),
      match: NormalizedPersonalMatchSchema,
    })
  ),
});

export type OtpTimelinesCacheFile = z.infer<typeof OtpTimelinesCacheSchema>;

function getOtpTimelinesPath(dataDir: string, patchVersion: string): string {
  return path.join(dataDir, 'cache', patchVersion, 'otp-timelines.json');
}

export async function readCachedOtpTimelines(
  patchVersion: string,
  dataDir = resolveProjectDataDir()
): Promise<OtpTimelinesCacheFile | null> {
  const filePath = getOtpTimelinesPath(dataDir, patchVersion);
  try {
    await fs.access(filePath);
    return await readJsonSafe(filePath, OtpTimelinesCacheSchema, null as unknown as OtpTimelinesCacheFile);
  } catch {
    return null;
  }
}

/**
 * Fetches recent SoloQ Kayn matches + full timelines for Cesaroxx#TNBHD and
 * Void#steeI into `data/cache/{version}/otp-timelines.json`. Stores ZERO PUUIDs
 * or third-party summoner names.
 */
export async function syncOtpTimelines(params: {
  apiKey: string;
  patchVersion: string;
  dataDir?: string;
  maxIdsPerOtp?: number;
  maxKaynPerOtp?: number;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  fetchFn?: typeof fetch;
  rateLimiter?: RiotRateLimiter;
}): Promise<OtpTimelinesCacheFile> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error('Falta RIOT_API_KEY para sincronizar timelines de OTPs.');
  }
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const maxIds = Math.min(40, Math.max(5, params.maxIdsPerOtp ?? 25));
  const maxKayn = Math.min(20, Math.max(1, params.maxKaynPerOtp ?? 10));
  const limiter = params.rateLimiter ?? new RiotRateLimiter();
  const fetchFn = params.fetchFn ?? fetch;

  const collected: OtpCachedMatch[] = [];
  const seenKeys = new Set<string>();

  for (const target of OTP_TARGETS) {
    const account = await limiter.requestJson<{ puuid?: string }>(
      `https://${target.region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
        target.gameName
      )}/${encodeURIComponent(target.tagLine)}`,
      apiKey,
      fetchFn
    );
    if (!account?.puuid) continue;

    const matchIds =
      (await limiter.requestJson<string[]>(
        `https://${target.region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
          account.puuid
        )}/ids?queue=420&start=0&count=${maxIds}`,
        apiKey,
        fetchFn
      )) ?? [];

    let foundForTarget = 0;
    for (const matchId of matchIds) {
      if (foundForTarget >= maxKayn) break;
      const key = `${target.otpTag}:${matchId.toUpperCase()}`;
      if (seenKeys.has(key)) continue;

      const matchDetail = await limiter.requestJson<unknown>(
        `https://${target.region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
          matchId
        )}`,
        apiKey,
        fetchFn
      );
      if (!matchDetail) continue;

      const info = (matchDetail as { info?: { participants?: Array<Record<string, unknown>> } })
        ?.info;
      const playedKayn = Array.isArray(info?.participants)
        ? info.participants.some(
            (p) => p?.puuid === account.puuid && Number(p?.championId) === KAYN_CHAMPION_ID
          )
        : false;
      if (!playedKayn) continue;

      const timeline = await limiter
        .requestJson<unknown>(
          `https://${target.region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
            matchId
          )}/timeline`,
          apiKey,
          fetchFn
        )
        .catch(() => null);

      const normalized = normalizeRiotApiPersonalMatch({
        match: matchDetail,
        timeline,
        trackedPuuid: account.puuid,
        itemsById: params.itemsById,
      });
      if (!normalized) continue;

      seenKeys.add(key);
      collected.push({ otpTag: target.otpTag, match: normalized });
      foundForTarget++;
    }
  }

  const file: OtpTimelinesCacheFile = OtpTimelinesCacheSchema.parse({
    schemaVersion: 1,
    patchVersion: params.patchVersion,
    syncedAt: new Date().toISOString(),
    matches: collected,
  });

  await atomicWriteJson(getOtpTimelinesPath(dataDir, params.patchVersion), file);
  return file;
}
