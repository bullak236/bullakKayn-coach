export type WarmupPhase = 'PHASE_1' | 'PHASE_2' | 'PHASE_3' | 'PHASE_4';

export type WarmupForm = 'SHADOW_ASSASSIN' | 'RHAAST';

export type ThreatKind = 'LINEAR' | 'AOE_CIRCLE' | 'CONE';

export type PauseReason = 'MANUAL' | 'READY_CHECK' | 'CHAMP_SELECT' | 'IN_PROGRESS' | 'BLUR' | null;

export type SmiteOutcome =
  | 'EXACT_KILL'
  | 'PREEMPTIVE_BEAT_THIEF'
  | 'EARLY_LEFT_ALIVE'
  | 'LATE_STOLEN_BY_THIEF';

export interface ArenaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 540;
export const PLAYER_RADIUS = 16;
export const PLAYER_BASE_SPEED = 245;
export const FIXED_DT_MS = 1000 / 60;

export const CENTRAL_WALL: ArenaRect = {
  x: 444,
  y: 162,
  width: 72,
  height: 216,
};

export const COOLDOWNS_MS = {
  q: 5_000,
  w: 8_000,
  e: 11_000,
  flash: 25_000,
  smite: 15_000,
} as const;

export const ADAPTIVE_MIN_MULT = 0.75;
export const ADAPTIVE_MAX_MULT = 1.45;
export const ADAPTIVE_WINDOW_MS = 10_000;
export const ADAPTIVE_MIN_SAMPLE = 4;

export const MAX_GHOST_FRAMES = 1_800; // 180 s at 100 ms intervals (covers full Phase 4 runs)
export const GHOST_SAMPLE_INTERVAL_MS = 100;

export const SMITE_LETHAL_HP = 1200;
export const THIEF_CHANCE_BASE = 0.55;
export const THIEF_CHANCE_MIN = 0.3;
export const THIEF_CHANCE_MAX = 0.78;
export const NEAR_MISS_MARGIN_PX = 22;

export const Q_DASH_DISTANCE = 148;
export const Q_DASH_DURATION_MS = 240;
export const W_CAST_DURATION_MS = 350;
export const W_RANGE_BLUE = 320;
export const W_RANGE_RED = 240;
export const E_DURATION_MS = 1_600;
export const E_SPEED_MULT = 1.42;
export const FLASH_MAX_DISTANCE = 175;

export interface Threat {
  id: number;
  kind: ThreatKind;
  x: number;
  y: number;
  endX: number;
  endY: number;
  radius: number;
  angle: number;
  speed: number;
  halfSpread: number;
  range: number;
  telegraphMs: number;
  activeMs: number;
  elapsedMs: number;
  hitPlayer: boolean;
  nearMissRecorded: boolean;
  reactionRecorded: boolean;
  reactionDetectedAtMs: number | null;
}

export interface DummyTarget {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  wHitAtMs: number | null;
  spawnedAtMs: number;
  expiresAtMs: number;
}

export interface SmiteRaceState {
  id: number;
  hp: number;
  maxHp: number;
  lethalHp: number;
  drainPerSec: number;
  thiefActive: boolean;
  thiefAttemptHp: number | null;
  thiefSmited: boolean;
  spawnedAtMs: number;
  resolved: boolean;
}

export interface SmiteAttemptRecord {
  raceId: number;
  playerHpOnCast: number | null;
  lethalHp: number;
  deltaHp: number | null;
  thiefActive: boolean;
  thiefAttemptHp: number | null;
  outcome: SmiteOutcome;
  elapsedMs: number;
}

export interface ActiveDash {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  elapsedMs: number;
  durationMs: number;
}

export interface ActiveWCast {
  originX: number;
  originY: number;
  angle: number;
  range: number;
  elapsedMs: number;
  durationMs: number;
  mobile: boolean;
  hitResolved: boolean;
}

export interface GhostFrame {
  t: number; // ms elapsed in run (integer)
  x: number; // rounded px
  y: number; // rounded px
  e: 0 | 1; // E active flag
}

export interface DodgeWindowSample {
  atMs: number;
  dodged: boolean;
}

export interface WarmupTelemetry {
  threatsResolved: number;
  threatsDodged: number;
  nearMisses: number;
  hitsByKind: Record<ThreatKind, number>;
  hitsDuringWCast: number;
  reactionSamplesMs: number[];
  qClutchDodges: number;
  eWallCrosses: number;
  flashUsedCount: number;
  flashSaves: number;
  wAttempts: number;
  wHits: number;
  wqCombos: number;
  smiteAttempts: SmiteAttemptRecord[];
  dodgeWindow: DodgeWindowSample[];
}

export interface WarmupCooldowns {
  q: number;
  w: number;
  e: number;
  flash: number;
  smite: number;
}

export interface WarmupPlayerState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  moveDirX: number;
  moveDirY: number;
  radius: number;
  invulnRemainingMs: number;
  eRemainingMs: number;
  wasInsideWall: boolean;
  dash: ActiveDash | null;
  wCast: ActiveWCast | null;
  lastMoveInputAtMs: number;
}

export interface WarmupEngineState {
  phase: WarmupPhase;
  form: WarmupForm;
  seed: number;
  rngState: number;
  dailyDateKey: string | null;
  reducedMotion: boolean;
  paused: boolean;
  pauseReason: PauseReason;
  gameOver: boolean;
  elapsedMs: number;
  score: number;
  lives: number;
  maxLives: number;
  adaptiveMult: number;
  lastAdaptiveCheckMs: number;
  nextWaveAtMs: number;
  nextDummyAtMs: number;
  nextSmiteRaceAtMs: number;
  nextEntityId: number;
  hitstopRemainingMs: number;
  flashEffectRemainingMs: number;
  nearMissFlashRemainingMs: number;
  player: WarmupPlayerState;
  cooldownsMs: WarmupCooldowns;
  threats: Threat[];
  dummies: DummyTarget[];
  smiteRace: SmiteRaceState | null;
  telemetry: WarmupTelemetry;
  ghostFrames: GhostFrame[];
  lastGhostSampleMs: number;
}

export type WarmupInput =
  | { type: 'MOVE_TO'; x: number; y: number }
  | { type: 'CAST_Q'; targetX: number; targetY: number }
  | { type: 'CAST_W'; targetX: number; targetY: number }
  | { type: 'CAST_E' }
  | { type: 'CAST_FLASH'; targetX: number; targetY: number }
  | { type: 'CAST_SMITE' }
  | { type: 'SET_PAUSED'; paused: boolean; reason?: PauseReason };

export interface WarmupSessionSummary {
  phase: WarmupPhase;
  form: WarmupForm;
  seed: number;
  dailyDateKey: string | null;
  score: number;
  survivalSec: number;
  avgReactionMs: number | null;
  dodgeRate: number;
  nearMisses: number;
  hitsByKind: Record<ThreatKind, number>;
  hitsDuringWCast: number;
  qClutchDodges: number;
  eWallCrosses: number;
  flashSaves: number;
  wAccuracy: number | null;
  wqCombos: number;
  smiteAttempts: SmiteAttemptRecord[];
  avgSmiteErrorAbsHp: number | null;
  finalAdaptiveMult: number;
  ghostFrames: GhostFrame[];
}
