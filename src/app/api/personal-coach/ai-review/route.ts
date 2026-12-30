import { NextResponse } from 'next/server';
import { buildPersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { syncPatchData } from '@/lib/patchSync';
import { generatePersonalAiReview } from '@/lib/personalAiReview';
import type { QueueBucket } from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  readMatchupNotes,
  readPersonalCoachSettings,
  readRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let queueFilter: QueueBucket | 'ALL' = 'SOLOQ';
  let patchFilter: string | null = null;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      queue?: string;
      patch?: string | null;
    };
    const q = (body.queue ?? 'SOLOQ').toUpperCase();
    if (q === 'FLEX' || q === 'NORMAL' || q === 'OTHER' || q === 'ALL') {
      queueFilter = q;
    }
    patchFilter = body.patch?.trim() || null;
  } catch {
    // Keep defaults
  }

  const [matches, benchmarks, matchupNotes, existingRoutine, settings, patch] =
    await Promise.all([
      listPersonalMatches(),
      loadCoachBenchmarks(),
      readMatchupNotes(),
      readRoutinePlan(),
      readPersonalCoachSettings(),
      syncPatchData().catch(() => null),
    ]);

  const completedItemIds = new Set(
    (patch?.items ?? []).filter((it) => it.totalGold >= 2200).map((it) => it.id)
  );
  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );

  const diagnosis = buildPersonalCoachDiagnosis({
    matches,
    benchmarks,
    completedItemIds,
    queueFilter,
    patchFilter,
    championNamesById,
    matchupNotes,
    existingRoutine,
    tiltAlertEnabled: settings.tiltAlertEnabled,
    tiltLossStreakThreshold: settings.tiltLossStreakThreshold,
  });

  const review = await generatePersonalAiReview(diagnosis);
  return NextResponse.json(review);
}
