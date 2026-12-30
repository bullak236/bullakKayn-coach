import type { EngineContext } from '@/engine/types';
import { loadChampionTagsCatalog } from '@/lib/championTags';
import { loadKaynClearGuides } from '@/lib/clearGuides';
import { loadEngineWeights } from '@/lib/engineWeights';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

let cachedContextPromise: Promise<EngineContext> | null = null;

export function getRealEngineContext(): Promise<EngineContext> {
  if (!cachedContextPromise) {
    cachedContextPromise = Promise.all([
      loadPatchFixtureBundle(),
      loadChampionTagsCatalog(),
      loadEngineWeights(),
      loadJungleMapNodes(),
      loadKaynClearGuides(),
    ]).then(([patch, championTags, weights, mapNodes, clearGuides]) => ({
      patchVersion: patch.meta.patchVersion,
      champions: patch.champions,
      items: patch.items,
      itemComponents: patch.itemComponents,
      kaynSpells: patch.kaynSpells,
      runes: patch.runes,
      championTags,
      weights,
      mapNodes,
      clearGuides,
    }));
  }
  return cachedContextPromise;
}

export function champIdByKey(ctx: EngineContext, key: string): number {
  const found = ctx.champions.find((c) => c.key === key);
  if (!found) {
    throw new Error(`Test fixture error: champion key "${key}" not found`);
  }
  return found.championId;
}
