import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addCoachFeedback,
  evaluateFeedbackOutcomes,
  FeedbackReasonSchema,
  listCoachFeedback,
} from '@/lib/coachEvaluationStore';
import { syncPatchData } from '@/lib/patchSync';
import { FocusMetricKeySchema } from '@/lib/personalCoachSchemas';
import { listPersonalMatches } from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const CreateFeedbackSchema = z.object({
  mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
  question: z.string().min(1).max(400),
  answer: z.string().min(1).max(1200),
  rating: z.enum(['UP', 'DOWN']),
  reason: FeedbackReasonSchema,
  targetMetric: FocusMetricKeySchema.nullable().default(null),
  baselineMedian: z.number().nullable().default(null),
  note: z.string().max(300).optional(),
});

export async function GET() {
  const [entries, matches, patch] = await Promise.all([
    listCoachFeedback(),
    listPersonalMatches(),
    syncPatchData().catch(() => null),
  ]);
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const soloqMatches = matches.filter((m) => m.queueBucket === 'SOLOQ');
  const evaluated = evaluateFeedbackOutcomes(entries, soloqMatches, completedItemIds);

  return NextResponse.json({
    total: evaluated.length,
    upCount: evaluated.filter((e) => e.rating === 'UP').length,
    downCount: evaluated.filter((e) => e.rating === 'DOWN').length,
    improvedCount: evaluated.filter((e) => e.outcome === 'IMPROVED').length,
    entries: evaluated.slice(0, 25),
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = CreateFeedbackSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos de feedback inválidos.' },
      { status: 400 }
    );
  }
  const result = await addCoachFeedback(parsed.data);
  return NextResponse.json(result);
}
