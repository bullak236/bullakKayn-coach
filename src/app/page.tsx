import type { ChampionPickerOption } from '@/components/ChampionPicker';
import { DraftCoachWorkspace } from '@/components/DraftCoachWorkspace';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { syncPatchData } from '@/lib/patchSync';
import { getOtpStatsStatusSnapshot } from '@/lib/riotOtpSync';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [patchBundle, mapNodes, initialOtpStatus] = await Promise.all([
    syncPatchData(),
    loadJungleMapNodes(),
    getOtpStatsStatusSnapshot(),
  ]);

  // Minimize serialized RSC payload passed to client component (server-serialization)
  const championOptions: ChampionPickerOption[] = patchBundle.champions.map(
    (c) => ({
      championId: c.championId,
      key: c.key,
      name: c.name,
      iconUrl: c.iconUrl,
      orbProfile: c.orbProfile,
      roles: c.roles,
    })
  );

  return (
    <DraftCoachWorkspace
      patchVersion={patchBundle.meta.patchVersion}
      dataFreshness={patchBundle.meta.dataFreshness}
      minimapUrl={patchBundle.meta.minimapUrl}
      champions={championOptions}
      mapNodes={mapNodes}
      initialOtpStatus={initialOtpStatus}
    />
  );
}
