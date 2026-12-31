import { z } from 'zod';
import { KaynFormSchema, MapSideSchema, RoleSchema, SpellSlotSchema } from '@/lib/schemas';

export const PERSONAL_MATCH_SCHEMA_VERSION = 1 as const;

export const QueueBucketSchema = z.enum(['SOLOQ', 'FLEX', 'NORMAL', 'OTHER']);
export type QueueBucket = z.infer<typeof QueueBucketSchema>;

export const PersonalMatchSourceSchema = z.enum(['LCU', 'RIOT_API']);
export type PersonalMatchSource = z.infer<typeof PersonalMatchSourceSchema>;

export const PersonalTransformSchema = z.enum(['RHAAST', 'SHADOW_ASSASSIN', 'NONE']);
export type PersonalTransform = z.infer<typeof PersonalTransformSchema>;

export const DeathCauseTagSchema = z.enum([
  'INVADE_SIN_INFO',
  'GANK_FORZADO',
  'PELEA_OBJETIVO',
  'UNO_V_UNO_SIN_FORMA',
  'SOBRE_EXTENSION',
]);
export type DeathCauseTag = z.infer<typeof DeathCauseTagSchema>;

export const DeathEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  killerChampionId: z.number().int().nullable(),
  assistingCount: z.number().int().nonnegative().nullable().optional(),
  causeTag: DeathCauseTagSchema.nullable(),
});
export type DeathEvent = z.infer<typeof DeathEventSchema>;

export const KillEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  victimChampionId: z.number().int().nullable(),
});
export type KillEvent = z.infer<typeof KillEventSchema>;

export const ObjectiveEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  monsterType: z.string().min(1),
  monsterSubType: z.string().nullable(),
  teamId: z.number().int().nullable(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  participantInvolved: z.boolean(),
  assistingCount: z.number().int().nonnegative().nullable().optional(),
});
export type ObjectiveEvent = z.infer<typeof ObjectiveEventSchema>;

export const BuildingKillEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  teamId: z.number().int().nullable(),
  buildingType: z.string().min(1),
  laneType: z.string().nullable(),
  x: z.number().nullable(),
  y: z.number().nullable(),
});
export type BuildingKillEvent = z.infer<typeof BuildingKillEventSchema>;

export const TimelineItemPurchaseEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  type: z.enum(['ITEM_PURCHASED', 'ITEM_UNDO', 'ITEM_SOLD', 'ITEM_DESTROYED']),
  itemId: z.number().int().nonnegative(),
  beforeId: z.number().int().nonnegative().nullable(),
  afterId: z.number().int().nonnegative().nullable(),
});
export type TimelineItemPurchaseEvent = z.infer<typeof TimelineItemPurchaseEventSchema>;

export const TimelineSkillLevelEventSchema = z.object({
  timestampSec: z.number().nonnegative(),
  skillSlot: SpellSlotSchema,
  level: z.number().int().min(1).max(18).nullable(),
});
export type TimelineSkillLevelEvent = z.infer<typeof TimelineSkillLevelEventSchema>;

