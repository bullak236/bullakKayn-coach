import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { MAX_GHOST_FRAMES, type WarmupForm, type WarmupPhase } from '@/engine/warmup/types';
import {
  buildWarmupCoachFeedback,
  type WarmupCoachFeedback,
} from '@/engine/warmupCoachEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';

export const WarmupPhaseSchema = z.enum(['PHASE_1', 'PHASE_2', 'PHASE_3', 'PHASE_4']);
export const WarmupFormSchema = z.enum(['SHADOW_ASSASSIN', 'RHAAST']);
export const WarmupMoveModeSchema = z.enum(['RIGHT_CLICK', 'FOLLOW_CURSOR']);

export const WarmupKeybindsSchema = z.object({
  q: z.string().trim().min(1).max(12).default('Q'),
  w: z.string().trim().min(1).max(12).default('W'),
  e: z.string().trim().min(1).max(12).default('E'),
  flash: z.string().trim().min(1).max(12).default('D'),
  smite: z.string().trim().min(1).max(12).default('F'),
  moveMode: WarmupMoveModeSchema.default('RIGHT_CLICK'),
});
export type WarmupKeybinds = z.infer<typeof WarmupKeybindsSchema>;

export const GhostFrameSchema = z.object({
  t: z.number().int().nonnegative(),
  x: z.number().finite(),
  y: z.number().finite(),
  e: z.union([z.literal(0), z.literal(1)]),
});

export const SmiteAttemptRecordSchema = z.object({
  raceId: z.number().int(),
  playerHpOnCast: z.number().nullable(),
  lethalHp: z.number(),
  deltaHp: z.number().nullable(),
  thiefActive: z.boolean(),
  thiefAttemptHp: z.number().nullable(),
  outcome: z.enum([
    'EXACT_KILL',
    'PREEMPTIVE_BEAT_THIEF',
    'EARLY_LEFT_ALIVE',
    'LATE_STOLEN_BY_THIEF',
  ]),
  elapsedMs: z.number().nonnegative(),
});

export const WarmupSessionSummarySchema = z.object({
  phase: WarmupPhaseSchema,
  form: WarmupFormSchema,
  seed: z.number().int().nonnegative(),
  dailyDateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  score: z.number().finite().nonnegative(),
  survivalSec: z.number().finite().nonnegative(),
  avgReactionMs: z.number().finite().nonnegative().nullable(),
  dodgeRate: z.number().finite().min(0).max(100),
  nearMisses: z.number().int().nonnegative(),
  hitsByKind: z.object({
    LINEAR: z.number().int().nonnegative(),
    AOE_CIRCLE: z.number().int().nonnegative(),
    CONE: z.number().int().nonnegative(),
  }),
  hitsDuringWCast: z.number().int().nonnegative(),
  qClutchDodges: z.number().int().nonnegative(),
  eWallCrosses: z.number().int().nonnegative(),
  flashSaves: z.number().int().nonnegative(),
  wAccuracy: z.number().finite().min(0).max(100).nullable(),
  wqCombos: z.number().int().nonnegative(),
  smiteAttempts: z.array(SmiteAttemptRecordSchema),
  avgSmiteErrorAbsHp: z.number().finite().nonnegative().nullable(),
  finalAdaptiveMult: z.number().finite().positive(),
  ghostFrames: z.array(GhostFrameSchema).max(MAX_GHOST_FRAMES),
});
export type ValidatedWarmupSessionSummary = z.infer<typeof WarmupSessionSummarySchema>;

export const WarmupBestSlotSchema = z.object({
  phase: WarmupPhaseSchema,
  form: WarmupFormSchema,
  score: z.number().finite().nonnegative(),
  survivalSec: z.number().finite().nonnegative(),
  avgReactionMs: z.number().finite().nonnegative().nullable(),
  dodgeRate: z.number().finite().min(0).max(100),
  avgSmiteErrorAbsHp: z.number().finite().nonnegative().nullable(),
  seed: z.number().int().nonnegative(),
  achievedAt: z.string().min(1),
  ghostFrames: z.array(GhostFrameSchema).max(MAX_GHOST_FRAMES),
});
export type WarmupBestSlot = z.infer<typeof WarmupBestSlotSchema>;

export const WarmupRecentSessionSchema = WarmupSessionSummarySchema.omit({
  ghostFrames: true,
}).extend({
  recordedAt: z.string().min(1),
  failureCategory: z.enum([
    'DECISION_TIMING',
    'EXECUTION_REACTION',
    'MIXED',
    'CLEAN',
  ]),
});
export type WarmupRecentSession = z.infer<typeof WarmupRecentSessionSchema>;

export const WarmupDailyRecordSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  seed: z.number().int().nonnegative(),
  bestScore: z.number().finite().nonnegative(),
  bestSurvivalSec: z.number().finite().nonnegative(),
  bestReactionMs: z.number().finite().nonnegative().nullable(),
  attempts: z.number().int().positive(),
  updatedAt: z.string().min(1),
});
export type WarmupDailyRecord = z.infer<typeof WarmupDailyRecordSchema>;

export const WarmupStatsFileSchema = z.object({
  schemaVersion: z.literal(1),
  soundEnabled: z.boolean().default(false),
  ghostEnabled: z.boolean().default(true),
  keybinds: WarmupKeybindsSchema,
  bestBySlot: z.record(z.string(), WarmupBestSlotSchema),
  dailyHistory: z.record(z.string(), WarmupDailyRecordSchema),
  recentSessions: z.array(WarmupRecentSessionSchema),
});
export type WarmupStatsFile = z.infer<typeof WarmupStatsFileSchema>;

