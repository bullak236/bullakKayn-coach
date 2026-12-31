import { z } from 'zod';
import { extractMatchMetrics } from '@/engine/personalCoachEngine';
import {
  FocusMetricKeySchema,
  type NormalizedPersonalMatch,
} from '@/lib/personalCoachSchemas';

export const CoachingExperimentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  hypothesis: z.string().min(1).max(200),
  metricFocus: FocusMetricKeySchema,
  targetGames: z.number().int().min(3).max(50),
  startedAt: z.string().min(1),
});
export type CoachingExperiment = z.infer<typeof CoachingExperimentSchema>;

export interface ExperimentEvaluation {
  experiment: CoachingExperiment;
  status: 'IN_PROGRESS' | 'COMPLETED';
  beforeSampleSize: number;
  afterSampleSize: number;
  beforeMedian: number | null;
  afterMedian: number | null;
  delta: number | null;
  disclaimer: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function evaluateExperiment(
  exp: CoachingExperiment,
  matches: readonly NormalizedPersonalMatch[],
  completedItemIds: ReadonlySet<number>
): ExperimentEvaluation {
  const startMs = Date.parse(exp.startedAt);
  const valid = [...matches]
    .filter((m) => !m.isRemake && m.mapId === 11)
    .sort((a, b) => a.gameCreation - b.gameCreation);

  const before = valid
    .filter((m) => m.gameCreation < startMs)
    .slice(-exp.targetGames);
  const after = valid
    .filter((m) => m.gameCreation >= startMs)
    .slice(0, exp.targetGames);

  const bVals = before
    .map((m) => extractMatchMetrics(m, completedItemIds)[exp.metricFocus])
    .filter((v): v is number => v !== null);
  const aVals = after
    .map((m) => extractMatchMetrics(m, completedItemIds)[exp.metricFocus])
    .filter((v): v is number => v !== null);

  const bm = median(bVals);
  const am = median(aVals);
  const beforeMedian = bm !== null ? round2(bm) : null;
  const afterMedian = am !== null ? round2(am) : null;
  const delta =
    beforeMedian !== null && afterMedian !== null
      ? round2(afterMedian - beforeMedian)
      : null;

  return {
    experiment: exp,
    status: after.length >= exp.targetGames ? 'COMPLETED' : 'IN_PROGRESS',
    beforeSampleSize: bVals.length,
    afterSampleSize: aVals.length,
    beforeMedian,
    afterMedian,
    delta,
    disclaimer:
      'Pista observacional, no prueba estadística (muestra chica y sin control de compañeros/matchups).',
  };
}
