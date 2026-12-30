import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { SyncedPatchBundle } from '@/lib/patchSync';
import {
  ChampionSpellSummarySchema,
  ChampionStaticDataSchema,
  ItemComponentStaticDataSchema,
  ItemStaticDataSchema,
  PatchMetaSchema,
  RuneStaticDataSchema,
} from '@/lib/schemas';

const FIXTURE_DIR = path.resolve(process.cwd(), 'src', 'test-fixtures', 'patch');

let cachedBundlePromise: Promise<SyncedPatchBundle> | null = null;

/**
 * Loads the versioned, offline patch snapshot from `src/test-fixtures/patch/`
 * so the entire Vitest suite runs deterministically without internet or `data/cache/`.
 */
export function loadPatchFixtureBundle(): Promise<SyncedPatchBundle> {
  if (!cachedBundlePromise) {
    cachedBundlePromise = (async () => {
      const [
        metaRaw,
        champsRaw,
        itemsRaw,
        componentsRaw,
        kaynSpellsRaw,
        runesRaw,
      ] = await Promise.all([
        fs.readFile(path.join(FIXTURE_DIR, 'meta.json'), 'utf-8'),
        fs.readFile(path.join(FIXTURE_DIR, 'champions.json'), 'utf-8'),
        fs.readFile(path.join(FIXTURE_DIR, 'items.json'), 'utf-8'),
        fs.readFile(path.join(FIXTURE_DIR, 'item-components.json'), 'utf-8'),
        fs.readFile(path.join(FIXTURE_DIR, 'kayn-spells.json'), 'utf-8'),
        fs.readFile(path.join(FIXTURE_DIR, 'runes.json'), 'utf-8'),
      ]);

      return {
        meta: PatchMetaSchema.parse(JSON.parse(metaRaw)),
        champions: z.array(ChampionStaticDataSchema).parse(JSON.parse(champsRaw)),
        items: z.array(ItemStaticDataSchema).parse(JSON.parse(itemsRaw)),
        itemComponents: z
          .array(ItemComponentStaticDataSchema)
          .parse(JSON.parse(componentsRaw)),
        kaynSpells: z
          .array(ChampionSpellSummarySchema)
          .parse(JSON.parse(kaynSpellsRaw)),
        runes: z.array(RuneStaticDataSchema).parse(JSON.parse(runesRaw)),
      };
    })();
  }
  return cachedBundlePromise;
}

export function getPatchFixtureDir(): string {
  return FIXTURE_DIR;
}
