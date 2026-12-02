import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type {
  ChampionStaticData,
  ChampionTagsOverridesCatalog,
  DataFreshness,
  ItemStaticData,
  PatchMeta,
  Role,
  RuneStaticData,
} from '@/engine/types';
import {
  extractItemStatsFromDDragon,
  resolveOrbProfile,
  stripMarkupToPlainText,
} from '@/lib/orbResolver';
import { resolveProjectDataDir } from '@/lib/dataDir';
import {
  CDragonChampionSummarySchema,
  CDragonPerksSchema,
  ChampionStaticDataSchema,
  ChampionTagsOverridesFileSchema,
  DDragonChampionsResponseSchema,
  DDragonItemsResponseSchema,
  DDragonRunesResponseSchema,
  DDragonVersionsSchema,
  ItemStaticDataSchema,
  MerakiChampionsMapSchema,
  MerakiItemsMapSchema,
  PatchMetaSchema,
  RuneStaticDataSchema,
} from '@/lib/schemas';

const DDRAGON_BASE = 'https://ddragon.leagueoflegends.com';
const CDRAGON_V1_BASE =
  'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1';
const MERAKI_EN_BASE =
  'https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US';

const DUPLICATE_JUNGLE_PET_IDS = new Set([1105, 1106, 1107]);
const CANONICAL_JUNGLE_PET_IDS = new Set([1101, 1102, 1103]);

export interface SyncPatchOptions {
  cacheRootDir?: string;
  overridesFilePath?: string;
  fetchImpl?: typeof fetch;
  forceRefresh?: boolean;
  merakiTimeoutMs?: number;
}

export interface SyncedPatchBundle {
  meta: PatchMeta;
  champions: ChampionStaticData[];
  items: ItemStaticData[];
  runes: RuneStaticData[];
}

const inFlightByDir = new Map<string, Promise<SyncedPatchBundle>>();

export async function syncPatchData(
  options: SyncPatchOptions = {}
): Promise<SyncedPatchBundle> {
  const cacheRootDir =
    options.cacheRootDir ?? path.join(resolveProjectDataDir(), 'cache');

  if (!options.forceRefresh && !options.fetchImpl) {
    const existingInFlight = inFlightByDir.get(cacheRootDir);
    if (existingInFlight) {
      return existingInFlight;
    }
    const promise = executeSyncPatchData(cacheRootDir, options).finally(() => {
      inFlightByDir.delete(cacheRootDir);
    });
    inFlightByDir.set(cacheRootDir, promise);
    return promise;
  }

  return executeSyncPatchData(cacheRootDir, options);
}

