import { NextResponse } from 'next/server';
import { analyzeDraft } from '@/engine/analyzeDraft';
import { loadChampionTagsCatalog } from '@/lib/championTags';
import { loadKaynClearGuides } from '@/lib/clearGuides';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { loadEngineWeights } from '@/lib/engineWeights';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import { syncPatchData } from '@/lib/patchSync';
import { loadRunePlaybooks } from '@/lib/runePlaybooks';
import { DraftInputSchema } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload' },
      { status: 400 }
    );
  }

  const parsedInput = DraftInputSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    return NextResponse.json(
      {
        error: 'Invalid DraftInput payload',
        issues: parsedInput.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const [patchBundle, championTags, weights, mapNodes, clearGuides, runePlaybooks, benchmarks] =
      await Promise.all([
        syncPatchData(),
        loadChampionTagsCatalog(),
        loadEngineWeights(),
        loadJungleMapNodes(),
        loadKaynClearGuides(),
        loadRunePlaybooks(),
        loadCoachBenchmarks(),
      ]);

    const result = analyzeDraft(parsedInput.data, {
      patchVersion: patchBundle.meta.patchVersion,
      champions: patchBundle.champions,
      items: patchBundle.items,
      itemComponents: patchBundle.itemComponents,
      kaynSpells: patchBundle.kaynSpells,
      runes: patchBundle.runes,
      championTags,
      weights,
      mapNodes,
      clearGuides,
      runePlaybooks,
      benchmarksVerifiedPatch: benchmarks.verifiedPatch,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unexpected analysis error';
    const isClientInputConflict =
      message.includes('Unknown championId') ||
      message.includes('Duplicate locked role');

    return NextResponse.json(
      { error: message },
      { status: isClientInputConflict ? 400 : 500 }
    );
  }
}
