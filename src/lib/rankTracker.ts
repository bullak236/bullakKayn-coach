import { resolveProjectDataDir } from '@/lib/dataDir';
import { defaultPersonalCoachRepository } from '@/lib/personalCoachRepository';
import {
  RankSnapshotSchema,
  type RankedQueueType,
  type RankSnapshot,
} from '@/lib/personalCoachSchemas';
import { RiotRateLimiter } from '@/lib/riotOtpSync';

const TIER_BASE: Readonly<Record<string, number>> = {
  IRON: 0,
  BRONZE: 400,
  SILVER: 800,
  GOLD: 1200,
  PLATINUM: 1600,
  EMERALD: 2000,
  DIAMOND: 2400,
  MASTER: 2800,
  GRANDMASTER: 3600,
  CHALLENGER: 4400,
};

const DIVISION_OFFSET: Readonly<Record<string, number>> = {
  IV: 0,
  III: 100,
  II: 200,
  I: 300,
};

export function computeTotalLpIndex(
  tier: string,
  rank: string,
  leaguePoints: number
): number {
  const t = tier.toUpperCase();
  const base = TIER_BASE[t] ?? 0;
  const lp = Math.max(0, Math.round(leaguePoints));
  if (t === 'MASTER' || t === 'GRANDMASTER' || t === 'CHALLENGER') {
    return base + lp;
  }
  const div = DIVISION_OFFSET[rank.toUpperCase()] ?? 0;
  return base + div + lp;
}

export function readRankSnapshots(
  dataDir = resolveProjectDataDir()
): Promise<RankSnapshot[]> {
  return defaultPersonalCoachRepository.readRankSnapshots(dataDir);
}

interface RawLeagueEntry {
  queueType?: string;
  tier?: string;
  rank?: string;
  leaguePoints?: number;
  wins?: number;
  losses?: number;
}

export async function captureRankSnapshot(params: {
  apiKey: string;
  puuid: string;
  platform: string;
  afterMatchKey?: string | null;
  dataDir?: string;
  fetchFn?: typeof fetch;
  rateLimiter?: RiotRateLimiter;
}): Promise<{ added: number; snapshots: RankSnapshot[]; warning: string | null }> {
  const apiKey = params.apiKey.trim();
  const puuid = params.puuid.trim();
  const platform = params.platform.trim().toLowerCase() || 'la2';
  const dataDir = params.dataDir ?? resolveProjectDataDir();

  if (!apiKey || !puuid) {
    return {
      added: 0,
      snapshots: await readRankSnapshots(dataDir),
      warning: 'Falta RIOT_API_KEY o PUUID para capturar rango y LP.',
    };
  }

  const limiter = params.rateLimiter ?? new RiotRateLimiter();
  const fetchFn = params.fetchFn ?? fetch;

  try {
    const url = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(
      puuid
    )}`;
    const entries =
      (await limiter.requestJson<RawLeagueEntry[]>(url, apiKey, fetchFn)) ?? [];

    const existing = await readRankSnapshots(dataDir);
    const latestByQueue = new Map<RankedQueueType, RankSnapshot>();
    for (const snap of existing) {
      latestByQueue.set(snap.queueType, snap);
    }

    const toAppend: RankSnapshot[] = [];
    const nowIso = new Date().toISOString();

    for (const entry of entries) {
      if (
        entry.queueType !== 'RANKED_SOLO_5x5' &&
        entry.queueType !== 'RANKED_FLEX_SR'
      ) {
        continue;
      }
      const tier = typeof entry.tier === 'string' ? entry.tier.toUpperCase() : '';
      const rank = typeof entry.rank === 'string' ? entry.rank.toUpperCase() : 'I';
      const leaguePoints = Math.max(0, Math.round(entry.leaguePoints ?? 0));
      const wins = Math.max(0, Math.round(entry.wins ?? 0));
      const losses = Math.max(0, Math.round(entry.losses ?? 0));
      if (!tier) continue;

      const prev = latestByQueue.get(entry.queueType);
      if (
        prev &&
        prev.tier === tier &&
        prev.rank === rank &&
        prev.leaguePoints === leaguePoints &&
        prev.wins === wins &&
        prev.losses === losses
      ) {
        continue;
      }

      const snap = RankSnapshotSchema.parse({
        id: `${entry.queueType}_${nowIso}_${wins}_${losses}_${leaguePoints}`,
        capturedAt: nowIso,
        queueType: entry.queueType,
        tier,
        rank,
        leaguePoints,
        wins,
        losses,
        totalLpIndex: computeTotalLpIndex(tier, rank, leaguePoints),
        afterMatchKey: params.afterMatchKey ?? null,
      });
      toAppend.push(snap);
      latestByQueue.set(entry.queueType, snap);
    }

    const finalSnapshots =
      toAppend.length > 0
        ? await defaultPersonalCoachRepository.appendRankSnapshots(toAppend, dataDir)
        : existing;

    return { added: toAppend.length, snapshots: finalSnapshots, warning: null };
  } catch (err) {
    return {
      added: 0,
      snapshots: await readRankSnapshots(dataDir),
      warning:
        err instanceof Error
          ? `No se pudo consultar rango en league-v4: ${err.message}`
          : 'No se pudo consultar rango en league-v4.',
    };
  }
}
