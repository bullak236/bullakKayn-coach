import path from 'node:path';
import { z } from 'zod';
import { extractMatchMetrics } from '@/engine/personalCoachEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';
import {
  FocusMetricKeySchema,
  type FocusMetricKey,
  type NormalizedPersonalMatch,
} from '@/lib/personalCoachSchemas';

export const FeedbackReasonSchema = z.enum([
  'INCORRECT_METRIC',
  'NOT_ACTIONABLE',
  'WRONG_PRIORITY',
  'TOO_LONG',
  'HELPFUL',
  'OTHER',
]);
export type FeedbackReason = z.infer<typeof FeedbackReasonSchema>;

export const CoachFeedbackEntrySchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
  question: z.string().min(1),
  answer: z.string().min(1),
  rating: z.enum(['UP', 'DOWN']),
  reason: FeedbackReasonSchema,
  targetMetric: FocusMetricKeySchema.nullable(),
  baselineMedian: z.number().nullable(),
  note: z.string().default(''),
});
export type CoachFeedbackEntry = z.infer<typeof CoachFeedbackEntrySchema>;

const FeedbackFileSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z.array(CoachFeedbackEntrySchema),
});

const LocalEvalCasesFileSchema = z.object({
  schemaVersion: z.literal(1),
  cases: z.array(
    z.object({
      id: z.string().min(1),
      createdAt: z.string().min(1),
      sourceFeedbackId: z.string().min(1),
      mode: z.enum(['POST_MATCH', 'PRE_MATCH_MATCHUP', 'WEEKLY_REVIEW', 'FREE_QUESTION']),
      question: z.string().min(1),
      rejectedAnswer: z.string().min(1),
      reason: FeedbackReasonSchema,
      note: z.string().default(''),
    })
  ),
});

export const BlindComparisonEntrySchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  matchKey: z.string().min(1),
  externalAppLabel: z.string().min(1),
  optionAIsBullak: z.boolean(),
  bullakText: z.string().min(1),
  externalText: z.string().min(1),
  winner: z.enum(['BULLAK', 'EXTERNAL', 'TIE']).nullable(),
  resolvedAt: z.string().nullable(),
});
export type BlindComparisonEntry = z.infer<typeof BlindComparisonEntrySchema>;

const BlindComparisonsFileSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z.array(BlindComparisonEntrySchema),
});

function getFeedbackPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'coach-feedback.json');
}

function getLocalEvalCasesPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'eval-cases.json');
}

function getBlindPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'blind-comparisons.json');
}

export async function listCoachFeedback(dataDir = resolveProjectDataDir()) {
  const file = await readJsonSafe(getFeedbackPath(dataDir), FeedbackFileSchema, {
    schemaVersion: 1,
    entries: [],
  });
  return file.entries;
}

export type FeedbackOutcome = 'IMPROVED' | 'UNCHANGED' | 'AWAITING_MATCHES';

export interface EvaluatedCoachFeedbackEntry extends CoachFeedbackEntry {
  outcome: FeedbackOutcome;
  afterMedian: number | null;
  afterSampleSize: number;
}

const LOWER_IS_BETTER_METRICS: ReadonlySet<FocusMetricKey> = new Set([
  'deaths',
  'deathsPre10',
  'firstItemMin',
  'firstBackMin',
  'deathsPreObjective',
]);

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 100) / 100;
}

/**
 * Pure helper comparing each feedback entry's baseline median against later
 * SoloQ matches (`gameCreation > entry.createdAt`) to measure real improvement.
 */
export function evaluateFeedbackOutcomes(
  entries: readonly CoachFeedbackEntry[],
  soloqMatches: readonly NormalizedPersonalMatch[],
  completedItemIds: ReadonlySet<number>
): EvaluatedCoachFeedbackEntry[] {
  const metricsByKey = new Map(
    soloqMatches.map((m) => [m.matchKey, extractMatchMetrics(m, completedItemIds)])
  );

  return entries.map((entry) => {
    if (!entry.targetMetric || entry.baselineMedian === null) {
      return {
        ...entry,
        outcome: 'AWAITING_MATCHES',
        afterMedian: null,
        afterSampleSize: 0,
      };
    }

    const createdMs = Date.parse(entry.createdAt);
    const values: number[] = [];
    for (const m of soloqMatches) {
      if (m.isRemake || m.queueBucket !== 'SOLOQ') continue;
      if (Number.isFinite(createdMs) && m.gameCreation <= createdMs) continue;
      const extracted = metricsByKey.get(m.matchKey);
      if (!extracted) continue;
      const rawVal = extracted[entry.targetMetric];
      if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        values.push(rawVal);
      }
    }

    const afterMedian = median(values);
    if (afterMedian === null) {
      return {
        ...entry,
        outcome: 'AWAITING_MATCHES',
        afterMedian: null,
        afterSampleSize: 0,
      };
    }

    const improved = LOWER_IS_BETTER_METRICS.has(entry.targetMetric)
      ? afterMedian < entry.baselineMedian
      : afterMedian > entry.baselineMedian;

    return {
      ...entry,
      outcome: improved ? 'IMPROVED' : 'UNCHANGED',
      afterMedian,
      afterSampleSize: values.length,
    };
  });
}

