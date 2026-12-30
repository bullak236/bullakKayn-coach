export type Role = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT';

export type LaneId = 'TOP' | 'MID' | 'BOT';

export type MapSide = 'BLUE_SIDE' | 'RED_SIDE';

export type KaynForm = 'BLUE' | 'RED' | 'PURPLE';

export type OrbProfile = 'RED' | 'BLUE' | 'TRANSFORMER' | 'KAYLE_SCALING';

export type CcReliability = 'POINT_AND_CLICK' | 'RELIABLE' | 'SKILLSHOT' | 'NONE';

export type DurabilityClass = 'SQUISHY' | 'BRUISER' | 'TANK';

export type DamageProfile = 'AD' | 'AP' | 'HYBRID' | 'UTILITY';

export type DataFreshness = 'SYNCED' | 'PARTIAL_MERAKI_FALLBACK';

export type EarlyGameTempo = 'PERMA_GANK' | 'BALANCED_TEMPO' | 'POWER_FARM';

export type ScoreZeroToThree = 0 | 1 | 2 | 3;

export type SpellSlot = 'Q' | 'W' | 'E' | 'R';

export interface ChampionSpellSummary {
  slot: SpellSlot;
  name: string;
  iconUrl: string;
  cooldowns: number[];
}

export interface KeyThreatSpellOverride {
  slot: SpellSlot;
  note: string;
}

export interface ItemComponentStaticData {
  id: number;
  name: string;
  iconUrl: string;
  totalGold: number;
  tags: string[];
}

export interface ChampionBaseStats {
  hp: number;
  hpPerLevel: number;
  armor: number;
  armorPerLevel: number;
  mr: number;
}

export interface ChampionStaticData {
  championId: number;
  key: string;
  name: string;
  iconUrl: string;
  attackRange: number;
  orbProfile: OrbProfile;
  roles: Role[];
  baseStats: ChampionBaseStats;
  resource: string;
  spells: ChampionSpellSummary[];
}

export interface ChampionTacticalTags {
  orbProfileOverride?: OrbProfile;
  durability: DurabilityClass;
  hpStacking: ScoreZeroToThree;
  armorStacking: ScoreZeroToThree;
  hardCcScore: ScoreZeroToThree;
  ccReliability: CcReliability;
  mobilityScore: ScoreZeroToThree;
  shieldScore: ScoreZeroToThree;
  healingScore: ScoreZeroToThree;
  gankSetupScore: ScoreZeroToThree;
  earlyJgThreat: ScoreZeroToThree | null;
  damageProfile: DamageProfile;
  roleWeights: Partial<Record<Role, number>>;
  keyThreatSpell?: KeyThreatSpellOverride;
}

export type ChampionTacticalOverride = Partial<ChampionTacticalTags>;

export type ChampionTagsCatalog = Record<string, ChampionTacticalTags>;
export type ChampionTagsOverridesCatalog = Record<string, ChampionTacticalOverride>;

export interface ItemNormalizedStats {
  ad: number;
  lethality: number;
  armorPenPercent: number;
  hp: number;
  abilityHaste: number;
  armor: number;
  mr: number;
  omnivamp: number;
  moveSpeed: number;
  critChance: number;
  tenacity: number;
  baseHealthRegen: number;
  attackSpeed: number;
  lifeSteal: number;
  moveSpeedPercent: number;
  healShieldPower: number;
}

export interface ItemStaticData {
  id: number;
  name: string;
  iconUrl: string;
  totalGold: number;
  stats: ItemNormalizedStats;
  tags: string[];
  passiveDescription: string;
  from: number[];
}

export interface RuneStaticData {
  id: number;
  name: string;
  tree: string;
  isKeystone: boolean;
  iconUrl: string;
}

export type AnalysisMode = 'AUTO' | 'PURPLE_OTP';

export type OtpBuildFitRating = 'IDEAL' | 'VIABLE' | 'RIESGOSA';

export interface OtpBuildVerdict {
  fitRating: OtpBuildFitRating;
  headline: string;
  whyItWorks: string[];
  watchOuts: string[];
  variationNotes: string[];
}

export interface DraftSlot {
  championId: number;
  role?: Role;
}

export interface DraftInput {
  mapSide: MapSide;
  analysisMode?: AnalysisMode;
  enemies: DraftSlot[];
  allies?: DraftSlot[];
}

