import type { ItemNormalizedStats, OrbProfile } from '@/engine/types';

/**
 * Engine-coded orb classification exceptions in League of Legends:
 * - Lillia (325), Rakan (300), Nilah (225): coded as Melee -> RED orbs
 * - Urgot (350), Thresh (450): coded as Ranged -> BLUE orbs
 * - Jayce, Nidalee, Elise, Gnar: form-swappers -> TRANSFORMER
 * - Kayle: Melee pre-6, Ranged level 6+ -> KAYLE_SCALING
 */
const BUILTIN_ORB_EXCEPTIONS: Readonly<Record<string, OrbProfile>> = {
  Lillia: 'RED',
  Rakan: 'RED',
  Nilah: 'RED',
  Urgot: 'BLUE',
  Thresh: 'BLUE',
  Jayce: 'TRANSFORMER',
  Nidalee: 'TRANSFORMER',
  Elise: 'TRANSFORMER',
  Gnar: 'TRANSFORMER',
  Kayle: 'KAYLE_SCALING',
};

const STANDARD_MELEE_MAX_RANGE = 250;

export interface ResolveOrbProfileParams {
  key: string;
  attackRange: number;
  attackType?: string | null;
  override?: OrbProfile;
}

export function resolveOrbProfile({
  key,
  attackRange,
  attackType,
  override,
}: ResolveOrbProfileParams): OrbProfile {
  if (override) {
    return override;
  }

  const knownException = BUILTIN_ORB_EXCEPTIONS[key];
  if (knownException) {
    return knownException;
  }

  if (attackType === 'MELEE') {
    return 'RED';
  }
  if (attackType === 'RANGED') {
    return 'BLUE';
  }

  return attackRange <= STANDARD_MELEE_MAX_RANGE ? 'RED' : 'BLUE';
}

