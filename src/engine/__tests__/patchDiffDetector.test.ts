import { describe, expect, it } from 'vitest';
import {
  detectPatchChanges,
  extractSeasonKey,
  type PatchSnapshotForDiff,
} from '@/engine/patchDiffDetector';

function makeSnapshot(
  patchVersion: string,
  overrides: Partial<PatchSnapshotForDiff> = {}
): PatchSnapshotForDiff {
  return {
    patchVersion,
    items: [
      {
        id: 6699,
        name: 'Voltaic Cyclosword',
        totalGold: 3000,
        stats: { ad: 55, lethality: 18, armorPenPercent: 0, hp: 0, abilityHaste: 15 },
      },
      {
        id: 6692,
        name: 'Eclipse',
        totalGold: 2900,
        stats: { ad: 60, lethality: 0, armorPenPercent: 0, hp: 0, abilityHaste: 15 },
      },
    ],
    kaynSpells: [
      { slot: 'Q', name: 'Reaping Slash', cooldowns: [7, 6.5, 6, 5.5, 5] },
      { slot: 'W', name: "Blade's Reach", cooldowns: [13, 12, 11, 10, 9] },
      { slot: 'E', name: 'Shadow Step', cooldowns: [21, 19, 17, 15, 13] },
      { slot: 'R', name: 'Umbral Trespass', cooldowns: [120, 100, 80] },
    ],
    runes: [
      { id: 8021, name: 'Fleet Footwork', tree: 'Precision', isKeystone: true },
      { id: 8316, name: 'Jack of All Trades', tree: 'Inspiration', isKeystone: false },
    ],
    ...overrides,
  };
}

describe('patchDiffDetector', () => {
  it('extracts season keys from Riot gameVersion strings', () => {
    expect(extractSeasonKey('16.24.846.9498')).toBe('S16');
    expect(extractSeasonKey('27.1.100.1')).toBe('S27');
    expect(extractSeasonKey('17.2.0.1')).toBe('S17');
    expect(extractSeasonKey('unknown')).toBe('UNKNOWN');
  });

  it('reports NONE when two snapshots match completely', () => {
    const base = makeSnapshot('16.24.1');
    const diff = detectPatchChanges(base, base);
    expect(diff.seasonChanged).toBe(false);
    expect(diff.severity).toBe('NONE');
    expect(diff.itemsChanged).toEqual([]);
    expect(diff.kaynSpellsChanged).toEqual([]);
    expect(diff.runesChanged).toEqual([]);
  });

  it('detects MAJOR_SEASON_RESET on 16.24 -> 27.1 and lists item, spell and rune deltas', () => {
    const prev = makeSnapshot('16.24.1');
    const next = makeSnapshot('27.1.1', {
      items: [
        {
          id: 6699,
          name: 'Voltaic Cyclosword',
          totalGold: 3100,
          stats: { ad: 52, lethality: 18, armorPenPercent: 0, hp: 0, abilityHaste: 15 },
        },
        {
          id: 9999,
          name: 'New Season Item',
          totalGold: 2900,
          stats: { ad: 55, lethality: 15, armorPenPercent: 0, hp: 0, abilityHaste: 10 },
        },
      ],
      kaynSpells: [
        { slot: 'Q', name: 'Reaping Slash', cooldowns: [8, 7.25, 6.5, 5.75, 5] },
        { slot: 'W', name: "Blade's Reach", cooldowns: [13, 12, 11, 10, 9] },
        { slot: 'E', name: 'Shadow Step', cooldowns: [21, 19, 17, 15, 13] },
        { slot: 'R', name: 'Umbral Trespass', cooldowns: [120, 100, 80] },
      ],
      runes: [
        { id: 8021, name: 'Fleet Footwork', tree: 'Precision', isKeystone: true },
        { id: 8322, name: 'New Inspiration Minor', tree: 'Inspiration', isKeystone: false },
      ],
    });

    const diff = detectPatchChanges(prev, next);
    expect(diff.seasonChanged).toBe(true);
    expect(diff.severity).toBe('MAJOR_SEASON_RESET');
    expect(diff.itemsChanged.map((c) => c.itemId)).toEqual([6699, 6692, 9999]);
    expect(diff.kaynSpellsChanged.map((s) => s.slot)).toEqual(['Q']);
    expect(diff.runesChanged.map((r) => r.runeId)).toEqual([8316, 8322]);
    expect(diff.checklistFor27_1.length).toBeGreaterThanOrEqual(4);
  });
});
