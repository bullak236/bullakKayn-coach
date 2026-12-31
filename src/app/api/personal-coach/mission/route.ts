import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  evaluateActiveMission,
  MissionComparatorSchema,
  proposeNextMission,
  summarizeMissionHistory,
} from '@/engine/matchMissionEngine';
import { buildPersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import {
  readMissionsFile,
  saveMissionsFile,
  startMission,
} from '@/lib/matchMissionStore';
import { syncPatchData } from '@/lib/patchSync';
import { FocusMetricKeySchema } from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  readMatchupNotes,
  readPersonalCoachSettings,
  readRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const PostMissionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept_suggested') }),
  z.object({ action: z.literal('dismiss') }),
  z.object({
    action: z.literal('custom'),
    metric: FocusMetricKeySchema,
    title: z.string().trim().min(3).max(80),
    description: z.string().trim().min(3).max(200),
    comparator: MissionComparatorSchema,
    targetValue: z.number(),
    baselineMedian: z.number().nullable().default(null),
  }),
]);

async function loadMissionContext() {
  const [matches, benchmarks, matchupNotes, existingRoutine, settings, patch, file] =
    await Promise.all([
      listPersonalMatches(),
      loadCoachBenchmarks(),
      readMatchupNotes(),
      readRoutinePlan(),
      readPersonalCoachSettings(),
      syncPatchData().catch(() => null),
      readMissionsFile(),
    ]);

  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );
  const soloqMatches = matches
    .filter((m) => !m.isRemake && m.queueBucket === 'SOLOQ')
    .sort((a, b) => b.gameCreation - a.gameCreation);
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

  return { soloqMatches, completedItemIds, diagnosis, file };
}

export async function GET() {
  const ctx = await loadMissionContext();
  let file = ctx.file;

  if (file.active) {
    const evaluated = evaluateActiveMission(
      file.active,
      ctx.soloqMatches,
      ctx.completedItemIds
    );
    if (evaluated.status !== 'PENDING') {
      file = await saveMissionsFile({
        schemaVersion: 1,
        active: null,
        history: [evaluated, ...file.history],
      });
    }
  }

  const latestMatchKey = ctx.soloqMatches[0]?.matchKey ?? null;
  return NextResponse.json({
    active: file.active,
    suggested: proposeNextMission(ctx.diagnosis, latestMatchKey),
    history: file.history.slice(0, 10),
    stats: summarizeMissionHistory(file.history),
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = PostMissionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos de misión inválidos.' },
      { status: 400 }
    );
  }

  const ctx = await loadMissionContext();
  const latestMatchKey = ctx.soloqMatches[0]?.matchKey ?? null;
  let file = ctx.file;

  if (parsed.data.action === 'dismiss') {
    if (file.active) {
      file = await saveMissionsFile({
        schemaVersion: 1,
        active: null,
        history: [
          {
            ...file.active,
            status: 'DISMISSED',
            evaluatedAt: new Date().toISOString(),
          },
          ...file.history,
        ],
      });
    }
  } else if (parsed.data.action === 'accept_suggested') {
    file = await startMission(proposeNextMission(ctx.diagnosis, latestMatchKey));
  } else {
    file = await startMission({
      lastKnownMatchKey: latestMatchKey,
      metric: parsed.data.metric,
      title: parsed.data.title,
      description: parsed.data.description,
      comparator: parsed.data.comparator,
      targetValue: parsed.data.targetValue,
      baselineMedian: parsed.data.baselineMedian,
      status: 'PENDING',
      evaluatedMatchKey: null,
      actualValue: null,
      evaluatedAt: null,
    });
  }

  return NextResponse.json({
    active: file.active,
    suggested: proposeNextMission(ctx.diagnosis, latestMatchKey),
    history: file.history.slice(0, 10),
    stats: summarizeMissionHistory(file.history),
  });
}