const STATS_BLOCK_REGEX = /<stats>([\s\S]*?)<\/stats>/i;
const STAT_LINE_REGEX = /<attention>([\d.]+)(%?)<\/attention>\s*([^<]+)/gi;
const BR_TAG_REGEX = /<br\s*\/?>/gi;
const PASSIVE_HEADER_REGEX = /<(?:passive|active)>(.*?)<\/(?:passive|active)>/gi;
const ANY_TAG_REGEX = /<[^>]+>/g;
const WIKI_LINK_PIPED_REGEX = /\[\[[^[\]|]+\|([^[\]]+)\]\]/g;
const WIKI_LINK_SIMPLE_REGEX = /\[\[([^[\]]+)\]\]/g;
const WIKI_TEMPLATE_RD_REGEX = /\{\{rd\|([^{}|]+)\|([^{}|]+)(?:\|[^{}]*)?\}\}/gi;
const WIKI_TEMPLATE_FD_REGEX = /\{\{fd\|([^{}|]+)\}\}/gi;
const WIKI_INNERMOST_TEMPLATE_REGEX = /\{\{([^{}]*)\}\}/g;
const WIKI_QUOTES_REGEX = /'{2,3}/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function extractItemStatsFromDDragon(
  descriptionHtml: string,
  rawNumericStats: Record<string, number> = {}
): ItemNormalizedStats {
  const normalized: ItemNormalizedStats = {
    ad: rawNumericStats.FlatPhysicalDamageMod ?? 0,
    lethality: 0,
    armorPenPercent: 0,
    hp: rawNumericStats.FlatHPPoolMod ?? 0,
    abilityHaste: 0,
    armor: rawNumericStats.FlatArmorMod ?? 0,
    mr: rawNumericStats.FlatSpellBlockMod ?? 0,
    omnivamp: 0,
    moveSpeed: rawNumericStats.FlatMovementSpeedMod ?? 0,
    critChance: Math.round((rawNumericStats.FlatCritChanceMod ?? 0) * 100),
    tenacity: 0,
    baseHealthRegen: Math.round((rawNumericStats.PercentBaseHPRegenMod ?? 0) * 100),
    attackSpeed: Math.round((rawNumericStats.PercentAttackSpeedMod ?? 0) * 100),
    lifeSteal: Math.round((rawNumericStats.PercentLifeStealMod ?? 0) * 100),
    moveSpeedPercent: Math.round((rawNumericStats.PercentMovementSpeedMod ?? 0) * 100),
    healShieldPower: 0,
  };

  const statsMatch = STATS_BLOCK_REGEX.exec(descriptionHtml);
  if (!statsMatch?.[1]) {
    return normalized;
  }

  const statsContent = statsMatch[1];
  STAT_LINE_REGEX.lastIndex = 0;

  let lineMatch: RegExpExecArray | null;
  while ((lineMatch = STAT_LINE_REGEX.exec(statsContent)) !== null) {
    const value = Number(lineMatch[1]);
    const isPercent = lineMatch[2] === '%';
    const label = (lineMatch[3] ?? '').trim().toLowerCase();
    if (!Number.isFinite(value)) continue;

    if (label === 'attack damage') {
      normalized.ad = value;
    } else if (label === 'lethality') {
      normalized.lethality = value;
    } else if (label === 'armor penetration') {
      normalized.armorPenPercent = value;
    } else if (label === 'health') {
      normalized.hp = value;
    } else if (label === 'ability haste') {
      normalized.abilityHaste = value;
    } else if (label === 'armor') {
      normalized.armor = value;
    } else if (label === 'magic resist' || label === 'magic resistance') {
      normalized.mr = value;
    } else if (label === 'omnivamp') {
      normalized.omnivamp = Math.max(normalized.omnivamp, value);
    } else if (label === 'life steal') {
      normalized.lifeSteal = Math.max(normalized.lifeSteal, value);
    } else if (label === 'move speed' || label === 'movement speed') {
      if (isPercent) {
        normalized.moveSpeedPercent = Math.max(normalized.moveSpeedPercent, value);
      } else {
        normalized.moveSpeed = value;
      }
    } else if (label === 'critical strike chance') {
      normalized.critChance = Math.max(normalized.critChance, value);
    } else if (label === 'tenacity') {
      normalized.tenacity = Math.max(normalized.tenacity, value);
    } else if (label === 'base health regen') {
      normalized.baseHealthRegen = Math.max(normalized.baseHealthRegen, value);
    } else if (label === 'attack speed') {
      normalized.attackSpeed = Math.max(normalized.attackSpeed, value);
    } else if (label === 'heal and shield power') {
      normalized.healShieldPower = Math.max(normalized.healShieldPower, value);
    }
  }

  return normalized;
}

export function stripMarkupToPlainText(rawMarkup: string): string {
  if (!rawMarkup) return '';

  let text = rawMarkup
    .replace(STATS_BLOCK_REGEX, '')
    .replace(PASSIVE_HEADER_REGEX, '$1: ')
    .replace(BR_TAG_REGEX, ' ')
    .replace(ANY_TAG_REGEX, '')
    .replace(WIKI_LINK_PIPED_REGEX, '$1')
    .replace(WIKI_LINK_SIMPLE_REGEX, '$1')
    .replace(WIKI_TEMPLATE_RD_REGEX, '$1/$2')
    .replace(WIKI_TEMPLATE_FD_REGEX, '$1');

  // Iteratively unwrap nested MediaWiki {{tag|content|...}} from innermost outward
  for (let pass = 0; pass < 5 && text.includes('{{'); pass++) {
    text = text.replace(WIKI_INNERMOST_TEMPLATE_REGEX, (_, inner: string) => {
      const parts = inner.split('|');
      return parts.length >= 2 ? (parts[1] ?? '').trim() : (parts[0] ?? '').trim();
    });
  }

  return text
    .replace(/[{}[\]]/g, '')
    .replace(WIKI_QUOTES_REGEX, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(MULTI_SPACE_REGEX, ' ')
    .trim();
}
