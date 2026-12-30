import { z } from 'zod';
import type { MapNodeId } from '@/engine/types';

export const RoleSchema = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']);

export const LaneIdSchema = z.enum(['TOP', 'MID', 'BOT']);

export const MapSideSchema = z.enum(['BLUE_SIDE', 'RED_SIDE']);

export const KaynFormSchema = z.enum(['BLUE', 'RED', 'PURPLE']);

export const OrbProfileSchema = z.enum([
  'RED',
  'BLUE',
  'TRANSFORMER',
  'KAYLE_SCALING',
]);

export const CcReliabilitySchema = z.enum([
  'POINT_AND_CLICK',
  'RELIABLE',
  'SKILLSHOT',
  'NONE',
]);

export const DurabilityClassSchema = z.enum(['SQUISHY', 'BRUISER', 'TANK']);

export const DamageProfileSchema = z.enum(['AD', 'AP', 'HYBRID', 'UTILITY']);

export const DataFreshnessSchema = z.enum([
  'SYNCED',
  'PARTIAL_MERAKI_FALLBACK',
]);

export const EarlyGameTempoSchema = z.enum([
  'PERMA_GANK',
  'BALANCED_TEMPO',
  'POWER_FARM',
]);

export const ScoreZeroToThreeSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

export const SpellSlotSchema = z.enum(['Q', 'W', 'E', 'R']);

export const ChampionSpellSummarySchema = z.object({
  slot: SpellSlotSchema,
  name: z.string().min(1),
  iconUrl: z.string().url(),
  cooldowns: z.array(z.number().nonnegative()),
});

export const KeyThreatSpellOverrideSchema = z.object({
  slot: SpellSlotSchema,
  note: z.string().min(1),
});

export const ItemComponentStaticDataSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  iconUrl: z.string().url(),
  totalGold: z.number().int().nonnegative(),
  tags: z.array(z.string()),
});

export const RoleWeightsSchema = z
  .object({
    TOP: z.number().min(0).max(1).optional(),
    JUNGLE: z.number().min(0).max(1).optional(),
    MID: z.number().min(0).max(1).optional(),
    ADC: z.number().min(0).max(1).optional(),
    SUPPORT: z.number().min(0).max(1).optional(),
  })
  .strict();

export const ChampionBaseStatsSchema = z.object({
  hp: z.number().nonnegative(),
  hpPerLevel: z.number().nonnegative(),
  armor: z.number().nonnegative(),
  armorPerLevel: z.number().nonnegative(),
  mr: z.number().nonnegative(),
});

export const ChampionStaticDataSchema = z.object({
  championId: z.number().int().positive(),
  key: z.string().min(1),
  name: z.string().min(1),
  iconUrl: z.string().url(),
  attackRange: z.number().nonnegative(),
  orbProfile: OrbProfileSchema,
  roles: z.array(RoleSchema),
  baseStats: ChampionBaseStatsSchema,
  resource: z.string(),
  spells: z.array(ChampionSpellSummarySchema).default([]),
});

export const ChampionTacticalTagsSchema = z.object({
  orbProfileOverride: OrbProfileSchema.optional(),
  durability: DurabilityClassSchema,
  hpStacking: ScoreZeroToThreeSchema,
  armorStacking: ScoreZeroToThreeSchema,
  hardCcScore: ScoreZeroToThreeSchema,
  ccReliability: CcReliabilitySchema,
  mobilityScore: ScoreZeroToThreeSchema,
  shieldScore: ScoreZeroToThreeSchema,
  healingScore: ScoreZeroToThreeSchema,
  gankSetupScore: ScoreZeroToThreeSchema,
  earlyJgThreat: ScoreZeroToThreeSchema.nullable(),
  damageProfile: DamageProfileSchema,
  roleWeights: RoleWeightsSchema,
  keyThreatSpell: KeyThreatSpellOverrideSchema.optional(),
});

export const ChampionTacticalOverrideSchema = ChampionTacticalTagsSchema.partial();

export const ChampionTagsCatalogSchema = z.record(
  z.string().min(1),
  ChampionTacticalTagsSchema
);

export const ChampionTagsOverridesFileSchema = z.record(
  z.string().min(1),
  ChampionTacticalOverrideSchema
);

