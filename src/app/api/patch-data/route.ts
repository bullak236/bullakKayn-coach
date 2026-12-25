import { NextResponse } from 'next/server';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { syncPatchData } from '@/lib/patchSync';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [patchBundle, mapNodes] = await Promise.all([
      syncPatchData(),
      loadJungleMapNodes(),
    ]);

    return NextResponse.json({
      patchVersion: patchBundle.meta.patchVersion,
      dataFreshness: patchBundle.meta.dataFreshness,
      minimapUrl: patchBundle.meta.minimapUrl,
      championCount: patchBundle.meta.championCount,
      itemCount: patchBundle.meta.itemCount,
      runeCount: patchBundle.meta.runeCount,
      champions: patchBundle.champions,
      items: patchBundle.items,
      itemComponents: patchBundle.itemComponents,
      kaynSpells: patchBundle.kaynSpells,
      runes: patchBundle.runes,
      mapNodes,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unexpected patch sync failure';
    return NextResponse.json(
      { error: 'Failed to synchronize patch data', detail: message },
      { status: 500 }
    );
  }
}
