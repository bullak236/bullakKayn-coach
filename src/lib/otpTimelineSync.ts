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

const KaynOtpsFileSchema = z.object({
  schemaVersion: z.literal(1),
  players: z.array(
    z.object({
      gameName: z.string().min(1),
      tagLine: z.string().min(1),
      region: z.enum(['americas', 'europe', 'asia']),
      label: z.string().optional(),
    })
  ),
});

export interface OtpPoolTarget {
  otpTag: OtpTag;
  gameName: string;
  tagLine: string;
  region: 'americas' | 'europe' | 'asia';
}

export const OtpTimelinesCacheSchema = z.object({
  schemaVersion: z.literal(1),
  patchVersion: z.string().min(1),
  syncedAt: z.string().min(1),
  poolSize: z.number().int().positive().optional(),
  distinctOtpsCount: z.number().int().nonnegative().optional(),
  matches: z.array(
    z.object({
      otpTag: z.string().min(1),
      regionBucket: z.enum(['americas', 'europe', 'asia']).optional(),
      match: NormalizedPersonalMatchSchema,
    })
  ),
});

export type OtpTimelinesCacheFile = z.infer<typeof OtpTimelinesCacheSchema>;

function getOtpTimelinesPath(dataDir: string, patchVersion: string): string {
  return path.join(dataDir, 'cache', patchVersion, 'otp-timelines.json');
}

/**
 * Reads the configurable high-elo Kayn OTP pool from `data/kayn-otps.json`,
 * prioritizing Cesaroxx/Void first for continuity, and assigns anonymized tags
 * (`OTP_01`, `OTP_02`, ...) so no third-party Riot IDs persist in cache.
 */
export async function loadOtpPoolTargets(
  poolSize = 8,
  dataDir = resolveProjectDataDir()
): Promise<OtpPoolTarget[]> {
  const clamped = Math.min(18, Math.max(2, Math.round(poolSize)));
  const filePath = path.join(dataDir, 'kayn-otps.json');
  const raw = JSON.parse(await fs.readFile(filePath, 'utf-8'));
  const parsed = KaynOtpsFileSchema.parse(raw);

  const priorityOrder = [...parsed.players].sort((a, b) => {
    const rank = (name: string) =>
      name === 'Cesaroxx' ? 0 : name === 'Void' ? 1 : 2;
    return rank(a.gameName) - rank(b.gameName);
  });

  return priorityOrder.slice(0, clamped).map((p, idx) => ({
    otpTag: `OTP_${String(idx + 1).padStart(2, '0')}`,
    gameName: p.gameName,
    tagLine: p.tagLine,
    region: p.region,
  }));
}

export async function readCachedOtpTimelines(
  patchVersion: string,
  dataDir = resolveProjectDataDir()
): Promise<OtpTimelinesCacheFile | null> {
  const filePath = getOtpTimelinesPath(dataDir, patchVersion);
  try {
    await fs.access(filePath);
    return await readJsonSafe(
      filePath,
      OtpTimelinesCacheSchema,
      null as unknown as OtpTimelinesCacheFile
    );
  } catch {
    return null;
  }
}

/**
 * Fetches recent SoloQ Kayn matches + timelines for a configurable sample of
 * high-elo Kayn OTPs from `data/kayn-otps.json` respecting `RiotRateLimiter`.
 * Stores ZERO PUUIDs or third-party Riot IDs on disk.
 */
export async function syncOtpTimelines(params: {
  apiKey: string;
  patchVersion: string;
  dataDir?: string;
  poolSize?: number;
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
  const targets = await loadOtpPoolTargets(params.poolSize ?? 8, dataDir);
  const maxIds = Math.min(40, Math.max(5, params.maxIdsPerOtp ?? 20));
  const maxKayn = Math.min(15, Math.max(1, params.maxKaynPerOtp ?? 6));
  const limiter = params.rateLimiter ?? new RiotRateLimiter();
  const fetchFn = params.fetchFn ?? fetch;

  const collected: OtpCachedMatch[] = [];
  const seenKeys = new Set<string>();
  const distinctTags = new Set<string>();

  for (const target of targets) {
    const account = await limiter
      .requestJson<{ puuid?: string }>(
        `https://${target.region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
          target.gameName
        )}/${encodeURIComponent(target.tagLine)}`,
        apiKey,
        fetchFn
      )
      .catch(() => null);
    if (!account?.puuid) continue;

    const matchIds =
      (await limiter
        .requestJson<string[]>(
          `https://${target.region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
            account.puuid
          )}/ids?queue=420&start=0&count=${maxIds}`,
          apiKey,
          fetchFn
        )
        .catch(() => null)) ?? [];

    let foundForTarget = 0;
    for (const matchId of matchIds) {
      if (foundForTarget >= maxKayn) break;
      const key = `${target.otpTag}:${matchId.toUpperCase()}`;
      if (seenKeys.has(key)) continue;

      const matchDetail = await limiter
        .requestJson<unknown>(
          `https://${target.region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
            matchId
          )}`,
          apiKey,
          fetchFn
        )
        .catch(() => null);
      if (!matchDetail) continue;

      const info = (
        matchDetail as { info?: { participants?: Array<Record<string, unknown>> } }
      )?.info;
      const playedKayn = Array.isArray(info?.participants)
        ? info.participants.some(
            (p) =>
              p?.puuid === account.puuid &&
              Number(p?.championId) === KAYN_CHAMPION_ID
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
      distinctTags.add(target.otpTag);
      collected.push({
        otpTag: target.otpTag,
        regionBucket: target.region,
        match: normalized,
      });
      foundForTarget++;
    }
  }

  const file: OtpTimelinesCacheFile = OtpTimelinesCacheSchema.parse({
    schemaVersion: 1,
    patchVersion: params.patchVersion,
    syncedAt: new Date().toISOString(),
    poolSize: targets.length,
    distinctOtpsCount: distinctTags.size,
    matches: collected,
  });

  await atomicWriteJson(getOtpTimelinesPath(dataDir, params.patchVersion), file);
  return file;
}