export const ItemNormalizedStatsSchema = z.object({
  ad: z.number().nonnegative(),
  lethality: z.number().nonnegative(),
  armorPenPercent: z.number().nonnegative(),
  hp: z.number().nonnegative(),
  abilityHaste: z.number().nonnegative(),
  armor: z.number().nonnegative(),
  mr: z.number().nonnegative(),
  omnivamp: z.number().nonnegative(),
  moveSpeed: z.number().nonnegative(),
  critChance: z.number().nonnegative().default(0),
  tenacity: z.number().nonnegative().default(0),
  baseHealthRegen: z.number().nonnegative().default(0),
  attackSpeed: z.number().nonnegative().default(0),
  lifeSteal: z.number().nonnegative().default(0),
  moveSpeedPercent: z.number().nonnegative().default(0),
  healShieldPower: z.number().nonnegative().default(0),
});

export const ItemStaticDataSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  iconUrl: z.string().url(),
  totalGold: z.number().int().nonnegative(),
  stats: ItemNormalizedStatsSchema,
  tags: z.array(z.string()),
  passiveDescription: z.string(),
  from: z.array(z.number().int().positive()).default([]),
});

export const RuneStaticDataSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  tree: z.string().min(1),
  isKeystone: z.boolean(),
  iconUrl: z.string().url(),
});

export const AnalysisModeSchema = z.enum(['AUTO', 'PURPLE_OTP']);

export const OtpBuildFitRatingSchema = z.enum(['IDEAL', 'VIABLE', 'RIESGOSA']);

export const OtpBuildVerdictSchema = z.object({
  fitRating: OtpBuildFitRatingSchema,
  headline: z.string().min(1),
  whyItWorks: z.array(z.string().min(1)),
  watchOuts: z.array(z.string().min(1)),
  variationNotes: z.array(z.string().min(1)),
});

export const DraftSlotSchema = z.object({
  championId: z.number().int().positive(),
  role: RoleSchema.optional(),
});

export const DraftInputSchema = z
  .object({
    mapSide: MapSideSchema,
    analysisMode: AnalysisModeSchema.optional().default('AUTO'),
    enemies: z.array(DraftSlotSchema).max(5),
    allies: z.array(DraftSlotSchema).max(4).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.analysisMode !== 'PURPLE_OTP' && data.enemies.length !== 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['enemies'],
        message: 'El modo automático requiere exactamente 5 campeones enemigos.',
      });
    }
  });

export const BuildAlternativeSchema = z.object({
  itemId: z.number().int().positive(),
  itemName: z.string().min(1),
  iconUrl: z.string().url(),
  totalGold: z.number().int().nonnegative(),
  reason: z.string().min(1),
});

export const BuildSlotRecommendationSchema = z.object({
  itemId: z.number().int().positive(),
  itemName: z.string().min(1),
  iconUrl: z.string().url(),
  totalGold: z.number().int().nonnegative(),
  reason: z.string().min(1),
  alternatives: z.array(BuildAlternativeSchema).max(2),
});

export const OrderedBuildPlanSchema = z.object({
  starter: BuildSlotRecommendationSchema,
  firstCore: BuildSlotRecommendationSchema,
  boots: BuildSlotRecommendationSchema,
  secondCore: BuildSlotRecommendationSchema,
  thirdSlot: BuildSlotRecommendationSchema,
  fourthSlot: BuildSlotRecommendationSchema,
  fifthSlot: BuildSlotRecommendationSchema,
});

export const ALL_MAP_NODE_IDS = [
  'BLUE_RAPTORS',
  'BLUE_RED',
  'BLUE_KRUGS',
  'BLUE_WOLVES',
  'BLUE_BLUE',
  'BLUE_GROMP',
  'RED_RAPTORS',
  'RED_RED',
  'RED_KRUGS',
  'RED_WOLVES',
  'RED_BLUE',
  'RED_GROMP',
  'TOP_SCUTTLE',
  'BOT_SCUTTLE',
  'LANE_TOP',
  'LANE_MID',
  'LANE_BOT',
] as const satisfies readonly MapNodeId[];

export const MapNodeIdSchema = z.enum(ALL_MAP_NODE_IDS);

export const MapNodeCategorySchema = z.enum(['CAMP', 'SCUTTLE', 'LANE_GANK']);

export const JungleMapNodeSchema = z.object({
  id: MapNodeIdSchema,
  label: z.string().min(1),
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  category: MapNodeCategorySchema,
  quadrantSide: MapSideSchema.optional(),
});

function nodeEntry<K extends MapNodeId>(expectedId: K) {
  return JungleMapNodeSchema.refine((n) => n.id === expectedId, {
    message: `Node id must match key ${expectedId}`,
  });
}

