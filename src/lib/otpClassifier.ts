import type {
  ItemStaticData,
  KaynForm,
  OtpFormAggregate,
  OtpMetaStats,
  OtpTopItemStat,
  OtpTopKeystoneStat,
  RuneStaticData,
} from '@/engine/types';

export type KaynMatchClassification = KaynForm | 'UNTRANSFORMED' | 'NOT_KAYN';

export interface RawMatchV5Participant {
  puuid?: string;
  championId: number;
  championTransform?: number;
  win: boolean;
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  perks?: {
    styles?: Array<{
      style?: number;
      selections?: Array<{ perk?: number }>;
    }>;
  };
}

export interface RawMatchV5ForOtp {
  metadata: {
    matchId: string;
  };
  info: {
    gameDuration: number;
    gameVersion: string;
    queueId?: number;
    participants: RawMatchV5Participant[];
  };
  trackedPuuid?: string;
}

const KAYN_CHAMPION_ID = 141;
const MIN_VALID_MATCH_DURATION_SECONDS = 900;
const ENDLESS_HUNGER_ITEM_ID = 2517;
const JUNGLE_PET_ITEM_IDS = new Set([1101, 1102, 1103, 1105, 1106, 1107]);

// Pure defensive tank item IDs (including items with 0 AD omitted from AD-focused catalogs)
const KNOWN_PURE_TANK_ITEM_IDS = new Set([
  2502, // Unending Despair
  2504, // Kaenic Rookern
  3065, // Spirit Visage
  3068, // Sunfire Aegis
  3075, // Thornmail
  3083, // Warmog's Armor
  3084, // Heartsteel
  3110, // Frozen Heart
  3143, // Randuin's Omen
  3742, // Dead Man's Plate
  4401, // Force of Nature
  6664, // Hollow Radiance
  6665, // Jak'Sho, The Protean
]);

function extractFinalSlotItemIds(p: RawMatchV5Participant): number[] {
  const slots = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5];
  const ids: number[] = [];
  for (const val of slots) {
    if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
      ids.push(val);
    }
  }
  return ids;
}

function isPureTankItem(itemId: number, item?: ItemStaticData): boolean {
  if (KNOWN_PURE_TANK_ITEM_IDS.has(itemId)) return true;
  if (!item) return false;
  if (item.tags.includes('Boots') || JUNGLE_PET_ITEM_IDS.has(itemId)) {
    return false;
  }
  return (
    item.stats.ad === 0 &&
    item.stats.lethality === 0 &&
    (item.stats.armor >= 40 || item.stats.mr >= 40 || item.stats.hp >= 500)
  );
}

export function classifyKaynMatchParticipant(
  participant: RawMatchV5Participant,
  gameDurationSeconds: number,
  itemsById: ReadonlyMap<number, ItemStaticData>
): KaynMatchClassification {
  if (participant.championId !== KAYN_CHAMPION_ID) {
    return 'NOT_KAYN';
  }

  const transform = participant.championTransform ?? 0;
  if (
    gameDurationSeconds < MIN_VALID_MATCH_DURATION_SECONDS ||
    (transform !== 1 && transform !== 2)
  ) {
    return 'UNTRANSFORMED';
  }

  if (transform === 2) {
    return 'BLUE';
  }

  // transform === 1 (Rhaast): differentiate PURPLE (Lethality/Burst Rhaast) vs RED (Bruiser Rhaast)
  const itemIds = extractFinalSlotItemIds(participant);
  let lethalityCount = 0;
  let hasEndlessHunger = false;
  let hasPureTank = false;

  for (const id of itemIds) {
    const meta = itemsById.get(id);
    if ((meta?.stats.lethality ?? 0) > 0) {
      lethalityCount++;
    }
    if (id === ENDLESS_HUNGER_ITEM_ID || meta?.name === 'Endless Hunger') {
      hasEndlessHunger = true;
    }
    if (isPureTankItem(id, meta)) {
      hasPureTank = true;
    }
  }

  if (lethalityCount >= 2) {
    return 'PURPLE';
  }

  if (lethalityCount >= 1 && hasEndlessHunger && !hasPureTank) {
    return 'PURPLE';
  }

  return 'RED';
}

