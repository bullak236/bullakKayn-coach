import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CcReliability,
  ChampionStaticData,
  ChampionTacticalOverride,
  ChampionTacticalTags,
  ChampionTagsCatalog,
  ChampionTagsOverridesCatalog,
  DamageProfile,
  DurabilityClass,
  Role,
  ScoreZeroToThree,
} from '@/engine/types';
import {
  ChampionTacticalTagsSchema,
  ChampionTagsCatalogSchema,
  ChampionTagsOverridesFileSchema,
} from '@/lib/schemas';
import { resolveProjectDataDir } from '@/lib/dataDir';

export async function loadChampionTagsOverrides(
  overridesPath?: string
): Promise<ChampionTagsOverridesCatalog> {
  const targetPath =
    overridesPath ??
    path.join(resolveProjectDataDir(), 'champion-tags-overrides.json');
  const raw = await fs.readFile(targetPath, 'utf-8');
  return ChampionTagsOverridesFileSchema.parse(JSON.parse(raw));
}

let cachedTagsCatalog: ChampionTagsCatalog | null = null;

export async function loadChampionTagsCatalog(
  catalogPath?: string
): Promise<ChampionTagsCatalog> {
  if (!catalogPath && cachedTagsCatalog) {
    return cachedTagsCatalog;
  }

  const targetPath =
    catalogPath ?? path.join(resolveProjectDataDir(), 'champion-tags.json');
  const raw = await fs.readFile(targetPath, 'utf-8');
  const parsed = ChampionTagsCatalogSchema.parse(JSON.parse(raw));

  if (!catalogPath) {
    cachedTagsCatalog = parsed;
  }

  return parsed;
}

export function inferBaseChampionTags(
  champion: ChampionStaticData
): ChampionTacticalTags {
  const isMeleeLike =
    champion.orbProfile === 'RED' || champion.attackRange <= 250;
  const primaryRole = champion.roles[0] ?? 'TOP';
  const hasJungleRole = champion.roles.includes('JUNGLE');
  const hasSupportRole = champion.roles.includes('SUPPORT');
  const hasAdcRole = champion.roles.includes('ADC');

  let durability: DurabilityClass = 'SQUISHY';
  let hpStacking: ScoreZeroToThree = 0;
  let armorStacking: ScoreZeroToThree = 0;

  if (isMeleeLike) {
    if (
      (primaryRole === 'TOP' || primaryRole === 'SUPPORT' || hasJungleRole) &&
      champion.baseStats.armor >= 36 &&
      champion.baseStats.hp >= 630
    ) {
      durability =
        hasSupportRole && champion.baseStats.hpPerLevel >= 104
          ? 'TANK'
          : 'BRUISER';
      hpStacking = 2;
      armorStacking = 2;
    } else if (primaryRole !== 'MID' && !hasAdcRole) {
      durability = 'BRUISER';
      hpStacking = 2;
      armorStacking = 1;
    } else {
      durability = 'SQUISHY';
      hpStacking = 0;
      armorStacking = 0;
    }
  }

  let damageProfile: DamageProfile = 'AD';
  if (hasSupportRole && !hasAdcRole && champion.roles.length === 1) {
    damageProfile = isMeleeLike ? 'UTILITY' : 'UTILITY';
  } else if (!isMeleeLike && !hasAdcRole) {
    damageProfile = 'AP';
  }

  const hardCcScore: ScoreZeroToThree = hasSupportRole
    ? 2
    : isMeleeLike && durability !== 'SQUISHY'
      ? 1
      : 1;

  const ccReliability: CcReliability =
    hardCcScore >= 2 ? 'RELIABLE' : 'SKILLSHOT';

  const mobilityScore: ScoreZeroToThree =
    hasAdcRole || primaryRole === 'MID' ? 1 : isMeleeLike ? 2 : 1;

  const shieldScore: ScoreZeroToThree = hasSupportRole && !isMeleeLike ? 2 : 0;
  const healingScore: ScoreZeroToThree = durability === 'BRUISER' ? 1 : 0;
  const gankSetupScore: ScoreZeroToThree = hasSupportRole
    ? 2
    : hardCcScore >= 2
      ? 2
      : 1;

  const earlyJgThreat: ScoreZeroToThree | null = hasJungleRole
    ? isMeleeLike
      ? 2
      : 1
    : null;

  const roleWeights = buildDefaultRoleWeights(champion.roles);

  return ChampionTacticalTagsSchema.parse({
    durability,
    hpStacking,
    armorStacking,
    hardCcScore,
    ccReliability,
    mobilityScore,
    shieldScore,
    healingScore,
    gankSetupScore,
    earlyJgThreat,
    damageProfile,
    roleWeights,
  });
}

function buildDefaultRoleWeights(
  roles: Role[]
): Partial<Record<Role, number>> {
  const uniqueRoles = roles.length > 0 ? Array.from(new Set(roles)) : (['TOP'] as Role[]);
  if (uniqueRoles.length === 1) {
    return { [uniqueRoles[0]!]: 1 };
  }
  if (uniqueRoles.length === 2) {
    return {
      [uniqueRoles[0]!]: 0.7,
      [uniqueRoles[1]!]: 0.3,
    };
  }
  if (uniqueRoles.length === 3) {
    return {
      [uniqueRoles[0]!]: 0.55,
      [uniqueRoles[1]!]: 0.3,
      [uniqueRoles[2]!]: 0.15,
    };
  }

  const equalShare = Number((1 / uniqueRoles.length).toFixed(2));
  const weights: Partial<Record<Role, number>> = {};
  for (const r of uniqueRoles) {
    weights[r] = equalShare;
  }
  return weights;
}

export function mergeTacticalTags(
  inferred: ChampionTacticalTags,
  override?: ChampionTacticalOverride
): ChampionTacticalTags {
  if (!override) {
    return inferred;
  }

  const merged: Record<string, unknown> = { ...inferred };
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }

  return ChampionTacticalTagsSchema.parse(merged);
}

export function buildChampionTagsCatalog(
  champions: ChampionStaticData[],
  overrides: ChampionTagsOverridesCatalog
): ChampionTagsCatalog {
  const catalog: ChampionTagsCatalog = {};

  const sortedChampions = [...champions].sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  for (const champ of sortedChampions) {
    const inferred = inferBaseChampionTags(champ);
    catalog[champ.key] = mergeTacticalTags(inferred, overrides[champ.key]);
  }

  return ChampionTagsCatalogSchema.parse(catalog);
}