export const JungleMapNodesFileSchema = z.object({
  mapId: z.literal(11),
  coordinateSpace: z.object({
    min: z.literal(0),
    max: z.literal(1000),
  }),
  nodes: z
    .object({
      BLUE_RAPTORS: nodeEntry('BLUE_RAPTORS'),
      BLUE_RED: nodeEntry('BLUE_RED'),
      BLUE_KRUGS: nodeEntry('BLUE_KRUGS'),
      BLUE_WOLVES: nodeEntry('BLUE_WOLVES'),
      BLUE_BLUE: nodeEntry('BLUE_BLUE'),
      BLUE_GROMP: nodeEntry('BLUE_GROMP'),
      RED_RAPTORS: nodeEntry('RED_RAPTORS'),
      RED_RED: nodeEntry('RED_RED'),
      RED_KRUGS: nodeEntry('RED_KRUGS'),
      RED_WOLVES: nodeEntry('RED_WOLVES'),
      RED_BLUE: nodeEntry('RED_BLUE'),
      RED_GROMP: nodeEntry('RED_GROMP'),
      TOP_SCUTTLE: nodeEntry('TOP_SCUTTLE'),
      BOT_SCUTTLE: nodeEntry('BOT_SCUTTLE'),
      LANE_TOP: nodeEntry('LANE_TOP'),
      LANE_MID: nodeEntry('LANE_MID'),
      LANE_BOT: nodeEntry('LANE_BOT'),
    })
    .strict(),
});

export const PathingActionSchema = z.enum([
  'START',
  'CLEAR',
  'INVADE',
  'SCUTTLE',
  'GANK',
  'RESET',
]);

export const PathingStepSchema = z.object({
  stepNumber: z.number().int().positive(),
  nodeId: MapNodeIdSchema,
  action: PathingActionSchema,
  note: z.string().min(1),
});

export const DangerZoneAlertSchema = z.object({
  nodeId: MapNodeIdSchema,
  reason: z.string().min(1),
});

export const PathingPlanSchema = z.object({
  mapSide: MapSideSchema,
  routeName: z.string().min(1),
  steps: z.array(PathingStepSchema).min(1),
  priorityLane: LaneIdSchema,
  orbAlignmentNote: z.string().min(1),
  dangerZones: z.array(DangerZoneAlertSchema),
});

export const EngineWeightsSchema = z.object({
  schemaVersion: z.literal(1),
  formScoring: z.object({
    blueSquishyBonus: z.number().positive(),
    blueThreePlusSquishyClusterBonus: z.number().positive(),
    blueRangedKitingBonus: z.number().positive(),
    blueLowHpPoolBonus: z.number().positive(),
    bluePointAndClickCcPenalty: z.number().negative(),
    blueReliableCcPenalty: z.number().negative(),
    blueTankPenalty: z.number().negative(),
    redTankBonus: z.number().positive(),
    redBruiserBonus: z.number().positive(),
    redThreePlusFrontlineClusterBonus: z.number().positive(),
    redHpStackingMultiplier: z.number().positive(),
    redMeleeBrawlBonus: z.number().positive(),
    redAllyNoFrontlineBonus: z.number().positive(),
    redAllyFullAdBonus: z.number().positive(),
    purpleBruiserSkirmisherBonus: z.number().positive(),
    purpleHybridZoneBonus: z.number().positive(),
    purpleSquishyBurstBonus: z.number().positive(),
    purpleHeavyArmorTankPenalty: z.number().negative(),
    purplePointAndClickCcPenalty: z.number().negative(),
    purpleLowArmorFrontlineBonus: z.number().positive(),
    confidenceBase: z.number().min(40).max(75),
    confidenceMarginMultiplier: z.number().positive(),
    confidenceMax: z.number().min(85).max(99),
  }),
  buildThresholds: z.object({
    shieldThreshold: z.number().positive(),
    earlyShieldThreshold: z.number().positive(),
    healingThreshold: z.number().positive(),
    armorThreshold: z.number().positive(),
    pointAndClickCcThreshold: z.number().positive(),
    apShareThreshold: z.number().positive(),
    adBurstThreshold: z.number().positive(),
  }),
  gankMatrix: z.object({
    enemyVulnerability: z.number().positive(),
    allySetup: z.number().positive(),
    defaultNeutralAllySetup: z.number().min(0).max(3),
    orbAlignmentBonus: z.number().positive(),
    orbMismatchPenalty: z.number().negative(),
    permaGankThreshold: z.number(),
    powerFarmThreshold: z.number(),
  }),
});