export const TimelineMinuteFrameSchema = z.object({
  minute: z.number().int().nonnegative(),
  timestampSec: z.number().nonnegative(),
  gold: z.number().nullable(),
  currentGold: z.number().nullable().default(null),
  xp: z.number().nullable(),
  level: z.number().int().nullable(),
  minionsKilled: z.number().int().nullable(),
  jungleMinionsKilled: z.number().int().nullable(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  enemyJgGold: z.number().nullable(),
  enemyJgXp: z.number().nullable(),
  enemyJgCs: z.number().nullable(),
  enemyJgLevel: z.number().int().nullable().optional(),
});
export type TimelineMinuteFrame = z.infer<typeof TimelineMinuteFrameSchema>;

export const NormalizedTimelineSchema = z.object({
  frames: z.array(TimelineMinuteFrameSchema),
  itemEvents: z.array(TimelineItemPurchaseEventSchema),
  skillEvents: z.array(TimelineSkillLevelEventSchema),
  deaths: z.array(DeathEventSchema),
  kills: z.array(KillEventSchema),
  objectives: z.array(ObjectiveEventSchema),
  buildings: z.array(BuildingKillEventSchema).optional(),
  transformMinuteSec: z.number().nonnegative().nullable(),
});
export type NormalizedTimeline = z.infer<typeof NormalizedTimelineSchema>;

export const NormalizedPersonalStatsSchema = z.object({
  kills: z.number().int().nonnegative().nullable(),
  deaths: z.number().int().nonnegative().nullable(),
  assists: z.number().int().nonnegative().nullable(),
  laneMinionsKilled: z.number().int().nonnegative().nullable(),
  jungleMinionsKilled: z.number().int().nonnegative().nullable(),
  totalCs: z.number().int().nonnegative().nullable(),
  totalDamageToChampions: z.number().nonnegative().nullable(),
  visionScore: z.number().nonnegative().nullable(),
  controlWardsBought: z.number().int().nonnegative().nullable(),
  wardsKilled: z.number().int().nonnegative().nullable(),
  teamKills: z.number().int().nonnegative().nullable(),
  items: z.array(z.number().int().nonnegative()),
  keystoneRuneId: z.number().int().positive().nullable(),
  perkVars: z.record(z.string(), z.number()).nullable(),
  totalTimeSpentDeadSec: z.number().nonnegative().nullable(),
  challenges: z.record(z.string(), z.number()).nullable(),
});
export type NormalizedPersonalStats = z.infer<typeof NormalizedPersonalStatsSchema>;

export const PostGameReviewSchema = z.object({
  transform: PersonalTransformSchema.nullable(),
  style: KaynFormSchema.nullable(),
  suggestedFormByEngine: KaynFormSchema.nullable().default(null),
  deathTags: z.record(z.string(), DeathCauseTagSchema).default({}),
  note: z.string().default(''),
  reviewedAt: z.string().nullable().default(null),
});
export type PostGameReview = z.infer<typeof PostGameReviewSchema>;

export const NormalizedPersonalMatchSchema = z.object({
  schemaVersion: z.literal(PERSONAL_MATCH_SCHEMA_VERSION),
  matchKey: z.string().min(3),
  platformId: z.string().min(2),
  gameId: z.number().int().positive(),
  queueId: z.number().int().nonnegative(),
  queueBucket: QueueBucketSchema,
  mapId: z.literal(11),
  gameVersion: z.string().min(1),
  gameCreation: z.number().int().nonnegative(),
  gameDurationSec: z.number().int().nonnegative(),
  isRemake: z.boolean(),
  win: z.boolean().nullable(),
  sources: z.array(PersonalMatchSourceSchema).min(1),
  fieldProvenance: z.record(z.string(), PersonalMatchSourceSchema),
  championId: z.literal(141),
  role: RoleSchema.nullable(),
  mapSide: MapSideSchema.nullable(),
  transform: PersonalTransformSchema.nullable(),
  style: KaynFormSchema.nullable(),
  enemyJunglerId: z.number().int().positive().nullable(),
  enemyChampionIds: z.array(z.number().int().positive()),
  allyChampionIds: z.array(z.number().int().positive()),
  stats: NormalizedPersonalStatsSchema,
  timeline: NormalizedTimelineSchema.nullable(),
  postGameReview: PostGameReviewSchema.nullable(),
});
export type NormalizedPersonalMatch = z.infer<typeof NormalizedPersonalMatchSchema>;

export const PersonalCoachSettingsSchema = z.object({
  schemaVersion: z.literal(1),
  autoCaptureEnabled: z.boolean().default(false),
  tiltAlertEnabled: z.boolean().default(true),
  tiltLossStreakThreshold: z.number().int().min(2).max(10).default(3),
  riotIdGameName: z.string().default(''),
  riotIdTagLine: z.string().default(''),
  riotPlatform: z.string().default('la2'),
  riotRegion: z.enum(['americas', 'europe', 'asia']).default('americas'),
  maxRiotScanMatches: z.number().int().min(10).max(200).default(100),
  otpTimelinePoolSize: z.number().int().min(2).max(18).default(8),
  riotKeyType: z.enum(['PERSONAL', 'DEVELOPMENT']).default('PERSONAL'),
  riotKeySavedAt: z.string().nullable().default(null),
  riotKeyFingerprint: z.string().nullable().default(null),
  resolvedRiotAccount: z
    .object({
      gameName: z.string(),
      tagLine: z.string(),
      region: z.enum(['americas', 'europe', 'asia']),
      puuidResolvedAt: z.string(),
    })
    .nullable()
    .default(null),
  lastBackupAt: z.string().nullable().default(null),
});
export type PersonalCoachSettings = z.infer<typeof PersonalCoachSettingsSchema>;

export const FocusMetricKeySchema = z.enum([
  'deaths',
  'deathsPre10',
  'csPerMin',
  'jungleCsAt10',
  'firstItemMin',
  'firstBackMin',
  'deathsPreObjective',
  'controlWardsBought',
  'wardsKilled',
  'killParticipation',
  'goldDiffAt10',
  'xpDiffAt10',
]);
export type FocusMetricKey = z.infer<typeof FocusMetricKeySchema>;

export const RoutineFocusStateSchema = z.object({
  metric: FocusMetricKeySchema,
  label: z.string().min(1),
  description: z.string().min(1),
  recentResults: z.array(z.enum(['MET', 'MISSED', 'NO_DATA'])).max(10),
  masteredCount: z.number().int().min(0),
});
export type RoutineFocusState = z.infer<typeof RoutineFocusStateSchema>;

export const RoutinePlanSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(1),
  primary: RoutineFocusStateSchema,
  secondaries: z.tuple([RoutineFocusStateSchema, RoutineFocusStateSchema]),
  history: z
    .array(
      z.object({
        metric: FocusMetricKeySchema,
        label: z.string().min(1),
        masteredAt: z.string().min(1),
      })
    )
    .default([]),
});
export type RoutinePlan = z.infer<typeof RoutinePlanSchema>;

