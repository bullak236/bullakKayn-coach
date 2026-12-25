import { syncPatchData } from '../src/lib/patchSync';

async function main() {
  const bundle = await syncPatchData({ forceRefresh: true });
  console.log(
    JSON.stringify(
      {
        status: 'OK',
        patchVersion: bundle.meta.patchVersion,
        dataFreshness: bundle.meta.dataFreshness,
        champions: bundle.champions.length,
        items: bundle.items.length,
        itemComponents: bundle.itemComponents.length,
        kaynSpells: bundle.kaynSpells.map((s) => `${s.slot}:${s.name}`),
        runes: bundle.runes.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Failed to sync patch data:', err);
  process.exit(1);
});
