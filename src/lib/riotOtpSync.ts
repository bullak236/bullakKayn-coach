import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type {
  ItemStaticData,
  KaynOtpEntry,
  OtpMetaStats,
  OtpPuuidCacheMap,
  OtpStatsApiResponse,
  PatchMeta,
  RuneStaticData,
} from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import {
  aggregateOtpMatches,
  toMajorMinorPatchPrefix,
  type RawMatchV5ForOtp,
} from '@/lib/otpClassifier';
import { syncPatchData } from '@/lib/patchSync';
import {
  ItemStaticDataSchema,
  KaynOtpListFileSchema,
  OtpMetaStatsSchema,
  OtpPuuidCacheMapSchema,
  PatchMetaSchema,
  RuneStaticDataSchema,
} from '@/lib/schemas';

export interface RiotRateLimiterOptions {
  minIntervalMs?: number;
  maxTwoMinuteRequests?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Enforces Riot Personal/Development API rate limits (<= ~17.2 req/s and <= 95 req/2min)
 * plus automatic Retry-After backoff on HTTP 429 responses.
 */
export class RiotRateLimiter {
  private readonly minIntervalMs: number;
  private readonly maxTwoMinRequests: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private lastRequestAt = 0;
  private readonly timestamps: number[] = [];

  constructor(options: RiotRateLimiterOptions = {}) {
    // 58ms spacing -> <= 17.24 req/s (safely under 20 req/s personal key cap)
    this.minIntervalMs = options.minIntervalMs ?? 58;
    this.maxTwoMinRequests = options.maxTwoMinuteRequests ?? 95;
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  async requestJson<T>(
    url: string,
    apiKey: string,
    fetchFn: typeof fetch = fetch,
    maxRetries = 3
  ): Promise<T | null> {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await this.waitForSlot();

      const res = await fetchFn(url, {
        method: 'GET',
        headers: {
          'X-Riot-Token': apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 429) {
        const retryAfterRaw = Number(res.headers.get('Retry-After') ?? '2');
        const waitMs =
          Number.isFinite(retryAfterRaw) && retryAfterRaw > 0
            ? Math.ceil(retryAfterRaw * 1_000)
            : 2_000;
        await this.sleepFn(waitMs);
        continue;
      }

      if (res.status === 404) {
        return null;
      }

      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `Riot API rechazó RIOT_API_KEY (HTTP ${res.status}). Verificá que la clave esté vigente en .env.local.`
        );
      }

      if (!res.ok) {
        throw new Error(`Riot API HTTP ${res.status} en ${url}`);
      }

      return (await res.json()) as T;
    }

    throw new Error(`Riot API excedió reintentos por rate-limit (429) en ${url}`);
  }

  private async waitForSlot(): Promise<void> {
    const now = Date.now();
    // Prune timestamps older than 120s
    while (this.timestamps.length > 0 && now - this.timestamps[0]! >= 120_000) {
      this.timestamps.shift();
    }

    if (this.timestamps.length >= this.maxTwoMinRequests) {
      const oldest = this.timestamps[0]!;
      const waitWindowMs = Math.max(50, 120_100 - (now - oldest));
      await this.sleepFn(waitWindowMs);
    }

    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < this.minIntervalMs) {
      await this.sleepFn(this.minIntervalMs - elapsed);
    }

    const stamp = Date.now();
    this.lastRequestAt = stamp;
    this.timestamps.push(stamp);
  }
}

function makeOtpCacheKey(entry: KaynOtpEntry): string {
  return `${entry.region}:${entry.gameName.trim().toLowerCase()}#${entry.tagLine
    .trim()
    .toLowerCase()}`;
}

