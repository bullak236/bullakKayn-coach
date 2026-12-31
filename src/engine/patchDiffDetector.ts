import type { SpellSlot } from '@/engine/types';

export interface DiffableItem {
  id: number;
  name: string;
  totalGold: number;
  stats: {
    ad: number;
    lethality: number;
    armorPenPercent: number;
    hp: number;
    abilityHaste: number;
  };
}

export interface DiffableSpell {
  slot: SpellSlot;
  name: string;
  cooldowns: number[];
}

export interface DiffableRune {
  id: number;
  name: string;
  tree: string;
  isKeystone: boolean;
}

export interface PatchSnapshotForDiff {
  patchVersion: string;
  items: readonly DiffableItem[];
  kaynSpells: readonly DiffableSpell[];
  runes: readonly DiffableRune[];
}

export interface ItemPatchDelta {
  itemId: number;
  name: string;
  changeType: 'ADDED' | 'REMOVED' | 'MODIFIED';
  changes: string[];
}

export interface SpellPatchDelta {
  slot: SpellSlot;
  name: string;
  previousCooldowns: number[];
  nextCooldowns: number[];
}

export interface RunePatchDelta {
  runeId: number;
  name: string;
  changeType: 'ADDED' | 'REMOVED' | 'MODIFIED';
  detail: string;
}

export interface PatchDiffReport {
  previousPatch: string;
  nextPatch: string;
  previousSeason: string;
  nextSeason: string;
  seasonChanged: boolean;
  severity: 'NONE' | 'MINOR' | 'MAJOR_SEASON_RESET';
  itemsChanged: ItemPatchDelta[];
  kaynSpellsChanged: SpellPatchDelta[];
  runesChanged: RunePatchDelta[];
  checklistFor27_1: string[];
}

export function extractSeasonKey(gameVersion: string): string {
  const clean = gameVersion.trim();
  const match = clean.match(/^(\d+)\./);
  if (!match) return 'UNKNOWN';
  return `S${match[1]}`;
}

export function detectPatchChanges(
  prev: PatchSnapshotForDiff,
  next: PatchSnapshotForDiff
): PatchDiffReport {
  const previousSeason = extractSeasonKey(prev.patchVersion);
  const nextSeason = extractSeasonKey(next.patchVersion);
  const seasonChanged =
    previousSeason !== 'UNKNOWN' &&
    nextSeason !== 'UNKNOWN' &&
    previousSeason !== nextSeason;

  const prevItems = new Map(prev.items.map((i) => [i.id, i]));
  const nextItems = new Map(next.items.map((i) => [i.id, i]));
  const itemsChanged: ItemPatchDelta[] = [];

  for (const [id, pItem] of prevItems) {
    const nItem = nextItems.get(id);
    if (!nItem) {
      itemsChanged.push({
        itemId: id,
        name: pItem.name,
        changeType: 'REMOVED',
        changes: ['Ítem removido o deshabilitado en el nuevo parche.'],
      });
      continue;
    }
    const changes: string[] = [];
    if (pItem.totalGold !== nItem.totalGold) {
      changes.push(`Oro: ${pItem.totalGold} → ${nItem.totalGold}`);
    }
    for (const stat of [
      'ad',
      'lethality',
      'armorPenPercent',
      'hp',
      'abilityHaste',
    ] as const) {
      if (pItem.stats[stat] !== nItem.stats[stat]) {
        changes.push(`${stat}: ${pItem.stats[stat]} → ${nItem.stats[stat]}`);
      }
    }
    if (changes.length > 0) {
      itemsChanged.push({
        itemId: id,
        name: nItem.name,
        changeType: 'MODIFIED',
        changes,
      });
    }
  }

  for (const [id, nItem] of nextItems) {
    if (!prevItems.has(id)) {
      itemsChanged.push({
        itemId: id,
        name: nItem.name,
        changeType: 'ADDED',
        changes: [`Nuevo ítem (${nItem.totalGold} oro).`],
      });
    }
  }

  const prevSpells = new Map(prev.kaynSpells.map((s) => [s.slot, s]));
  const kaynSpellsChanged: SpellPatchDelta[] = [];
  for (const nSpell of next.kaynSpells) {
    const pSpell = prevSpells.get(nSpell.slot);
    if (!pSpell) continue;
    if (JSON.stringify(pSpell.cooldowns) !== JSON.stringify(nSpell.cooldowns)) {
      kaynSpellsChanged.push({
        slot: nSpell.slot,
        name: nSpell.name,
        previousCooldowns: [...pSpell.cooldowns],
        nextCooldowns: [...nSpell.cooldowns],
      });
    }
  }

  const prevRunes = new Map(prev.runes.map((r) => [r.id, r]));
  const nextRunes = new Map(next.runes.map((r) => [r.id, r]));
  const runesChanged: RunePatchDelta[] = [];
  for (const [id, pRune] of prevRunes) {
    const nRune = nextRunes.get(id);
    if (!nRune) {
      runesChanged.push({
        runeId: id,
        name: pRune.name,
        changeType: 'REMOVED',
        detail: `Runa removida del árbol ${pRune.tree}.`,
      });
    } else if (pRune.name !== nRune.name || pRune.tree !== nRune.tree) {
      runesChanged.push({
        runeId: id,
        name: nRune.name,
        changeType: 'MODIFIED',
        detail: `${pRune.name} (${pRune.tree}) → ${nRune.name} (${nRune.tree})`,
      });
    }
  }
  for (const [id, nRune] of nextRunes) {
    if (!prevRunes.has(id)) {
      runesChanged.push({
        runeId: id,
        name: nRune.name,
        changeType: 'ADDED',
        detail: `Nueva runa en ${nRune.tree}.`,
      });
    }
  }

  const hasAnyChange =
    itemsChanged.length > 0 ||
    kaynSpellsChanged.length > 0 ||
    runesChanged.length > 0;

  const severity: PatchDiffReport['severity'] = seasonChanged
    ? 'MAJOR_SEASON_RESET'
    : hasAnyChange
      ? 'MINOR'
      : 'NONE';

  const checklistFor27_1 = seasonChanged
    ? [
        'Verificar Runas y Playbooks en data/rune-playbooks.json (actualizar verifiedPatch).',
        'Revisar ítems del pool Azul/Rojo y del preset Morado OTP en src/engine/purpleOtpEngine.ts.',
        'Confirmar tiempos de spawn de jungla, cangrejo y objetivos en data/kayn-clear-guides.json.',
        'Recalibrar techos de referencia en data/coach-benchmarks.json para la nueva temporada.',
      ]
    : hasAnyChange
      ? [
          'Revisar si los ítems modificados afectan el orden de compra en buildEngine.ts o purpleOtpEngine.ts.',
          'Actualizar verifiedPatch en rune-playbooks.json y coach-benchmarks.json tras validar el parche.',
        ]
      : [];

  return {
    previousPatch: prev.patchVersion,
    nextPatch: next.patchVersion,
    previousSeason,
    nextSeason,
    seasonChanged,
    severity,
    itemsChanged,
    kaynSpellsChanged,
    runesChanged,
    checklistFor27_1,
  };
}
