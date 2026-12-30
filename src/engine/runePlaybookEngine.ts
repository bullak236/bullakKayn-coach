import type {
  ItemStaticData,
  OrderedBuildPlan,
  RunePageRecommendation,
} from '@/engine/types';
import type {
  RunePlaybookEntry,
  RunePlaybooksFile,
} from '@/lib/runePlaybooks';

export interface RenderedRunePlaybookEntry {
  id: string;
  kind: 'KEYSTONE' | 'MINOR' | 'SHARD';
  nameEs: string;
  verifiedPatch: string;
  isUnverifiedForPatch: boolean;
  whyThisRune: string;
  howItActivates: string;
  howToExploit: string;
  commonMistakes: string;
  numbers: RunePlaybookEntry['numbers'];
  trackedVars: RunePlaybookEntry['trackedVars'];
}

export interface JackOfAllTradesStep {
  slotKey: keyof OrderedBuildPlan;
  slotLabel: string;
  itemId: number;
  itemName: string;
  newStats: string[];
  cumulativeStats: string[];
  totalStacks: number;
  hits5: boolean;
  hits10: boolean;
}

export interface JackOfAllTradesTimeline {
  active: boolean;
  magicalFootwearDeferred: boolean;
  steps: JackOfAllTradesStep[];
  maxUniqueStats: number;
  reached5AtSlot: string | null;
  reached10AtSlot: string | null;
  honestyNote: string;
}

export interface RunePlaybookSummary {
  entries: RenderedRunePlaybookEntry[];
  missingIds: string[];
  unverifiedCount: number;
  jackOfAllTrades: JackOfAllTradesTimeline | null;
}

export function interpolatePlaybookText(
  template: string,
  numbers: RunePlaybookEntry['numbers']
): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key: string) => {
    const entry = numbers[key];
    return entry ? entry.value : match;
  });
}

function majorMinor(patch: string): string {
  const parts = patch.trim().split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : patch.trim();
}

export function isPatchVerified(verifiedPatch: string, currentPatch: string): boolean {
  return majorMinor(verifiedPatch) === majorMinor(currentPatch);
}

export function mapShardLabelToId(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('tenacidad')) return 'SHARD_TENACITY';
  if (lower.includes('base') || lower.includes('+65')) return 'SHARD_HP_FLAT';
  if (lower.includes('vida')) return 'SHARD_HP_SCALING';
  return 'SHARD_AD';
}

const STAT_LABELS_ES: ReadonlyArray<{
  key: keyof ItemStaticData['stats'];
  label: string;
}> = [
  { key: 'ad', label: 'AD' },
  { key: 'lethality', label: 'Letalidad' },
  { key: 'armorPenPercent', label: '% Pen. Armadura' },
  { key: 'hp', label: 'Vida' },
  { key: 'abilityHaste', label: 'Aceleración' },
  { key: 'armor', label: 'Armadura' },
  { key: 'mr', label: 'Resistencia Mágica' },
  { key: 'omnivamp', label: 'Omnivampirismo' },
  { key: 'moveSpeed', label: 'Vel. Movimiento' },
  { key: 'moveSpeedPercent', label: '% Vel. Movimiento' },
  { key: 'critChance', label: '% Crítico' },
  { key: 'tenacity', label: 'Tenacidad' },
  { key: 'baseHealthRegen', label: 'Regen. de Vida' },
  { key: 'attackSpeed', label: 'Vel. de Ataque' },
  { key: 'lifeSteal', label: 'Robo de Vida' },
  { key: 'healShieldPower', label: 'Poder Curación/Escudo' },
];

const SLOT_ORDER_DEFAULT: ReadonlyArray<{
  key: keyof OrderedBuildPlan;
  label: string;
}> = [
  { key: 'starter', label: 'Inicial' },
  { key: 'firstCore', label: '1.º Core' },
  { key: 'boots', label: 'Botas' },
  { key: 'secondCore', label: '2.º Core' },
  { key: 'thirdSlot', label: '3.º Slot' },
  { key: 'fourthSlot', label: '4.º Slot' },
  { key: 'fifthSlot', label: '5.º Slot' },
];

