import type { EngineContext } from '@/engine/types';
import { loadChampionTagsCatalog } from '@/lib/championTags';
import { loadEngineWeights } from '@/lib/engineWeights';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { syncPatchData } from '@/lib/patchSync';

let cachedContextPromise: Promise<EngineContext> | null = null;

export function getRealEngineContext(): Promise<EngineContext> {
  if (!cachedContextPromise) {
    cachedContextPromise = Promise.all([
      syncPatchData(),
      loadChampionTagsCatalog(),
      loadEngineWeights(),
      loadJungleMapNodes(),
    ]).then(([patch, championTags, weights, mapNodes]) => ({
      patchVersion: patch.meta.patchVersion,
      champions: patch.champions,
      items: patch.items,
      runes: patch.runes,
      championTags,
      weights,
      mapNodes,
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
