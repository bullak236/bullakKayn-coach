import { NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluateExperiment } from '@/engine/experimentsEngine';
import { addExperiment, readExperiments } from '@/lib/experimentsStore';
import { syncPatchData } from '@/lib/patchSync';
import { FocusMetricKeySchema } from '@/lib/personalCoachSchemas';
import { listPersonalMatches } from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const CreateExperimentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  hypothesis: z.string().trim().min(3).max(200),
  metricFocus: FocusMetricKeySchema,
  targetGames: z.number().int().min(3).max(50),
});

async function buildEvaluations() {
  const [experiments, matches, patch] = await Promise.all([
    readExperiments(),
    listPersonalMatches(),
    syncPatchData().catch(() => null),
  ]);
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const soloqMatches = matches.filter((m) => m.queueBucket === 'SOLOQ');
  return experiments.map((exp) =>
    evaluateExperiment(exp, soloqMatches, completedItemIds)
  );
}

export async function GET() {
  return NextResponse.json({ evaluations: await buildEvaluations() });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = CreateExperimentSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos de experimento inválidos.' },
      { status: 400 }
    );
  }
  await addExperiment(parsed.data);
  return NextResponse.json({ evaluations: await buildEvaluations() });
}