const MAX_RECENT_SESSIONS = 50;
const MAX_DAILY_HISTORY_DAYS = 45;

export function makeWarmupSlotKey(phase: WarmupPhase, form: WarmupForm): string {
  return `${phase}::${form}`;
}

export function createDefaultWarmupStats(): WarmupStatsFile {
  return {
    schemaVersion: 1,
    soundEnabled: false,
    ghostEnabled: true,
    keybinds: {
      q: 'Q',
      w: 'W',
      e: 'E',
      flash: 'D',
      smite: 'F',
      moveMode: 'RIGHT_CLICK',
    },
    bestBySlot: {},
    dailyHistory: {},
    recentSessions: [],
  };
}

function getWarmupStatsPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'warmup-stats.json');
}

export async function readWarmupStats(dataDir?: string): Promise<WarmupStatsFile> {
  return readJsonSafe(
    getWarmupStatsPath(dataDir),
    WarmupStatsFileSchema,
    createDefaultWarmupStats()
  );
}

export async function recordWarmupSession(
  rawSummary: unknown,
  dataDir?: string
): Promise<{
  stats: WarmupStatsFile;
  feedback: WarmupCoachFeedback;
}> {
  const summary = WarmupSessionSummarySchema.parse(rawSummary);
  const filePath = getWarmupStatsPath(dataDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const current = await readWarmupStats(dataDir);
  const nowIso = new Date().toISOString();

  const slotKey = makeWarmupSlotKey(summary.phase, summary.form);
  const prevBest = current.bestBySlot[slotKey] ?? null;

  const feedback = buildWarmupCoachFeedback(
    summary,
    prevBest
      ? {
          score: prevBest.score,
          survivalSec: prevBest.survivalSec,
          avgReactionMs: prevBest.avgReactionMs,
          dodgeRate: prevBest.dodgeRate,
          avgSmiteErrorAbsHp: prevBest.avgSmiteErrorAbsHp,
        }
      : null
  );

  const nextBestBySlot = { ...current.bestBySlot };
  if (feedback.isNewRecord) {
    nextBestBySlot[slotKey] = {
      phase: summary.phase,
      form: summary.form,
      score: summary.score,
      survivalSec: summary.survivalSec,
      avgReactionMs: summary.avgReactionMs,
      dodgeRate: summary.dodgeRate,
      avgSmiteErrorAbsHp: summary.avgSmiteErrorAbsHp,
      seed: summary.seed,
      achievedAt: nowIso,
      ghostFrames: summary.ghostFrames.slice(-MAX_GHOST_FRAMES),
    };
  }

  const nextDaily = { ...current.dailyHistory };
  if (summary.dailyDateKey) {
    const existingDay = nextDaily[summary.dailyDateKey];
    nextDaily[summary.dailyDateKey] = {
      dateKey: summary.dailyDateKey,
      seed: summary.seed,
      bestScore: existingDay
        ? Math.max(existingDay.bestScore, summary.score)
        : summary.score,
      bestSurvivalSec: existingDay
        ? Math.max(existingDay.bestSurvivalSec, summary.survivalSec)
        : summary.survivalSec,
      bestReactionMs:
        existingDay?.bestReactionMs != null && summary.avgReactionMs != null
          ? Math.min(existingDay.bestReactionMs, summary.avgReactionMs)
          : (summary.avgReactionMs ?? existingDay?.bestReactionMs ?? null),
      attempts: (existingDay?.attempts ?? 0) + 1,
      updatedAt: nowIso,
    };
    const keys = Object.keys(nextDaily).sort();
    while (keys.length > MAX_DAILY_HISTORY_DAYS) {
      const oldest = keys.shift()!;
      delete nextDaily[oldest];
    }
  }

  const { ghostFrames: _omittedGhost, ...summaryWithoutGhost } = summary;
  void _omittedGhost;
  const recentEntry: WarmupRecentSession = {
    ...summaryWithoutGhost,
    recordedAt: nowIso,
    failureCategory: feedback.failureCategory,
  };

  const nextStats: WarmupStatsFile = {
    ...current,
    bestBySlot: nextBestBySlot,
    dailyHistory: nextDaily,
    recentSessions: [recentEntry, ...current.recentSessions].slice(
      0,
      MAX_RECENT_SESSIONS
    ),
  };

  await atomicWriteJson(filePath, nextStats);
  return { stats: nextStats, feedback };
}

export async function updateWarmupSettings(
  patch: {
    soundEnabled?: boolean;
    ghostEnabled?: boolean;
    keybinds?: Partial<WarmupKeybinds>;
  },
  dataDir?: string
): Promise<WarmupStatsFile> {
  const filePath = getWarmupStatsPath(dataDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const current = await readWarmupStats(dataDir);

  const nextStats: WarmupStatsFile = {
    ...current,
    soundEnabled:
      typeof patch.soundEnabled === 'boolean'
        ? patch.soundEnabled
        : current.soundEnabled,
    ghostEnabled:
      typeof patch.ghostEnabled === 'boolean'
        ? patch.ghostEnabled
        : current.ghostEnabled,
    keybinds: patch.keybinds
      ? WarmupKeybindsSchema.parse({ ...current.keybinds, ...patch.keybinds })
      : current.keybinds,
  };

  await atomicWriteJson(filePath, nextStats);
  return nextStats;
}