export const PatchMetaSchema = z.object({
  patchVersion: z.string().min(1),
  dataFreshness: DataFreshnessSchema,
  minimapUrl: z.string().url(),
  syncedAt: z.string().min(1),
  championCount: z.number().int().positive(),
  itemCount: z.number().int().positive(),
  runeCount: z.number().int().positive(),
});

// External Upstream API Schemas
export const DDragonVersionsSchema = z.array(z.string().min(1)).min(1);

const ClearCampGuideEntrySchema = z.object({
  baseDurationSec: z.number().nonnegative(),
  travelSec: z.number().nonnegative(),
  abilitiesToUse: z.string().min(1),
  kitingTip: z.string().min(1),
  actionNotes: z
    .object({
      START: z.string().min(1).optional(),
      CLEAR: z.string().min(1).optional(),
      INVADE: z.string().min(1).optional(),
      SCUTTLE: z.string().min(1).optional(),
      GANK: z.string().min(1).optional(),
      RESET: z.string().min(1).optional(),
    })
    .optional(),
});

export const KaynClearGuidesFileSchema = z.object({
  schemaVersion: z.literal(1),
  seasonLabel: z.string().min(1),
  timers: z.object({
    buffAndMinorSpawnSec: z.number().int().positive(),
    grompAndKrugsSpawnSec: z.number().int().positive(),
    scuttleSpawnSec: z.number().int().positive(),
    minorRespawnSec: z.number().int().positive(),
    buffRespawnSec: z.number().int().positive(),
    q2ClearBonusSec: z.number().int().nonnegative(),
  }),
  camps: z
    .object({
      RAPTORS: ClearCampGuideEntrySchema,
      RED: ClearCampGuideEntrySchema,
      KRUGS: ClearCampGuideEntrySchema,
      WOLVES: ClearCampGuideEntrySchema,
      BLUE: ClearCampGuideEntrySchema,
      GROMP: ClearCampGuideEntrySchema,
      SCUTTLE: ClearCampGuideEntrySchema,
      LANE_GANK: ClearCampGuideEntrySchema,
    })
    .strict(),
});

export const DDragonChampionSpellSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  cooldown: z.array(z.number()).default([]),
  image: z.object({
    full: z.string().min(1),
  }),
});

export const DDragonChampionEntrySchema = z.object({
  id: z.string().min(1),
  key: z.string().regex(/^\d+$/),
  name: z.string().min(1),
  partype: z.string().default('None'),
  tags: z.array(z.string()).default([]),
  image: z.object({
    full: z.string().min(1),
  }),
  stats: z.object({
    hp: z.number(),
    hpperlevel: z.number(),
    armor: z.number(),
    armorperlevel: z.number(),
    spellblock: z.number(),
    attackrange: z.number(),
  }),
  spells: z.array(DDragonChampionSpellSchema).optional(),
});

export const DDragonChampionsResponseSchema = z.object({
  version: z.string().min(1),
  data: z.record(z.string(), DDragonChampionEntrySchema),
});

export const DDragonItemEntrySchema = z.object({
  name: z.string().default(''),
  description: z.string().default(''),
  plaintext: z.string().optional(),
  inStore: z.boolean().optional(),
  requiredChampion: z.string().optional(),
  requiredAlly: z.string().optional(),
  into: z.array(z.string()).optional(),
  from: z.array(z.string()).optional(),
  depth: z.number().optional(),
  image: z.object({
    full: z.string().min(1),
  }),
  gold: z.object({
    base: z.number(),
    purchasable: z.boolean(),
    total: z.number(),
    sell: z.number(),
  }),
  tags: z.array(z.string()).default([]),
  maps: z.record(z.string(), z.boolean()).default({}),
  stats: z.record(z.string(), z.number()).default({}),
});

export const DDragonItemsResponseSchema = z.object({
  version: z.string().min(1),
  data: z.record(z.string(), DDragonItemEntrySchema),
});

export const DDragonRuneTreeSchema = z.object({
  id: z.number().int().positive(),
  key: z.string().min(1),
  name: z.string().min(1),
  icon: z.string().min(1),
  slots: z.array(
    z.object({
      runes: z.array(
        z.object({
          id: z.number().int().positive(),
          key: z.string().min(1),
          name: z.string().min(1),
          icon: z.string().min(1),
        })
      ),
    })
  ),
});

export const DDragonRunesResponseSchema = z.array(DDragonRuneTreeSchema).min(1);

