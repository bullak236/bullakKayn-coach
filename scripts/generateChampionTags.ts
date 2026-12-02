import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildChampionTagsCatalog,
  loadChampionTagsOverrides,
} from '../src/lib/championTags';
import { syncPatchData } from '../src/lib/patchSync';

async function main() {
  const { meta, champions } = await syncPatchData();
  const overrides = await loadChampionTagsOverrides();
  const catalog = buildChampionTagsCatalog(champions, overrides);

  const outputPath = path.join(process.cwd(), 'data', 'champion-tags.json');
  await fs.writeFile(outputPath, JSON.stringify(catalog, null, 2), 'utf-8');

  const championKeys = new Set(champions.map((c) => c.key));
  const unmatchedOverrides = Object.keys(overrides).filter(
    (k) => !championKeys.has(k)
  );

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        patchVersion: meta.patchVersion,
        dataFreshness: meta.dataFreshness,
        generatedChampionTags: Object.keys(catalog).length,
        appliedOverrides: Object.keys(overrides).length,
        unmatchedOverrideKeys: unmatchedOverrides,
        outputPath,
      },
      null,
      2
    )
  );

  if (unmatchedOverrides.length > 0) {
    throw new Error(
      `Found override keys that do not match any DDragon champion key: ${unmatchedOverrides.join(', ')}`
    );
  }
}

main().catch((err) => {
  console.error('Failed to generate champion-tags.json:', err);
  process.exit(1);
});
