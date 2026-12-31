import { NextResponse } from 'next/server';
import { buildPersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { buildWeeklyReport } from '@/engine/weeklyReportEngine';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { syncPatchData } from '@/lib/patchSync';
import {
  listPersonalMatches,
  readMatchupNotes,
  readPersonalCoachSettings,
  readRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function GET() {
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
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );
  const diagnosis = buildPersonalCoachDiagnosis({
    matches,
    benchmarks,
    completedItemIds,
    queueFilter: 'SOLOQ',
    patchFilter: null,
    championNamesById,
    matchupNotes,
    existingRoutine,
    tiltAlertEnabled: settings.tiltAlertEnabled,
    tiltLossStreakThreshold: settings.tiltLossStreakThreshold,
  });

  const soloqMatches = matches.filter((m) => m.queueBucket === 'SOLOQ');
  const report = buildWeeklyReport({ matches: soloqMatches, diagnosis });
  return NextResponse.json({ report });
}
