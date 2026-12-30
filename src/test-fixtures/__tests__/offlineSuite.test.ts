import { describe, expect, it } from 'vitest';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

const REQUIRED_PURPLE_OTP_ITEMS = [
  1103, 6699, 3179, 3047, 3111, 3158, 3009, 6692, 6695, 3036, 3033, 6333, 3065,
  3814,
];

const REQUIRED_RUNE_IDS = [
  8021, 9111, 9105, 8299, 8321, 8316, 8347, 8304, 8128, 8143, 8140, 8135, 8010,
  8429, 8453, 8369,
];

describe('offline patch fixture bundle', () => {
  it('loads validated champions, items (with extended stats), components, Kayn spells and runes without network or data/cache', async () => {
    const bundle = await loadPatchFixtureBundle();

    expect(bundle.meta.patchVersion).toBe('16.24.1');
    expect(bundle.champions.length).toBeGreaterThanOrEqual(168);
    expect(bundle.items.length).toBeGreaterThanOrEqual(30);
    expect(bundle.itemComponents.length).toBeGreaterThanOrEqual(30);
    expect(bundle.kaynSpells).toHaveLength(4);
    expect(bundle.runes.length).toBeGreaterThanOrEqual(60);

    const itemIds = new Set(bundle.items.map((it) => it.id));
    for (const id of REQUIRED_PURPLE_OTP_ITEMS) {
      expect(itemIds.has(id), `Missing item ${id} in offline fixture`).toBe(true);
    }

    const runeIds = new Set(bundle.runes.map((r) => r.id));
    for (const id of REQUIRED_RUNE_IDS) {
      expect(runeIds.has(id), `Missing rune ${id} in offline fixture`).toBe(true);
    }

    // Extended stats needed by Jack of All Trades
    const mercs = bundle.items.find((it) => it.id === 3111);
    const ldr = bundle.items.find((it) => it.id === 3036);
    const visage = bundle.items.find((it) => it.id === 3065);
    expect(mercs?.stats.tenacity).toBeGreaterThan(0);
    expect(ldr?.stats.critChance).toBeGreaterThan(0);
    expect(visage?.stats.baseHealthRegen).toBeGreaterThan(0);
  });
});