export interface ResolvedDraftParticipant {
  championId: number;
  key: string;
  name: string;
  iconUrl: string;
  attackRange: number;
  role: Role;
  roleLockedByUser: boolean;
  orbProfile: OrbProfile;
  tags: ChampionTacticalTags;
}

export interface RuleEvaluation {
  target: KaynForm;
  delta: number;
  reason: string;
}

export interface OrbConflictAlert {
  hasConflict: boolean;
  targetOrbColor: 'BLUE' | 'RED';
  matchingLanes: LaneId[];
  opposingCount: number;
  message: string;
}

export interface FormRecommendation {
  recommendedForm: KaynForm;
  confidencePercent: number;
  scores: Record<KaynForm, number>;
  ranking: Array<{ form: KaynForm; score: number }>;
  topReasons: string[];
  ruleBreakdown: RuleEvaluation[];
  orbConflictAlert: OrbConflictAlert | null;
}

export interface BuildAlternative {
  itemId: number;
  itemName: string;
  iconUrl: string;
  totalGold: number;
  reason: string;
}

export interface BuildSlotRecommendation {
  itemId: number;
  itemName: string;
  iconUrl: string;
  totalGold: number;
  reason: string;
  alternatives: BuildAlternative[];
}

export interface OrderedBuildPlan {
  starter: BuildSlotRecommendation;
  firstCore: BuildSlotRecommendation;
  boots: BuildSlotRecommendation;
  secondCore: BuildSlotRecommendation;
  thirdSlot: BuildSlotRecommendation;
  fourthSlot: BuildSlotRecommendation;
  fifthSlot: BuildSlotRecommendation;
}

export interface RunePageRecommendation {
  primaryTree: string;
  keystone: RuneStaticData;
  primaryPerks: [RuneStaticData, RuneStaticData, RuneStaticData];
  secondaryTree: string;
  secondaryPerks: [RuneStaticData, RuneStaticData];
  statShards: [string, string, string];
  note: string;
}

export type MapNodeId =
  | 'BLUE_RAPTORS'
  | 'BLUE_RED'
  | 'BLUE_KRUGS'
  | 'BLUE_WOLVES'
  | 'BLUE_BLUE'
  | 'BLUE_GROMP'
  | 'RED_RAPTORS'
  | 'RED_RED'
  | 'RED_KRUGS'
  | 'RED_WOLVES'
  | 'RED_BLUE'
  | 'RED_GROMP'
  | 'TOP_SCUTTLE'
  | 'BOT_SCUTTLE'
  | 'LANE_TOP'
  | 'LANE_MID'
  | 'LANE_BOT';

export type MapNodeCategory = 'CAMP' | 'SCUTTLE' | 'LANE_GANK';

export interface JungleMapNode {
  id: MapNodeId;
  label: string;
  x: number;
  y: number;
  category: MapNodeCategory;
  quadrantSide?: MapSide;
}

export interface JungleMapNodesFile {
  mapId: 11;
  coordinateSpace: {
    min: 0;
    max: 1000;
  };
  nodes: Record<MapNodeId, JungleMapNode>;
}

export type PathingAction = 'START' | 'CLEAR' | 'INVADE' | 'SCUTTLE' | 'GANK' | 'RESET';

export interface PathingStep {
  stepNumber: number;
  nodeId: MapNodeId;
  action: PathingAction;
  note: string;
}

export interface DangerZoneAlert {
  nodeId: MapNodeId;
  reason: string;
}

export interface PathingPlan {
  mapSide: MapSide;
  routeName: string;
  steps: PathingStep[];
  priorityLane: LaneId;
  orbAlignmentNote: string;
  dangerZones: DangerZoneAlert[];
}

export interface JungleMatchupAnalysis {
  enemyJunglerName: string;
  enemyJunglerId: number;
  threatLevel: ScoreZeroToThree;
  canFightEarly1v1: boolean;
  canInvadeRaptors: boolean;
  summary: string;
}

export interface LaneGankScore {
  lane: LaneId;
  score: number;
  orbProfiles: OrbProfile[];
  enemyNames: string[];
  allySetupScore: number;
  summary: string;
}

export type SkillLevel3Choice = 'Q2_FAST_CLEAR' | 'W_EARLY_PLAY';

