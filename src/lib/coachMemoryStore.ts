import path from 'node:path';
import { z } from 'zod';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';
import { FocusMetricKeySchema, type FocusMetricKey } from '@/lib/personalCoachSchemas';

export const CoachRecommendationSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
  text: z.string().min(1),
  targetMetric: FocusMetricKeySchema.nullable(),
  baselineMedian: z.number().nullable(),
  matchKeysCited: z.array(z.string()),
  status: z.enum(['ACTIVE', 'IMPROVED', 'UNCHANGED', 'DISMISSED']),
  evaluatedAt: z.string().nullable(),
});
export type CoachRecommendation = z.infer<typeof CoachRecommendationSchema>;

export const CoachMemoryFileSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(1),
  goals: z.array(z.string()),
  recommendations: z.array(CoachRecommendationSchema),
});
export type CoachMemoryFile = z.infer<typeof CoachMemoryFileSchema>;

const LOWER_IS_BETTER: ReadonlySet<FocusMetricKey> = new Set([
  'deaths',
  'deathsPre10',
  'firstItemMin',
  'firstBackMin',
  'deathsPreObjective',
]);

function getMemoryPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'coach-memory.json');
}

export function defaultCoachMemory(): CoachMemoryFile {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    goals: [],
    recommendations: [],
  };
}

export function readCoachMemory(
  dataDir = resolveProjectDataDir()
): Promise<CoachMemoryFile> {
  return readJsonSafe(getMemoryPath(dataDir), CoachMemoryFileSchema, defaultCoachMemory());
}

export async function saveCoachMemory(
  memory: CoachMemoryFile,
  dataDir = resolveProjectDataDir()
): Promise<CoachMemoryFile> {
  const next = CoachMemoryFileSchema.parse({
    ...memory,
    updatedAt: new Date().toISOString(),
  });
  await atomicWriteJson(getMemoryPath(dataDir), next);
  return next;
}

export async function addCoachRecommendation(params: {
  mode: CoachRecommendation['mode'];
  text: string;
  targetMetric: FocusMetricKey | null;
  baselineMedian: number | null;
  matchKeysCited: string[];
  dataDir?: string;
}): Promise<CoachMemoryFile> {
  const current = await readCoachMemory(params.dataDir);
  const rec: CoachRecommendation = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    mode: params.mode,
    text: params.text.trim(),
    targetMetric: params.targetMetric,
    baselineMedian: params.baselineMedian,
    matchKeysCited: params.matchKeysCited,
    status: 'ACTIVE',
    evaluatedAt: null,
  };
  return saveCoachMemory(
    {
      ...current,
      recommendations: [rec, ...current.recommendations].slice(0, 40),
    },
    params.dataDir
  );
}

/**
 * Pure progress evaluator comparing stored recommendation baselines against the
 * current median from `PersonalCoachDiagnosis.lpLeaks`.
 */
export function evaluateCoachMemoryProgress(
  memory: CoachMemoryFile,
  diagnosis: PersonalCoachDiagnosis
): CoachMemoryFile {
  const leakByMetric = new Map(
    diagnosis.lpLeaks.map((l) => [l.metric, l.currentMedian])
  );
  const now = new Date().toISOString();
  const recommendations = memory.recommendations.map((rec) => {
    if (rec.status !== 'ACTIVE' || !rec.targetMetric || rec.baselineMedian === null) {
      return rec;
    }
    const current = leakByMetric.get(rec.targetMetric);
    if (current === undefined) {
      // No longer shows up as an LP leak -> improved
      return { ...rec, status: 'IMPROVED' as const, evaluatedAt: now };
    }
    const lowerBetter = LOWER_IS_BETTER.has(rec.targetMetric);
    const improved = lowerBetter
      ? current < rec.baselineMedian
      : current > rec.baselineMedian;
    return {
      ...rec,
      status: improved ? ('IMPROVED' as const) : ('UNCHANGED' as const),
      evaluatedAt: now,
    };
  });

  return {
    ...memory,
    updatedAt: now,
    recommendations,
  };
}