async function executeSyncPatchData(
  cacheRootDir: string,
  options: SyncPatchOptions
): Promise<SyncedPatchBundle> {
  const fetchFn = options.fetchImpl ?? fetch;
  const merakiTimeoutMs = options.merakiTimeoutMs ?? 12_000;
  const overridesFilePath =
    options.overridesFilePath ??
    path.join(resolveProjectDataDir(), 'champion-tags-overrides.json');

  const version = await resolveLatestPatchVersion(fetchFn, cacheRootDir);
  const versionDir = path.join(cacheRootDir, version);

  if (!options.forceRefresh) {
    const cached = await tryReadValidVersionCache(versionDir);
    if (cached) {
      return cached;
    }
  }

  const overrides = await tryLoadOverrides(overridesFilePath);

  // Parallel upstream fetch (async-parallel)
  const [
    ddChampionsRaw,
    ddItemsRaw,
    ddRunesRaw,
    cdSummaryRaw,
    cdPerksRaw,
    merakiResult,
  ] = await Promise.all([
    fetchJson(`${DDRAGON_BASE}/cdn/${version}/data/en_US/champion.json`, fetchFn),
    fetchJson(`${DDRAGON_BASE}/cdn/${version}/data/en_US/item.json`, fetchFn),
    fetchJson(
      `${DDRAGON_BASE}/cdn/${version}/data/en_US/runesReforged.json`,
      fetchFn
    ),
    fetchJson(`${CDRAGON_V1_BASE}/champion-summary.json`, fetchFn),
    fetchJson(`${CDRAGON_V1_BASE}/perks.json`, fetchFn),
    fetchMerakiWithFallback(fetchFn, cacheRootDir, merakiTimeoutMs),
  ]);

  const ddChampions = DDragonChampionsResponseSchema.parse(ddChampionsRaw);
  const ddItems = DDragonItemsResponseSchema.parse(ddItemsRaw);
  const ddRunes = DDragonRunesResponseSchema.parse(ddRunesRaw);
  const cdSummary = CDragonChampionSummarySchema.parse(cdSummaryRaw);
  const cdPerks = CDragonPerksSchema.parse(cdPerksRaw);

  // Build O(1) lookup maps (js-index-maps)
  const cdragonById = new Map(
    cdSummary.filter((entry) => entry.id > 0).map((entry) => [entry.id, entry])
  );
  const cdragonPerksById = new Map(cdPerks.map((perk) => [perk.id, perk]));
  const merakiChampsByNumericId = new Map<
    number,
    z.infer<typeof MerakiChampionsMapSchema>[string]
  >();
  if (merakiResult.champions) {
    for (const entry of Object.values(merakiResult.champions)) {
      merakiChampsByNumericId.set(entry.id, entry);
    }
  }

  // 1. Normalize Champions
  const champions: ChampionStaticData[] = Object.values(ddChampions.data)
    .map((ddChamp) => {
      const numericId = Number(ddChamp.key);
      const cdEntry = cdragonById.get(numericId);
      const merakiEntry =
        merakiResult.champions?.[ddChamp.id] ??
        merakiChampsByNumericId.get(numericId);

      const resolvedChampionId = cdEntry?.id ?? numericId;
      const roles = resolveChampionRoles(
        merakiEntry?.positions ?? [],
        cdEntry?.roles ?? [],
        ddChamp.tags
      );

      const orbProfile = resolveOrbProfile({
        key: ddChamp.id,
        attackRange: ddChamp.stats.attackrange,
        attackType: merakiEntry?.attackType,
        override: overrides[ddChamp.id]?.orbProfileOverride,
      });

      const normalizedChamp: ChampionStaticData = {
        championId: resolvedChampionId,
        key: ddChamp.id,
        name: ddChamp.name,
        iconUrl: `${DDRAGON_BASE}/cdn/${version}/img/champion/${ddChamp.image.full}`,
        attackRange: ddChamp.stats.attackrange,
        orbProfile,
        roles,
        baseStats: {
          hp: ddChamp.stats.hp,
          hpPerLevel: ddChamp.stats.hpperlevel,
          armor: ddChamp.stats.armor,
          armorPerLevel: ddChamp.stats.armorperlevel,
          mr: ddChamp.stats.spellblock,
        },
        resource: ddChamp.partype || merakiEntry?.resource || 'None',
      };

      return ChampionStaticDataSchema.parse(normalizedChamp);
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // 2. Filter & Normalize Items (Map 11 relevant for Kayn)
  const items: ItemStaticData[] = [];
  for (const [rawId, ddItem] of Object.entries(ddItems.data)) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id < 1000 || id >= 10000) continue;
    if (!ddItem.name.trim()) continue;
    if (DUPLICATE_JUNGLE_PET_IDS.has(id)) continue;
    if (!ddItem.maps['11']) continue;
    if (!ddItem.gold.purchasable || ddItem.inStore === false) continue;
    if (ddItem.requiredChampion || ddItem.requiredAlly) continue;

    const stats = extractItemStatsFromDDragon(ddItem.description, ddItem.stats);

    if (
      !isKaynRelevantItem({
        id,
        name: ddItem.name,
        totalGold: ddItem.gold.total,
        tags: ddItem.tags,
        into: ddItem.into,
        stats,
      })
    ) {
      continue;
    }

    const merakiItem = merakiResult.items?.[rawId];
    const passiveDescription = buildItemPassiveDescription(ddItem, merakiItem);

    items.push(
      ItemStaticDataSchema.parse({
        id,
        name: ddItem.name,
        iconUrl: `${DDRAGON_BASE}/cdn/${version}/img/item/${ddItem.image.full}`,
        totalGold: ddItem.gold.total,
        stats,
        tags: ddItem.tags,
        passiveDescription,
      })
    );
  }
  items.sort((a, b) => a.id - b.id);

  // 3. Normalize Runes
  const runes: RuneStaticData[] = [];
  for (const tree of ddRunes) {
    tree.slots.forEach((slot, slotIndex) => {
      for (const rune of slot.runes) {
        const cdPerk = cdragonPerksById.get(rune.id);
        runes.push(
          RuneStaticDataSchema.parse({
            id: rune.id,
            name: cdPerk?.name || rune.name,
            tree: tree.name,
            isKeystone: slotIndex === 0,
            iconUrl: `${DDRAGON_BASE}/cdn/img/${rune.icon}`,
          })
        );
      }
    });
  }

  const meta: PatchMeta = PatchMetaSchema.parse({
    patchVersion: version,
    dataFreshness: merakiResult.dataFreshness,
    minimapUrl: `${DDRAGON_BASE}/cdn/${version}/img/map/map11.png`,
    syncedAt: new Date().toISOString(),
    championCount: champions.length,
    itemCount: items.length,
    runeCount: runes.length,
  });

  // Persist normalized snapshot to disk
  await fs.mkdir(versionDir, { recursive: true });
  await Promise.all([
    fs.writeFile(
      path.join(versionDir, 'champions.normalized.json'),
      JSON.stringify(champions, null, 2),
      'utf-8'
    ),
    fs.writeFile(
      path.join(versionDir, 'items.normalized.json'),
      JSON.stringify(items, null, 2),
      'utf-8'
    ),
    fs.writeFile(
      path.join(versionDir, 'runes.normalized.json'),
      JSON.stringify(runes, null, 2),
      'utf-8'
    ),
    fs.writeFile(
      path.join(versionDir, 'meta.json'),
      JSON.stringify(meta, null, 2),
      'utf-8'
    ),
  ]);

  return { meta, champions, items, runes };
}