export async function addCoachFeedback(params: {
  mode: CoachFeedbackEntry['mode'];
  question: string;
  answer: string;
  rating: 'UP' | 'DOWN';
  reason: FeedbackReason;
  targetMetric: FocusMetricKey | null;
  baselineMedian: number | null;
  note?: string;
  dataDir?: string;
}): Promise<{ entry: CoachFeedbackEntry; addedToEvalCases: boolean }> {
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const filePath = getFeedbackPath(dataDir);
  const current = await readJsonSafe(filePath, FeedbackFileSchema, {
    schemaVersion: 1,
    entries: [],
  });

  const entry: CoachFeedbackEntry = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    mode: params.mode,
    question: params.question.trim().slice(0, 400),
    answer: params.answer.trim().slice(0, 1200),
    rating: params.rating,
    reason: params.reason,
    targetMetric: params.targetMetric,
    baselineMedian: params.baselineMedian,
    note: (params.note ?? '').trim().slice(0, 300),
  };

  await atomicWriteJson(filePath, {
    schemaVersion: 1,
    entries: [entry, ...current.entries].slice(0, 200),
  });

  let addedToEvalCases = false;
  if (entry.rating === 'DOWN') {
    const evalPath = getLocalEvalCasesPath(dataDir);
    const evalFile = await readJsonSafe(evalPath, LocalEvalCasesFileSchema, {
      schemaVersion: 1,
      cases: [],
    });
    await atomicWriteJson(evalPath, {
      schemaVersion: 1,
      cases: [
        {
          id: `local_eval_${Date.now()}`,
          createdAt: entry.createdAt,
          sourceFeedbackId: entry.id,
          mode: entry.mode,
          question: entry.question,
          rejectedAnswer: entry.answer,
          reason: entry.reason,
          note: entry.note,
        },
        ...evalFile.cases,
      ].slice(0, 200),
    });
    addedToEvalCases = true;
  }

  return { entry, addedToEvalCases };
}

export async function listBlindComparisons(dataDir = resolveProjectDataDir()) {
  const file = await readJsonSafe(getBlindPath(dataDir), BlindComparisonsFileSchema, {
    schemaVersion: 1,
    entries: [],
  });
  const scoreboard = {
    totalResolved: file.entries.filter((e) => e.winner !== null).length,
    bullakWins: file.entries.filter((e) => e.winner === 'BULLAK').length,
    externalWins: file.entries.filter((e) => e.winner === 'EXTERNAL').length,
    ties: file.entries.filter((e) => e.winner === 'TIE').length,
  };
  return { entries: file.entries, scoreboard };
}

export async function createBlindComparison(params: {
  matchKey: string;
  externalAppLabel: string;
  bullakText: string;
  externalText: string;
  dataDir?: string;
}): Promise<BlindComparisonEntry> {
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const filePath = getBlindPath(dataDir);
  const current = await readJsonSafe(filePath, BlindComparisonsFileSchema, {
    schemaVersion: 1,
    entries: [],
  });

  const entry: BlindComparisonEntry = {
    id: `bc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    matchKey: params.matchKey.trim(),
    externalAppLabel: params.externalAppLabel.trim() || 'App externa',
    optionAIsBullak: Math.random() >= 0.5,
    bullakText: params.bullakText.trim().slice(0, 1200),
    externalText: params.externalText.trim().slice(0, 1200),
    winner: null,
    resolvedAt: null,
  };

  await atomicWriteJson(filePath, {
    schemaVersion: 1,
    entries: [entry, ...current.entries].slice(0, 100),
  });
  return entry;
}

export async function resolveBlindComparison(params: {
  id: string;
  pickedSide: 'A' | 'B' | 'TIE';
  dataDir?: string;
}): Promise<BlindComparisonEntry | null> {
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const filePath = getBlindPath(dataDir);
  const current = await readJsonSafe(filePath, BlindComparisonsFileSchema, {
    schemaVersion: 1,
    entries: [],
  });
  const idx = current.entries.findIndex((e) => e.id === params.id);
  if (idx === -1) return null;

  const target = current.entries[idx]!;
  const winner: BlindComparisonEntry['winner'] =
    params.pickedSide === 'TIE'
      ? 'TIE'
      : params.pickedSide === 'A'
        ? target.optionAIsBullak
          ? 'BULLAK'
          : 'EXTERNAL'
        : target.optionAIsBullak
          ? 'EXTERNAL'
          : 'BULLAK';

  const updated: BlindComparisonEntry = {
    ...target,
    winner,
    resolvedAt: new Date().toISOString(),
  };
  const nextEntries = [...current.entries];
  nextEntries[idx] = updated;
  await atomicWriteJson(filePath, { schemaVersion: 1, entries: nextEntries });
  return updated;
}