export function toMajorMinorPatchPrefix(patchVersion: string): string {
  const parts = patchVersion.trim().split('.');
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0]}.${parts[1]}.`;
  }
  return `${patchVersion.trim()}.`;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function extractPrimaryKeystoneId(p: RawMatchV5Participant): number | null {
  const perk = p.perks?.styles?.[0]?.selections?.[0]?.perk;
  return typeof perk === 'number' && Number.isInteger(perk) && perk > 0
    ? perk
    : null;
}

export interface AggregateOtpMatchesParams {
  matches: readonly RawMatchV5ForOtp[];
  itemsById: ReadonlyMap<number, ItemStaticData>;
  runesById: ReadonlyMap<number, RuneStaticData>;
  patchVersion: string;
  scannedOtpsCount: number;
  syncedAt?: string;
}

interface FormWorkingBucket {
  games: number;
  wins: number;
  itemCounts: Map<number, { games: number; wins: number }>;
  keystoneCounts: Map<number, { games: number; wins: number }>;
}

function createEmptyBucket(): FormWorkingBucket {
  return {
    games: 0,
    wins: 0,
    itemCounts: new Map(),
    keystoneCounts: new Map(),
  };
}

export function aggregateOtpMatches({
  matches,
  itemsById,
  runesById,
  patchVersion,
  scannedOtpsCount,
  syncedAt,
}: AggregateOtpMatchesParams): OtpMetaStats {
  const patchPrefix = toMajorMinorPatchPrefix(patchVersion);
  const seenMatchIds = new Set<string>();

  const buckets: Record<KaynForm, FormWorkingBucket> = {
    BLUE: createEmptyBucket(),
    RED: createEmptyBucket(),
    PURPLE: createEmptyBucket(),
  };

  let discardedUntransformedCount = 0;

  for (const match of matches) {
    const matchId = match.metadata?.matchId;
    if (!matchId || seenMatchIds.has(matchId)) continue;
    seenMatchIds.add(matchId);

    if (!match.info.gameVersion?.startsWith(patchPrefix)) {
      continue;
    }

    const kaynParticipant = match.trackedPuuid
      ? match.info.participants.find(
          (p) =>
            p.puuid === match.trackedPuuid && p.championId === KAYN_CHAMPION_ID
        )
      : match.info.participants.find((p) => p.championId === KAYN_CHAMPION_ID);

    if (!kaynParticipant) continue;

    const classification = classifyKaynMatchParticipant(
      kaynParticipant,
      match.info.gameDuration,
      itemsById
    );

    if (classification === 'NOT_KAYN') continue;
    if (classification === 'UNTRANSFORMED') {
      discardedUntransformedCount++;
      continue;
    }

    const bucket = buckets[classification];
    bucket.games++;
    if (kaynParticipant.win) {
      bucket.wins++;
    }

    // Count distinct completed core items (exclude boots, jungle pets, and cheap components < 2000g)
    const distinctItems = new Set(extractFinalSlotItemIds(kaynParticipant));
    for (const itemId of distinctItems) {
      if (JUNGLE_PET_ITEM_IDS.has(itemId)) continue;
      const itemMeta = itemsById.get(itemId);
      if (!itemMeta) continue;
      if (itemMeta.tags.includes('Boots') || itemMeta.totalGold < 2_000) {
        continue;
      }

      const prev = bucket.itemCounts.get(itemId) ?? { games: 0, wins: 0 };
      prev.games++;
      if (kaynParticipant.win) prev.wins++;
      bucket.itemCounts.set(itemId, prev);
    }

    const keystoneId = extractPrimaryKeystoneId(kaynParticipant);
    if (keystoneId && runesById.has(keystoneId)) {
      const prevK = bucket.keystoneCounts.get(keystoneId) ?? {
        games: 0,
        wins: 0,
      };
      prevK.games++;
      if (kaynParticipant.win) prevK.wins++;
      bucket.keystoneCounts.set(keystoneId, prevK);
    }
  }

  const totalAnalyzedMatches =
    buckets.BLUE.games + buckets.RED.games + buckets.PURPLE.games;

  const finalizeForm = (form: KaynForm): OtpFormAggregate => {
    const b = buckets[form];
    const winrate =
      b.games > 0 ? roundOneDecimal((b.wins / b.games) * 100) : 0;
    const pickShare =
      totalAnalyzedMatches > 0
        ? roundOneDecimal((b.games / totalAnalyzedMatches) * 100)
        : 0;

    const topItems: OtpTopItemStat[] = Array.from(b.itemCounts.entries())
      .map(([itemId, counts]) => {
        const meta = itemsById.get(itemId)!;
        return {
          itemId,
          itemName: meta.name,
          iconUrl: meta.iconUrl,
          games: counts.games,
          wins: counts.wins,
          winrate: roundOneDecimal((counts.wins / counts.games) * 100),
          pickRate: roundOneDecimal((counts.games / b.games) * 100),
        };
      })
      .sort((a, bItem) => bItem.games - a.games || bItem.winrate - a.winrate)
      .slice(0, 5);

    const topKeystones: OtpTopKeystoneStat[] = Array.from(
      b.keystoneCounts.entries()
    )
      .map(([runeId, counts]) => {
        const meta = runesById.get(runeId)!;
        return {
          runeId,
          runeName: meta.name,
          iconUrl: meta.iconUrl,
          games: counts.games,
          wins: counts.wins,
          winrate: roundOneDecimal((counts.wins / counts.games) * 100),
        };
      })
      .sort((a, bRune) => bRune.games - a.games || bRune.winrate - a.winrate)
      .slice(0, 2);

    return {
      form,
      games: b.games,
      wins: b.wins,
      winrate,
      pickShare,
      topItems,
      topKeystones,
    };
  };

  return {
    patchVersion,
    patchPrefix,
    syncedAt: syncedAt ?? new Date().toISOString(),
    scannedOtpsCount,
    totalAnalyzedMatches,
    discardedUntransformedCount,
    forms: {
      BLUE: finalizeForm('BLUE'),
      RED: finalizeForm('RED'),
      PURPLE: finalizeForm('PURPLE'),
    },
  };
}