export interface SkillOrderPlan {
  levels: SpellSlot[];
  maxOrderLabel: string;
  level3Choice: SkillLevel3Choice;
  level3Reason: string;
  maxOrderReason: string;
  kaynSpells: ChampionSpellSummary[];
}

export type SmiteUsage = 'USE_SMITE_1' | 'USE_SMITE_2' | 'HOLD_FOR_SCUTTLE' | 'NONE';

export interface ClearStepExecution {
  stepNumber: number;
  nodeId: MapNodeId;
  targetStartTime: string;
  targetFinishTime: string;
  levelAfterCamp: number;
  skillUpHere: SpellSlot | null;
  smiteUsage: SmiteUsage;
  abilitiesToUse: string;
  kitingTip: string;
}

export interface ClearExecutionSummary {
  seasonLabel: string;
  campSpawnTime: string;
  grompKrugsSpawnTime: string;
  scuttleSpawnTime: string;
  firstCampRespawnWindow: string;
  estimatedClearTime: string;
  summaryLines: [string, string];
}

export interface ClearGuidePlan {
  summary: ClearExecutionSummary;
  steps: ClearStepExecution[];
}

export type ClearCampArchetype =
  | 'RAPTORS'
  | 'RED'
  | 'KRUGS'
  | 'WOLVES'
  | 'BLUE'
  | 'GROMP'
  | 'SCUTTLE'
  | 'LANE_GANK';

export interface ClearCampGuideEntry {
  baseDurationSec: number;
  travelSec: number;
  abilitiesToUse: string;
  kitingTip: string;
  actionNotes?: Partial<Record<PathingAction, string>>;
}

export interface KaynClearGuidesFile {
  schemaVersion: 1;
  seasonLabel: string;
  timers: {
    buffAndMinorSpawnSec: number;
    grompAndKrugsSpawnSec: number;
    scuttleSpawnSec: number;
    minorRespawnSec: number;
    buffRespawnSec: number;
    q2ClearBonusSec: number;
  };
  camps: Record<ClearCampArchetype, ClearCampGuideEntry>;
}

export interface FirstBackComponentEntry {
  id: number;
  name: string;
  iconUrl: string;
  totalGold: number;
  quantity: number;
}

export interface FirstBackTier {
  tierKey: 'EARLY' | 'STANDARD' | 'KILL';
  label: string;
  goldRangeLabel: string;
  totalGold: number;
  components: FirstBackComponentEntry[];
  note: string;
}

export interface FirstBackPlan {
  firstCoreItemId: number;
  firstCoreItemName: string;
  tiers: [FirstBackTier, FirstBackTier, FirstBackTier];
}

export interface EnemyKeyCooldown {
  championId: number;
  championName: string;
  championIconUrl: string;
  role: Role;
  slot: SpellSlot;
  spellName: string;
  spellIconUrl: string;
  cooldownRank1: number;
  cooldownMaxRank: number;
  windowNote: string;
}

export interface MacroPlan {
  jungleMatchup: JungleMatchupAnalysis;
  laneScores: Record<LaneId, LaneGankScore>;
  priorityLane: LaneId;
  earlyGameTempo: EarlyGameTempo;
  orbAlignmentNote: string;
  teamfightPlan: [string, string, string];
  enemyKeyCooldowns: EnemyKeyCooldown[];
}

export interface EngineWeights {
  schemaVersion: 1;
  formScoring: {
    blueSquishyBonus: number;
    blueThreePlusSquishyClusterBonus: number;
    blueRangedKitingBonus: number;
    blueLowHpPoolBonus: number;
    bluePointAndClickCcPenalty: number;
    blueReliableCcPenalty: number;
    blueTankPenalty: number;
    redTankBonus: number;
    redBruiserBonus: number;
    redThreePlusFrontlineClusterBonus: number;
    redHpStackingMultiplier: number;
    redMeleeBrawlBonus: number;
    redAllyNoFrontlineBonus: number;
    redAllyFullAdBonus: number;
    purpleBruiserSkirmisherBonus: number;
    purpleHybridZoneBonus: number;
    purpleSquishyBurstBonus: number;
    purpleHeavyArmorTankPenalty: number;
    purplePointAndClickCcPenalty: number;
    purpleLowArmorFrontlineBonus: number;
    confidenceBase: number;
    confidenceMarginMultiplier: number;
    confidenceMax: number;
  };
  buildThresholds: {
    shieldThreshold: number;
    earlyShieldThreshold: number;
    healingThreshold: number;
    armorThreshold: number;
    pointAndClickCcThreshold: number;
    apShareThreshold: number;
    adBurstThreshold: number;
  };
  gankMatrix: {
    enemyVulnerability: number;
    allySetup: number;
    defaultNeutralAllySetup: number;
    orbAlignmentBonus: number;
    orbMismatchPenalty: number;
    permaGankThreshold: number;
    powerFarmThreshold: number;
  };
}