async function readLocalCachedPatchSnapshot(dataDir: string): Promise<{
  meta: PatchMeta;
  items: ItemStaticData[];
  runes: RuneStaticData[];
}> {
  const cacheRoot = path.join(dataDir, 'cache');
  const entries = await fs.readdir(cacheRoot, { withFileTypes: true }).catch(() => []);
  const versionDirs = entries
    .filter((d) => d.isDirectory() && /^\d+\.\d+/.test(d.name))
    .map((d) => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  for (const ver of versionDirs) {
    try {
      const dir = path.join(cacheRoot, ver);
      const [rawMeta, rawItems, rawRunes] = await Promise.all([
        fs.readFile(path.join(dir, 'meta.json'), 'utf-8'),
        fs.readFile(path.join(dir, 'items.normalized.json'), 'utf-8'),
        fs.readFile(path.join(dir, 'runes.normalized.json'), 'utf-8'),
      ]);
      return {
        meta: PatchMetaSchema.parse(JSON.parse(rawMeta)),
        items: z.array(ItemStaticDataSchema).parse(JSON.parse(rawItems)),
        runes: z.array(RuneStaticDataSchema).parse(JSON.parse(rawRunes)),
      };
    } catch {
      // Try next cached version directory
    }
  }

  // Fallback to syncPatchData only if no local cache folder exists at all
  const synced = await syncPatchData({ cacheRootDir: cacheRoot });
  return {
    meta: synced.meta,
    items: synced.items,
    runes: synced.runes,
  };
}

export async function readCachedOtpStats(
  dataDir = resolveProjectDataDir(),
  explicitPatchVersion?: string
): Promise<OtpMetaStats | null> {
  try {
    let patchVersion = explicitPatchVersion;
    if (!patchVersion) {
      const snap = await readLocalCachedPatchSnapshot(dataDir);
      patchVersion = snap.meta.patchVersion;
    }
    const filePath = path.join(
      dataDir,
      'cache',
      patchVersion,
      'otp-stats.json'
    );
    const raw = await fs.readFile(filePath, 'utf-8');
    return OtpMetaStatsSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function getOtpStatsStatusSnapshot(
  dataDir = resolveProjectDataDir()
): Promise<OtpStatsApiResponse> {
  const snap = await readLocalCachedPatchSnapshot(dataDir);
  const stats = await readCachedOtpStats(dataDir, snap.meta.patchVersion);
  return {
    synced: stats !== null,
    patchVersion: snap.meta.patchVersion,
    hasRiotApiKey: Boolean(getRuntimeSecret('RIOT_API_KEY')),
    hasGeminiApiKey: Boolean(getRuntimeSecret('GEMINI_API_KEY')),
    stats,
  };
}

export interface SyncRiotOtpOptions {
  apiKey?: string;
  dataDir?: string;
  fetchFn?: typeof fetch;
  rateLimiter?: RiotRateLimiter;
  matchesPerPlayer?: number;
  onProgress?: (msg: string) => void;
}

export async function syncRiotOtpStats(
  options: SyncRiotOtpOptions = {}
): Promise<OtpMetaStats> {
  const apiKey = (options.apiKey ?? getRuntimeSecret('RIOT_API_KEY')).trim();
  if (!apiKey) {
    throw new Error(
      'Falta configurar RIOT_API_KEY en .env.local. Copiá .env.example a .env.local y agregá tu Personal API Key de Riot Developer Portal.'
    );
  }

  const dataDir = options.dataDir ?? resolveProjectDataDir();
  const fetchFn = options.fetchFn ?? fetch;
  const limiter = options.rateLimiter ?? new RiotRateLimiter();
  const matchesPerPlayer = options.matchesPerPlayer ?? 20;

  const [otpFileRaw, patchSnap] = await Promise.all([
    fs.readFile(path.join(dataDir, 'kayn-otps.json'), 'utf-8'),
    readLocalCachedPatchSnapshot(dataDir),
  ]);

  const otpList = KaynOtpListFileSchema.parse(JSON.parse(otpFileRaw));
  const patchVersion = patchSnap.meta.patchVersion;
  const patchPrefix = toMajorMinorPatchPrefix(patchVersion);
  const itemsById = new Map(patchSnap.items.map((i) => [i.id, i]));
  const runesById = new Map(patchSnap.runes.map((r) => [r.id, r]));

  // Load cached PUUIDs from data/cache/otp-puuids.json
  const puuidCachePath = path.join(dataDir, 'cache', 'otp-puuids.json');
  let puuidCache: OtpPuuidCacheMap = {};
  try {
    const rawCache = await fs.readFile(puuidCachePath, 'utf-8');
    puuidCache = OtpPuuidCacheMapSchema.parse(JSON.parse(rawCache));
  } catch {
    puuidCache = {};
  }

  let puuidCacheDirty = false;
  const collectedMatches: RawMatchV5ForOtp[] = [];
  const fetchedMatchCache = new Map<string, RawMatchV5ForOtp | null>();
  let scannedOtpsCount = 0;

  for (const player of otpList.players) {
    const key = makeOtpCacheKey(player);
    let puuid = puuidCache[key]?.puuid;

    if (!puuid) {
      const accountUrl = `https://${player.region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
        player.gameName
      )}/${encodeURIComponent(player.tagLine)}`;

      const account = await limiter.requestJson<{ puuid?: string }>(
        accountUrl,
        apiKey,
        fetchFn
      );
      if (!account?.puuid) {
        options.onProgress?.(
          `[skip] No se encontró Riot ID ${player.gameName}#${player.tagLine} (${player.region})`
        );
        continue;
      }

      puuid = account.puuid;
      puuidCache[key] = {
        puuid,
        gameName: player.gameName,
        tagLine: player.tagLine,
        region: player.region,
        cachedAt: new Date().toISOString(),
      };
      puuidCacheDirty = true;
    }

    scannedOtpsCount++;
    options.onProgress?.(
      `[${scannedOtpsCount}/${otpList.players.length}] Consultando SoloQ de ${player.gameName}#${player.tagLine}...`
    );

    const matchIdsUrl = `https://${player.region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
      puuid
    )}/ids?queue=420&start=0&count=${matchesPerPlayer}`;

    const matchIds =
      (await limiter.requestJson<string[]>(matchIdsUrl, apiKey, fetchFn)) ?? [];

    for (const matchId of matchIds) {
      let matchDetail = fetchedMatchCache.get(matchId);
      if (matchDetail === undefined) {
        const detailUrl = `https://${player.region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
          matchId
        )}`;
        matchDetail = await limiter.requestJson<RawMatchV5ForOtp>(
          detailUrl,
          apiKey,
          fetchFn
        );
        fetchedMatchCache.set(matchId, matchDetail);
      }

      if (!matchDetail?.info?.gameVersion) continue;

      // In match-v5, match IDs are ordered newest-first; once we hit an older major.minor patch we can stop early for this player
      if (!matchDetail.info.gameVersion.startsWith(patchPrefix)) {
        continue;
      }

      const playedKayn = matchDetail.info.participants?.some(
        (p) => p.puuid === puuid && p.championId === 141
      );
      if (!playedKayn) continue;

      collectedMatches.push({
        ...matchDetail,
        trackedPuuid: puuid,
      });
    }
  }

  if (puuidCacheDirty) {
    await fs.mkdir(path.dirname(puuidCachePath), { recursive: true });
    await fs.writeFile(
      puuidCachePath,
      JSON.stringify(puuidCache, null, 2),
      'utf-8'
    );
  }

  const aggregated = OtpMetaStatsSchema.parse(
    aggregateOtpMatches({
      matches: collectedMatches,
      itemsById,
      runesById,
      patchVersion,
      scannedOtpsCount,
    })
  );

  const statsOutPath = path.join(
    dataDir,
    'cache',
    patchVersion,
    'otp-stats.json'
  );
  await fs.mkdir(path.dirname(statsOutPath), { recursive: true });
  await fs.writeFile(
    statsOutPath,
    JSON.stringify(aggregated, null, 2),
    'utf-8'
  );

  return aggregated;
}
