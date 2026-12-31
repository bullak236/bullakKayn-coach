import { NextResponse } from 'next/server';
import { buildPersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { syncPatchData } from '@/lib/patchSync';
import type { QueueBucket } from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  readMatchupNotes,
  readPersonalCoachSettings,
  readRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQueue = (url.searchParams.get('queue') ?? 'SOLOQ').toUpperCase();
  const queueFilter: QueueBucket | 'ALL' =
    rawQueue === 'FLEX' ||
    rawQueue === 'NORMAL' ||
    rawQueue === 'OTHER' ||
    rawQueue === 'ALL'
      ? rawQueue
      : 'SOLOQ';
  const seasonFilter = url.searchParams.get('season')?.trim() || 'ALL';
  const patchFilter = url.searchParams.get('patch')?.trim() || null;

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
    (patch?.items ?? [])
      .filter((it) => it.totalGold >= 2200)
      .map((it) => it.id)
  );
  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );

  const diagnosis = buildPersonalCoachDiagnosis({
    matches,
    benchmarks,
    completedItemIds,
    queueFilter,
    seasonFilter,
    patchFilter,
    championNamesById,
    matchupNotes,
    existingRoutine,
    tiltAlertEnabled: settings.tiltAlertEnabled,
    tiltLossStreakThreshold: settings.tiltLossStreakThreshold,
  });

  return NextResponse.json({
    diagnosis,
    benchmarks,
    settings,
    matchesCount: matches.length,
  });
}