import type { PatchGuardianReport } from '@/engine/patchGuardian';
import type { RunePlaybookSummary } from '@/engine/runePlaybookEngine';
import type { RunePlaybooksFile } from '@/lib/runePlaybooks';

export interface EngineContext {
  patchVersion: string;
  champions: ChampionStaticData[];
  items: ItemStaticData[];
  itemComponents: ItemComponentStaticData[];
  kaynSpells: ChampionSpellSummary[];
  runes: RuneStaticData[];
  championTags: ChampionTagsCatalog;
  weights: EngineWeights;
  mapNodes: JungleMapNodesFile;
  clearGuides: KaynClearGuidesFile;
  runePlaybooks?: RunePlaybooksFile;
  benchmarksVerifiedPatch?: string;
}

export interface DraftAnalysisResult {
  patchVersion: string;
  mapSide: MapSide;
  analysisMode: AnalysisMode;
  resolvedEnemies: ResolvedDraftParticipant[];
  resolvedAllies: ResolvedDraftParticipant[];
  formRecommendation: FormRecommendation;
  runes: RunePageRecommendation;
  runePlaybook: RunePlaybookSummary | null;
  patchGuardian: PatchGuardianReport | null;
  skillOrder: SkillOrderPlan;
  orderedBuild: OrderedBuildPlan;
  firstBackPlan: FirstBackPlan;
  macroPlan: MacroPlan;
  pathingPlan: PathingPlan;
  clearGuide: ClearGuidePlan;
  otpBuildVerdict: OtpBuildVerdict | null;
  computeTimeMs: number;
}

export interface PatchMeta {
  patchVersion: string;
  dataFreshness: DataFreshness;
  minimapUrl: string;
  syncedAt: string;
  championCount: number;
  itemCount: number;
  runeCount: number;
}

export type RiotRoutingRegion = 'americas' | 'europe' | 'asia';

export interface KaynOtpEntry {
  gameName: string;
  tagLine: string;
  region: RiotRoutingRegion;
  label: string;
}

export interface KaynOtpListFile {
  schemaVersion: 1;
  players: KaynOtpEntry[];
}

export interface CachedOtpPuuidEntry {
  puuid: string;
  gameName: string;
  tagLine: string;
  region: RiotRoutingRegion;
  cachedAt: string;
}

export type OtpPuuidCacheMap = Record<string, CachedOtpPuuidEntry>;

export interface OtpTopItemStat {
  itemId: number;
  itemName: string;
  iconUrl: string;
  games: number;
  wins: number;
  winrate: number;
  pickRate: number;
}

export interface OtpTopKeystoneStat {
  runeId: number;
  runeName: string;
  iconUrl: string;
  games: number;
  wins: number;
  winrate: number;
}

export interface OtpFormAggregate {
  form: KaynForm;
  games: number;
  wins: number;
  winrate: number;
  pickShare: number;
  topItems: OtpTopItemStat[];
  topKeystones: OtpTopKeystoneStat[];
}

export interface OtpMetaStats {
  patchVersion: string;
  patchPrefix: string;
  syncedAt: string;
  scannedOtpsCount: number;
  totalAnalyzedMatches: number;
  discardedUntransformedCount: number;
  forms: Record<KaynForm, OtpFormAggregate>;
}

export interface OtpStatsApiResponse {
  synced: boolean;
  patchVersion: string;
  hasRiotApiKey: boolean;
  hasGeminiApiKey: boolean;
  stats: OtpMetaStats | null;
}

export type CoachBriefingSource = 'GEMINI' | 'DETERMINISTIC_FALLBACK';

export interface CoachBriefingResponse {
  source: CoachBriefingSource;
  model: string | null;
  bullets: [string, string, string, string];
}