export function buildJackOfAllTradesTimeline(
  orderedBuild: OrderedBuildPlan,
  runes: RunePageRecommendation,
  itemsById: ReadonlyMap<number, ItemStaticData>
): JackOfAllTradesTimeline {
  const hasJack = runes.secondaryPerks.some((r) => r.id === 8316);
  const hasMagicalFootwear = runes.secondaryPerks.some((r) => r.id === 8304);

  // If Magical Footwear is equipped, free boots arrive after first/second core (min 12 base)
  const sequence = hasMagicalFootwear
    ? [
        { key: 'starter' as const, label: 'Inicial' },
        { key: 'firstCore' as const, label: '1.º Core' },
        { key: 'secondCore' as const, label: '2.º Core' },
        { key: 'boots' as const, label: 'Botas (Calzado Mágico)' },
        { key: 'thirdSlot' as const, label: '3.º Slot' },
        { key: 'fourthSlot' as const, label: '4.º Slot' },
        { key: 'fifthSlot' as const, label: '5.º Slot' },
      ]
    : SLOT_ORDER_DEFAULT;

  const seenStats = new Set<string>();
  const steps: JackOfAllTradesStep[] = [];
  let reached5AtSlot: string | null = null;
  let reached10AtSlot: string | null = null;

  for (const s of sequence) {
    const rec = orderedBuild[s.key];
    const item = itemsById.get(rec.itemId);
    const newStats: string[] = [];

    if (item) {
      for (const spec of STAT_LABELS_ES) {
        if (item.stats[spec.key] > 0 && !seenStats.has(spec.label)) {
          seenStats.add(spec.label);
          newStats.push(spec.label);
        }
      }
    }

    const totalStacks = seenStats.size;
    const hits5 = reached5AtSlot === null && totalStacks >= 5;
    const hits10 = reached10AtSlot === null && totalStacks >= 10;
    if (hits5) reached5AtSlot = s.label;
    if (hits10) reached10AtSlot = s.label;

    steps.push({
      slotKey: s.key,
      slotLabel: s.label,
      itemId: rec.itemId,
      itemName: rec.itemName,
      newStats,
      cumulativeStats: Array.from(seenStats),
      totalStacks,
      hits5,
      hits10,
    });
  }

  const maxUniqueStats = seenStats.size;
  const honestyNote =
    maxUniqueStats >= 10
      ? `Con esta build llegás a ${maxUniqueStats} stats únicos: desbloqueás el pico de 5 en ${reached5AtSlot} y el de 10 en ${reached10AtSlot} (sin contar shards ni repetidos).`
      : maxUniqueStats >= 5
        ? `Atención: esta build llega a ${maxUniqueStats} stats únicos (no llega a 10 stacks). Activás el escalón de 5 en ${reached5AtSlot}.`
        : `Atención: esta build solo junta ${maxUniqueStats} stats únicos (no llega a 5 ni a 10 stacks). Evaluá Perspicacia Cósmica (8347) como alternativa.`;

  return {
    active: hasJack,
    magicalFootwearDeferred: hasMagicalFootwear,
    steps,
    maxUniqueStats,
    reached5AtSlot,
    reached10AtSlot,
    honestyNote,
  };
}

export function buildRunePlaybookSummary(
  runes: RunePageRecommendation,
  playbooksFile: RunePlaybooksFile,
  currentPatch: string,
  orderedBuildItems:
    | { orderedBuild: OrderedBuildPlan; itemsById: ReadonlyMap<number, ItemStaticData> }
    | []
): RunePlaybookSummary {
  const byId = new Map(playbooksFile.entries.map((e) => [e.id, e]));
  const requestedIds: string[] = [
    String(runes.keystone.id),
    ...runes.primaryPerks.map((r) => String(r.id)),
    ...runes.secondaryPerks.map((r) => String(r.id)),
    ...runes.statShards.map((s) => mapShardLabelToId(s)),
  ];

  const uniqueRequested = Array.from(new Set(requestedIds));
  const entries: RenderedRunePlaybookEntry[] = [];
  const missingIds: string[] = [];
  let unverifiedCount = 0;

  for (const id of uniqueRequested) {
    const raw = byId.get(id);
    if (!raw) {
      missingIds.push(id);
      continue;
    }
    const isUnverified = !isPatchVerified(raw.verifiedPatch, currentPatch);
    if (isUnverified) unverifiedCount++;
    entries.push({
      id: raw.id,
      kind: raw.kind,
      nameEs: raw.nameEs,
      verifiedPatch: raw.verifiedPatch,
      isUnverifiedForPatch: isUnverified,
      whyThisRune: interpolatePlaybookText(raw.whyThisRune, raw.numbers),
      howItActivates: interpolatePlaybookText(raw.howItActivates, raw.numbers),
      howToExploit: interpolatePlaybookText(raw.howToExploit, raw.numbers),
      commonMistakes: interpolatePlaybookText(raw.commonMistakes, raw.numbers),
      numbers: raw.numbers,
      trackedVars: raw.trackedVars,
    });
  }

  const hasJack = runes.secondaryPerks.some((r) => r.id === 8316);
  const jackOfAllTrades =
    hasJack && !Array.isArray(orderedBuildItems)
      ? buildJackOfAllTradesTimeline(
          orderedBuildItems.orderedBuild,
          runes,
          orderedBuildItems.itemsById
        )
      : null;

  return {
    entries,
    missingIds,
    unverifiedCount,
    jackOfAllTrades,
  };
}