export const CDragonChampionSummarySchema = z.array(
  z.object({
    id: z.number().int(),
    name: z.string(),
    alias: z.string(),
    roles: z.array(z.string()).default([]),
  })
);

export const CDragonPerksSchema = z.array(
  z.object({
    id: z.number().int(),
    name: z.string(),
    iconPath: z.string(),
  })
);

const MerakiStatEntrySchema = z
  .object({
    flat: z.number().nullable().optional(),
    percent: z.number().nullable().optional(),
  })
  .passthrough();

export const MerakiChampionEntrySchema = z
  .object({
    id: z.number().int().positive(),
    key: z.string().min(1),
    name: z.string().min(1),
    attackType: z.string().nullable().optional(),
    positions: z.array(z.string()).default([]),
    roles: z.array(z.string()).default([]),
    resource: z.string().nullable().optional(),
  })
  .passthrough();

export const MerakiChampionsMapSchema = z
  .record(z.string(), MerakiChampionEntrySchema)
  .refine((map) => Object.keys(map).length >= 100, {
    message: 'Meraki champions payload contains unexpectedly few entries',
  });

export const MerakiItemEntrySchema = z
  .object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    removed: z.boolean().optional(),
    simpleDescription: z.string().nullable().optional(),
    passives: z
      .array(
        z
          .object({
            name: z.string().nullable().optional(),
            effects: z.string().nullable().optional(),
          })
          .passthrough()
      )
      .default([]),
    stats: z.record(z.string(), MerakiStatEntrySchema).optional(),
  })
  .passthrough();

export const MerakiItemsMapSchema = z
  .record(z.string(), MerakiItemEntrySchema)
  .refine((map) => Object.keys(map).length >= 50, {
    message: 'Meraki items payload contains unexpectedly few entries',
  });

// Phase 5: Kayn OTP Validation & Optional Tactical Briefing Schemas
export const RiotRoutingRegionSchema = z.enum(['americas', 'europe', 'asia']);

export const KaynOtpEntrySchema = z.object({
  gameName: z.string().min(1),
  tagLine: z.string().min(1),
  region: RiotRoutingRegionSchema,
  label: z.string().min(1),
});

export const KaynOtpListFileSchema = z.object({
  schemaVersion: z.literal(1),
  players: z.array(KaynOtpEntrySchema).min(1),
});

export const CachedOtpPuuidEntrySchema = z.object({
  puuid: z.string().min(10),
  gameName: z.string().min(1),
  tagLine: z.string().min(1),
  region: RiotRoutingRegionSchema,
  cachedAt: z.string().min(1),
});

export const OtpPuuidCacheMapSchema = z.record(
  z.string().min(1),
  CachedOtpPuuidEntrySchema
);

export const OtpTopItemStatSchema = z.object({
  itemId: z.number().int().positive(),
  itemName: z.string().min(1),
  iconUrl: z.string().url(),
  games: z.number().int().positive(),
  wins: z.number().int().nonnegative(),
  winrate: z.number().min(0).max(100),
  pickRate: z.number().min(0).max(100),
});

export const OtpTopKeystoneStatSchema = z.object({
  runeId: z.number().int().positive(),
  runeName: z.string().min(1),
  iconUrl: z.string().url(),
  games: z.number().int().positive(),
  wins: z.number().int().nonnegative(),
  winrate: z.number().min(0).max(100),
});

export const OtpFormAggregateSchema = z.object({
  form: KaynFormSchema,
  games: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  winrate: z.number().min(0).max(100),
  pickShare: z.number().min(0).max(100),
  topItems: z.array(OtpTopItemStatSchema).max(5),
  topKeystones: z.array(OtpTopKeystoneStatSchema).max(2),
});

export const OtpMetaStatsSchema = z.object({
  patchVersion: z.string().min(1),
  patchPrefix: z.string().min(3),
  syncedAt: z.string().min(1),
  scannedOtpsCount: z.number().int().nonnegative(),
  totalAnalyzedMatches: z.number().int().nonnegative(),
  discardedUntransformedCount: z.number().int().nonnegative(),
  forms: z.object({
    BLUE: OtpFormAggregateSchema,
    RED: OtpFormAggregateSchema,
    PURPLE: OtpFormAggregateSchema,
  }),
});

export const CoachBriefingResponseSchema = z.object({
  source: z.enum(['GEMINI', 'DETERMINISTIC_FALLBACK']),
  model: z.string().min(1).nullable(),
  bullets: z.tuple([
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
  ]),
});
