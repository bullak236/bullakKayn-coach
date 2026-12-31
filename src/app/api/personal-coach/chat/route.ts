import { NextResponse } from 'next/server';
import { z } from 'zod';
import { computeMatchSignals } from '@/engine/matchSignalsEngine';
import { compareAgainstOtps } from '@/engine/otpComparisonEngine';
import { buildPersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { GeminiProviderAdapter } from '@/lib/aiProviderAdapter';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { runCoachChatTurn } from '@/lib/coachChatEngine';
import {
  addCoachRecommendation,
  evaluateCoachMemoryProgress,
  readCoachMemory,
  saveCoachMemory,
} from '@/lib/coachMemoryStore';
import { loadKaynKnowledgeBase } from '@/lib/kaynKnowledgeStore';
import { readCachedOtpTimelines } from '@/lib/otpTimelineSync';
import { syncPatchData } from '@/lib/patchSync';
import { FocusMetricKeySchema } from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  readMatchupNotes,
  readPersonalCoachSettings,
  readRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const ChatRequestSchema = z.object({
  mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
  question: z.string().trim().min(1).max(600),
  enemyJunglerQuery: z.string().trim().max(80).optional(),
  saveRecommendation: z
    .object({
      text: z.string().min(1).max(300),
      targetMetric: FocusMetricKeySchema.nullable(),
      baselineMedian: z.number().nullable(),
      matchKeysCited: z.array(z.string()).default([]),
    })
    .optional(),
});

export async function GET() {
  const [memory, matches, benchmarks, matchupNotes, existingRoutine, settings, patch] =
    await Promise.all([
      readCoachMemory(),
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
  const diag = buildPersonalCoachDiagnosis({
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

  const evaluated = evaluateCoachMemoryProgress(memory, diag);
  const adapter = new GeminiProviderAdapter();
  const usage = await adapter.getUsageStatus();

  return NextResponse.json({
    memory: evaluated,
    usage,
    aiConfigured: adapter.isConfigured(),
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = ChatRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parámetros de consulta inválidos.' },
      { status: 400 }
    );
  }

  if (parsed.data.saveRecommendation) {
    const updated = await addCoachRecommendation({
      mode: parsed.data.mode,
      text: parsed.data.saveRecommendation.text,
      targetMetric: parsed.data.saveRecommendation.targetMetric,
      baselineMedian: parsed.data.saveRecommendation.baselineMedian,
      matchKeysCited: parsed.data.saveRecommendation.matchKeysCited,
    });
    return NextResponse.json({ saved: true, memory: updated });
  }

  const [matches, benchmarks, matchupNotes, existingRoutine, settings, patch, memory, knowledgeEntries] =
    await Promise.all([
      listPersonalMatches(),
      loadCoachBenchmarks(),
      readMatchupNotes(),
      readRoutinePlan(),
      readPersonalCoachSettings(),
      syncPatchData().catch(() => null),
      readCoachMemory(),
      loadKaynKnowledgeBase().catch(() => []),
    ]);

  const itemsById = new Map((patch?.items ?? []).map((i) => [i.id, i]));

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

  const evaluatedMemory = evaluateCoachMemoryProgress(memory, diagnosis);
  await saveCoachMemory(evaluatedMemory).catch(() => undefined);

  const cachedOtp = patch
    ? await readCachedOtpTimelines(patch.meta.patchVersion)
    : null;
  const soloqMatches = matches.filter((m) => m.queueBucket === 'SOLOQ');
  const matchSignals = soloqMatches
    .slice(0, 5)
    .map((m) => computeMatchSignals(m, itemsById));
  const otpComparison = cachedOtp
    ? compareAgainstOtps({
        myMatches: soloqMatches,
        otpMatches: cachedOtp.matches,
        completedItemIds,
        filters: { style: 'ALL', enemyJunglerId: null, patch: null, mapSide: 'ALL' },
      })
    : null;

  const adapter = new GeminiProviderAdapter();
  const turn = await runCoachChatTurn({
    mode: parsed.data.mode,
    question: parsed.data.question,
    enemyJunglerQuery: parsed.data.enemyJunglerQuery,
    matches: soloqMatches,
    diagnosis,
    memory: evaluatedMemory,
    otpComparison,
    matchSignals,
    knowledgeEntries,
    aiAdapter: adapter,
  });

  const usage = await adapter.getUsageStatus();
  return NextResponse.json({ turn, memory: evaluatedMemory, usage });
}
