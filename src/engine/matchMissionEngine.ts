import { z } from 'zod';
import {
  extractMatchMetrics,
  type PersonalCoachDiagnosis,
} from '@/engine/personalCoachEngine';
import {
  FocusMetricKeySchema,
  type FocusMetricKey,
  type NormalizedPersonalMatch,
} from '@/lib/personalCoachSchemas';

export const MissionComparatorSchema = z.enum(['LTE', 'GTE']);
export type MissionComparator = z.infer<typeof MissionComparatorSchema>;

export const MissionStatusSchema = z.enum([
  'PENDING',
  'COMPLETED',
  'FAILED',
  'NO_DATA',
  'DISMISSED',
]);
export type MissionStatus = z.infer<typeof MissionStatusSchema>;

export const MatchMissionRecordSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  lastKnownMatchKey: z.string().nullable(),
  metric: FocusMetricKeySchema,
  title: z.string().min(3),
  description: z.string().min(3),
  comparator: MissionComparatorSchema,
  targetValue: z.number(),
  baselineMedian: z.number().nullable(),
  status: MissionStatusSchema,
  evaluatedMatchKey: z.string().nullable(),
  actualValue: z.number().nullable(),
  evaluatedAt: z.string().nullable(),
});
export type MatchMissionRecord = z.infer<typeof MatchMissionRecordSchema>;

export interface MissionHistorySummary {
  totalEvaluated: number;
  completed: number;
  failed: number;
  completionRate: number | null;
  currentStreak: number;
}

const LOWER_IS_BETTER: ReadonlySet<FocusMetricKey> = new Set([
  'deaths',
  'deathsPre10',
  'firstItemMin',
  'firstBackMin',
  'deathsPreObjective',
]);

export function proposeNextMission(
  diagnosis: PersonalCoachDiagnosis,
  lastKnownMatchKey: string | null
): Omit<MatchMissionRecord, 'id' | 'createdAt'> {
  const topLeak = diagnosis.lpLeaks[0];
  if (topLeak) {
    const comparator: MissionComparator = LOWER_IS_BETTER.has(topLeak.metric)
      ? 'LTE'
      : 'GTE';
    const op = comparator === 'LTE' ? '≤' : '≥';
    return {
      lastKnownMatchKey,
      metric: topLeak.metric,
      title: `${topLeak.label} ${op} ${topLeak.personalTarget}`,
      description: `Tu mediana actual es ${topLeak.currentMedian} en ${topLeak.sampleSize} partidas. Cumplí ${op} ${topLeak.personalTarget} en tu próxima SoloQ.`,
      comparator,
      targetValue: topLeak.personalTarget,
      baselineMedian: topLeak.currentMedian,
      status: 'PENDING',
      evaluatedMatchKey: null,
      actualValue: null,
      evaluatedAt: null,
    };
  }

  return {
    lastKnownMatchKey,
    metric: 'deaths',
    title: 'Muertes totales ≤ 5',
    description: 'Mantené tu próxima partida SoloQ controlada con 5 muertes o menos.',
    comparator: 'LTE',
    targetValue: 5,
    baselineMedian: null,
    status: 'PENDING',
    evaluatedMatchKey: null,
    actualValue: null,
    evaluatedAt: null,
  };
}

export function evaluateActiveMission(
  mission: MatchMissionRecord,
  soloqMatches: readonly NormalizedPersonalMatch[],
  completedItemIds: ReadonlySet<number>
): MatchMissionRecord {
  if (mission.status !== 'PENDING') return mission;

  const createdMs = Date.parse(mission.createdAt);
  const candidates = soloqMatches
    .filter((m) => !m.isRemake && m.queueBucket === 'SOLOQ')
    .filter((m) => m.matchKey !== mission.lastKnownMatchKey)
    .filter((m) => (Number.isFinite(createdMs) ? m.gameCreation > createdMs : false))
    .sort((a, b) => a.gameCreation - b.gameCreation);

  const nextMatch = candidates[0];
  if (!nextMatch) return mission;

  const extracted = extractMatchMetrics(nextMatch, completedItemIds);
  const actual = extracted[mission.metric];
  const now = new Date().toISOString();

  if (typeof actual !== 'number' || !Number.isFinite(actual)) {
    return {
      ...mission,
      status: 'NO_DATA',
      evaluatedMatchKey: nextMatch.matchKey,
      actualValue: null,
      evaluatedAt: now,
    };
  }

  const passed =
    mission.comparator === 'LTE'
      ? actual <= mission.targetValue
      : actual >= mission.targetValue;

  return {
    ...mission,
    status: passed ? 'COMPLETED' : 'FAILED',
    evaluatedMatchKey: nextMatch.matchKey,
    actualValue: actual,
    evaluatedAt: now,
  };
}

export function summarizeMissionHistory(
  history: readonly MatchMissionRecord[]
): MissionHistorySummary {
  const graded = history.filter(
    (m) => m.status === 'COMPLETED' || m.status === 'FAILED'
  );
  const completed = graded.filter((m) => m.status === 'COMPLETED').length;
  const failed = graded.length - completed;
  const completionRate =
    graded.length > 0 ? Math.round((completed / graded.length) * 1000) / 10 : null;

  let currentStreak = 0;
  for (const m of graded) {
    if (m.status === 'COMPLETED') currentStreak++;
    else break;
  }

  return {
    totalEvaluated: graded.length,
    completed,
    failed,
    completionRate,
    currentStreak,
  };
}