export const MatchupNoteEntrySchema = z.object({
  enemyJunglerId: z.number().int().positive(),
  enemyJunglerName: z.string().min(1),
  note: z.string(),
  updatedAt: z.string().min(1),
});
export type MatchupNoteEntry = z.infer<typeof MatchupNoteEntrySchema>;

export const CoachBenchmarksFileSchema = z.object({
  schemaVersion: z.literal(1),
  seasonLabel: z.string().min(1),
  verifiedPatch: z.string().min(1),
  highEloCeiling: z.object({
    deathsMax: z.number().positive(),
    deathsPre10Max: z.number().nonnegative(),
    csPerMinMin: z.number().positive(),
    jungleCsAt10Min: z.number().positive(),
    firstItemMinMax: z.number().positive(),
    firstBackMinRange: z.tuple([z.number().positive(), z.number().positive()]),
    controlWardsMin: z.number().nonnegative(),
    wardsKilledMin: z.number().nonnegative(),
    killParticipationMin: z.number().min(0).max(100),
    deathsPreObjectiveMax: z.number().nonnegative(),
    goldDiffAt10Min: z.number(),
    xpDiffAt10Min: z.number(),
  }),
  stepUpDeltas: z.object({
    deaths: z.number(),
    deathsPre10: z.number(),
    csPerMin: z.number(),
    jungleCsAt10: z.number(),
    firstItemMin: z.number(),
    firstBackMin: z.number(),
    controlWardsBought: z.number(),
    wardsKilled: z.number(),
    killParticipation: z.number(),
    deathsPreObjective: z.number(),
    goldDiffAt10: z.number(),
    xpDiffAt10: z.number(),
  }),
});
export type CoachBenchmarksFile = z.infer<typeof CoachBenchmarksFileSchema>;

export const PersonalCoachBackupBundleSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string().min(1),
  matches: z.array(NormalizedPersonalMatchSchema),
  routine: RoutinePlanSchema.nullable(),
  matchupNotes: z.record(z.string(), MatchupNoteEntrySchema),
  settings: PersonalCoachSettingsSchema.nullable(),
});
export type PersonalCoachBackupBundle = z.infer<typeof PersonalCoachBackupBundleSchema>;

export const RankedQueueTypeSchema = z.enum([
  'RANKED_SOLO_5x5',
  'RANKED_FLEX_SR',
]);
export type RankedQueueType = z.infer<typeof RankedQueueTypeSchema>;

export const RankSnapshotSchema = z.object({
  id: z.string().min(1),
  capturedAt: z.string().min(1),
  queueType: RankedQueueTypeSchema,
  tier: z.string().min(1),
  rank: z.string().min(1),
  leaguePoints: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  totalLpIndex: z.number().int().min(0),
  afterMatchKey: z.string().nullable().default(null),
});
export type RankSnapshot = z.infer<typeof RankSnapshotSchema>;

export const HistoricalImportStatusSchema = z.enum([
  'IDLE',
  'RUNNING',
  'PAUSED',
  'COMPLETED',
  'ERROR',
]);
export type HistoricalImportStatus = z.infer<typeof HistoricalImportStatusSchema>;

export const HistoricalImportJobStateSchema = z.object({
  schemaVersion: z.literal(1),
  status: HistoricalImportStatusSchema,
  pageStart: z.number().int().min(0),
  pageSize: z.number().int().min(1).max(100),
  totalIdsScanned: z.number().int().min(0),
  kaynFound: z.number().int().min(0),
  added: z.number().int().min(0),
  merged: z.number().int().min(0),
  skippedAlreadyRich: z.number().int().min(0),
  exhausted: z.boolean(),
  startedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});
export type HistoricalImportJobState = z.infer<typeof HistoricalImportJobStateSchema>;