async function resolveLatestPatchVersion(
  fetchFn: typeof fetch,
  cacheRootDir: string
): Promise<string> {
  try {
    const rawVersions = await fetchJson(
      `${DDRAGON_BASE}/api/versions.json`,
      fetchFn
    );
    const versions = DDragonVersionsSchema.parse(rawVersions);
    const latest = versions[0];
    if (!latest) {
      throw new Error('Empty versions list from Data Dragon');
    }
    return latest;
  } catch (err) {
    // Offline fallback: locate newest existing cached version folder
    const entries = await fs.readdir(cacheRootDir, { withFileTypes: true }).catch(() => []);
    const versionDirs = entries
      .filter((d) => d.isDirectory() && /^\d+\.\d+/.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

    if (versionDirs[0]) {
      return versionDirs[0];
    }
    throw err;
  }
}

async function tryReadValidVersionCache(
  versionDir: string
): Promise<SyncedPatchBundle | null> {
  try {
    const [metaRaw, champsRaw, itemsRaw, runesRaw] = await Promise.all([
      fs.readFile(path.join(versionDir, 'meta.json'), 'utf-8'),
      fs.readFile(path.join(versionDir, 'champions.normalized.json'), 'utf-8'),
      fs.readFile(path.join(versionDir, 'items.normalized.json'), 'utf-8'),
      fs.readFile(path.join(versionDir, 'runes.normalized.json'), 'utf-8'),
    ]);

    const meta = PatchMetaSchema.parse(JSON.parse(metaRaw));
    const champions = z
      .array(ChampionStaticDataSchema)
      .min(1)
      .parse(JSON.parse(champsRaw));
    const items = z
      .array(ItemStaticDataSchema)
      .min(1)
      .parse(JSON.parse(itemsRaw));
    const runes = z
      .array(RuneStaticDataSchema)
      .min(1)
      .parse(JSON.parse(runesRaw));

    return { meta, champions, items, runes };
  } catch {
    return null;
  }
}

async function fetchMerakiWithFallback(
  fetchFn: typeof fetch,
  cacheRootDir: string,
  timeoutMs: number
): Promise<{
  dataFreshness: DataFreshness;
  champions: z.infer<typeof MerakiChampionsMapSchema> | null;
  items: z.infer<typeof MerakiItemsMapSchema> | null;
}> {
  const lastValidDir = path.join(cacheRootDir, 'last-valid-meraki');

  try {
    const [rawChamps, rawItems] = await Promise.all([
      fetchJson(`${MERAKI_EN_BASE}/champions.json`, fetchFn, timeoutMs),
      fetchJson(`${MERAKI_EN_BASE}/items.json`, fetchFn, timeoutMs),
    ]);

    const champions = MerakiChampionsMapSchema.parse(rawChamps);
    const items = MerakiItemsMapSchema.parse(rawItems);

    await fs.mkdir(lastValidDir, { recursive: true });
    await Promise.all([
      fs.writeFile(
        path.join(lastValidDir, 'champions.json'),
        JSON.stringify(champions),
        'utf-8'
      ),
      fs.writeFile(
        path.join(lastValidDir, 'items.json'),
        JSON.stringify(items),
        'utf-8'
      ),
    ]);

    return {
      dataFreshness: 'SYNCED',
      champions,
      items,
    };
  } catch {
    // Load last valid Meraki snapshot if available
    try {
      const [cachedChampsRaw, cachedItemsRaw] = await Promise.all([
        fs.readFile(path.join(lastValidDir, 'champions.json'), 'utf-8'),
        fs.readFile(path.join(lastValidDir, 'items.json'), 'utf-8'),
      ]);
      const champions = MerakiChampionsMapSchema.parse(
        JSON.parse(cachedChampsRaw)
      );
      const items = MerakiItemsMapSchema.parse(JSON.parse(cachedItemsRaw));
      return {
        dataFreshness: 'PARTIAL_MERAKI_FALLBACK',
        champions,
        items,
      };
    } catch {
      return {
        dataFreshness: 'PARTIAL_MERAKI_FALLBACK',
        champions: null,
        items: null,
      };
    }
  }
}

async function tryLoadOverrides(
  overridesFilePath: string
): Promise<ChampionTagsOverridesCatalog> {
  try {
    const raw = await fs.readFile(overridesFilePath, 'utf-8');
    return ChampionTagsOverridesFileSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

async function fetchJson(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs = 20_000
): Promise<unknown> {
  const response = await fetchFn(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while fetching ${url}`);
  }
  return response.json();
}

const MERAKI_POSITION_TO_ROLE: Readonly<Record<string, Role>> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MIDDLE: 'MID',
  MID: 'MID',
  BOTTOM: 'ADC',
  BOT: 'ADC',
  ADC: 'ADC',
  SUPPORT: 'SUPPORT',
  UTILITY: 'SUPPORT',
};

function resolveChampionRoles(
  merakiPositions: string[],
  cdragonRoles: string[],
  ddragonTags: string[]
): Role[] {
  const mappedFromMeraki = merakiPositions
    .map((pos) => MERAKI_POSITION_TO_ROLE[pos.toUpperCase()])
    .filter((role): role is Role => Boolean(role));

  if (mappedFromMeraki.length > 0) {
    return Array.from(new Set(mappedFromMeraki));
  }

  // Fallback inference from CDragon/DDragon classes for brand-new champions
  const combinedClasses = new Set(
    [...cdragonRoles, ...ddragonTags].map((c) => c.toLowerCase())
  );
  const inferred: Role[] = [];

  if (combinedClasses.has('marksman')) inferred.push('ADC');
  if (combinedClasses.has('support')) inferred.push('SUPPORT');
  if (combinedClasses.has('mage')) inferred.push('MID');
  if (combinedClasses.has('assassin')) {
    inferred.push('MID', 'JUNGLE');
  }
  if (combinedClasses.has('fighter')) {
    inferred.push('TOP', 'JUNGLE');
  }
  if (combinedClasses.has('tank')) {
    inferred.push('TOP', 'SUPPORT');
  }

  return inferred.length > 0 ? Array.from(new Set(inferred)) : ['TOP'];
}

function isKaynRelevantItem(params: {
  id: number;
  name: string;
  totalGold: number;
  tags: string[];
  into?: string[];
  stats: ItemStaticData['stats'];
}): boolean {
  const { id, name, totalGold, tags, into, stats } = params;

  // 1. Canonical Jungle Starter Companions
  if (CANONICAL_JUNGLE_PET_IDS.has(id)) {
    return true;
  }

  // 2. Tier 2+ Boots relevant to Kayn (exclude pure Magic Pen Sorcerer's Shoes)
  if (tags.includes('Boots')) {
    return totalGold >= 900 && !name.toLowerCase().includes('sorcerer');
  }

  // Only completed items from here onwards
  const isCompletedItem = !into || into.length === 0;
  if (!isCompletedItem || totalGold < 2200) {
    return false;
  }

  // 3. AD / Assassin / Bruiser / Armor Pen items (including base-AD scalers like Sterak's Gage)
  if (
    stats.ad > 0 ||
    stats.lethality > 0 ||
    stats.armorPenPercent > 0 ||
    (tags.includes('Damage') && !tags.includes('SpellDamage'))
  ) {
    return true;
  }

  // 4. Situational Defensive Tank items (exclude AP/Enchanter ManaRegen items)
  if (tags.includes('SpellDamage') || tags.includes('ManaRegen')) {
    return false;
  }

  if (
    stats.armor >= 30 ||
    stats.mr >= 30 ||
    (stats.hp >= 350 && (stats.armor > 0 || stats.mr > 0 || stats.abilityHaste > 0))
  ) {
    return true;
  }

  return false;
}

function buildItemPassiveDescription(
  ddItem: z.infer<typeof DDragonItemsResponseSchema>['data'][string],
  merakiItem?: z.infer<typeof MerakiItemsMapSchema>[string]
): string {
  if (merakiItem && merakiItem.passives.length > 0) {
    const formattedPassives = merakiItem.passives
      .map((passive) => {
        const effects = stripMarkupToPlainText(passive.effects ?? '');
        if (!effects) return '';
        return passive.name ? `${passive.name}: ${effects}` : effects;
      })
      .filter(Boolean)
      .join(' | ');

    if (formattedPassives) {
      return formattedPassives;
    }
  }

  const fromDescription = stripMarkupToPlainText(ddItem.description);
  if (fromDescription) {
    return fromDescription;
  }

  return stripMarkupToPlainText(ddItem.plaintext ?? '');
}
