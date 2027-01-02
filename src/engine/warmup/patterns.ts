import { clamp } from '@/engine/warmup/geometry';
import {
  ADAPTIVE_MAX_MULT,
  ADAPTIVE_MIN_MULT,
  ADAPTIVE_MIN_SAMPLE,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SMITE_LETHAL_HP,
  THIEF_CHANCE_BASE,
  THIEF_CHANCE_MAX,
  THIEF_CHANCE_MIN,
  type SmiteAttemptRecord,
  type SmiteRaceState,
  type Threat,
  type WarmupPhase,
} from '@/engine/warmup/types';

export interface SeededRng {
  next(): number;
  getState(): number;
}

/**
 * Deterministic mulberry32 PRNG whose internal uint32 state can be stored in
 * engine state for 100% reproducible waves and Daily Duels.
 */
export function createSeededRng(initialState: number): SeededRng {
  let state = initialState >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getState(): number {
      return state >>> 0;
    },
  };
}

/**
 * Derives a stable positive uint32 seed from a local date string (`YYYY-MM-DD`).
 */
export function deriveDailySeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  const input = `bullakkayn-daily:${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h === 0 ? 1337 : h;
}

/**
 * Adaptive difficulty multiplier using the rolling 10-second dodge window:
 * - > 85% dodged: scales up
 * - < 60% dodged: scales down
 * - Always clamped to [ADAPTIVE_MIN_MULT, ADAPTIVE_MAX_MULT]
 */
export function computeAdaptiveDifficulty(
  currentMult: number,
  dodgeRate: number,
  sampleSize: number
): number {
  if (sampleSize < ADAPTIVE_MIN_SAMPLE) {
    return clamp(currentMult, ADAPTIVE_MIN_MULT, ADAPTIVE_MAX_MULT);
  }
  let next = currentMult;
  if (dodgeRate > 0.85) {
    next += 0.08;
  } else if (dodgeRate < 0.6) {
    next -= 0.08;
  }
  return Math.round(clamp(next, ADAPTIVE_MIN_MULT, ADAPTIVE_MAX_MULT) * 100) / 100;
}

/**
 * Time-based curve that escalates gently every 15 s (capped for fairness).
 */
export function computeTimeScale(phase: WarmupPhase, elapsedMs: number): number {
  const step = Math.floor(Math.max(0, elapsedMs) / 15_000);
  if (phase === 'PHASE_4') {
    return clamp(1 + step * 0.09, 1, 1.85);
  }
  return clamp(1 + step * 0.05, 1, 1.35);
}

function makeLinearThreat(params: {
  id: number;
  playerX: number;
  playerY: number;
  difficulty: number;
  rng: SeededRng;
}): Threat {
  const { id, playerX, playerY, difficulty, rng } = params;
  const edge = Math.floor(rng.next() * 4);
  let startX = 0;
  let startY = 0;
  if (edge === 0) {
    startX = rng.next() * ARENA_WIDTH;
    startY = -20;
  } else if (edge === 1) {
    startX = ARENA_WIDTH + 20;
    startY = rng.next() * ARENA_HEIGHT;
  } else if (edge === 2) {
    startX = rng.next() * ARENA_WIDTH;
    startY = ARENA_HEIGHT + 20;
  } else {
    startX = -20;
    startY = rng.next() * ARENA_HEIGHT;
  }

  const aimJitter = (rng.next() - 0.5) * 44;
  const targetX = clamp(playerX + aimJitter, 60, ARENA_WIDTH - 60);
  const targetY = clamp(playerY - aimJitter * 0.6, 60, ARENA_HEIGHT - 60);
  const angle = Math.atan2(targetY - startY, targetX - startX);
  const range = 1150;
  const endX = startX + Math.cos(angle) * range;
  const endY = startY + Math.sin(angle) * range;
  const telegraphMs = Math.round(clamp(540 / Math.sqrt(difficulty), 320, 620));

  return {
    id,
    kind: 'LINEAR',
    x: startX,
    y: startY,
    endX,
    endY,
    radius: 13,
    angle,
    speed: 440 * difficulty,
    halfSpread: 0,
    range,
    telegraphMs,
    activeMs: 1150,
    elapsedMs: 0,
    hitPlayer: false,
    nearMissRecorded: false,
    reactionRecorded: false,
    reactionDetectedAtMs: null,
  };
}

function makeAoeThreat(params: {
  id: number;
  playerX: number;
  playerY: number;
  difficulty: number;
  rng: SeededRng;
}): Threat {
  const { id, playerX, playerY, difficulty, rng } = params;
  const offsetX = (rng.next() - 0.5) * 90;
  const offsetY = (rng.next() - 0.5) * 90;
  const x = clamp(playerX + offsetX, 70, ARENA_WIDTH - 70);
  const y = clamp(playerY + offsetY, 70, ARENA_HEIGHT - 70);
  const telegraphMs = Math.round(clamp(780 / Math.sqrt(difficulty), 460, 880));

  return {
    id,
    kind: 'AOE_CIRCLE',
    x,
    y,
    endX: x,
    endY: y,
    radius: clamp(56 + rng.next() * 20, 52, 82),
    angle: 0,
    speed: 0,
    halfSpread: 0,
    range: 0,
    telegraphMs,
    activeMs: 220,
    elapsedMs: 0,
    hitPlayer: false,
    nearMissRecorded: false,
    reactionRecorded: false,
    reactionDetectedAtMs: null,
  };
}

function makeConeThreat(params: {
  id: number;
  playerX: number;
  playerY: number;
  difficulty: number;
  rng: SeededRng;
}): Threat {
  const { id, playerX, playerY, difficulty, rng } = params;
  const spawnAngle = rng.next() * Math.PI * 2;
  const dist = 165 + rng.next() * 55;
  const x = clamp(playerX + Math.cos(spawnAngle) * dist, 40, ARENA_WIDTH - 40);
  const y = clamp(playerY + Math.sin(spawnAngle) * dist, 40, ARENA_HEIGHT - 40);
  const angle = Math.atan2(playerY - y, playerX - x);
  const telegraphMs = Math.round(clamp(700 / Math.sqrt(difficulty), 420, 800));

  return {
    id,
    kind: 'CONE',
    x,
    y,
    endX: x,
    endY: y,
    radius: 0,
    angle,
    speed: 0,
    halfSpread: 0.44, // ~25 deg half-spread
    range: 290,
    telegraphMs,
    activeMs: 240,
    elapsedMs: 0,
    hitPlayer: false,
    nearMissRecorded: false,
    reactionRecorded: false,
    reactionDetectedAtMs: null,
  };
}

export function generatePatternWave(params: {
  phase: WarmupPhase;
  elapsedMs: number;
  adaptiveMult: number;
  playerX: number;
  playerY: number;
  rng: SeededRng;
  nextId: number;
}): { threats: Threat[]; nextId: number; nextIntervalMs: number } {
  const { phase, elapsedMs, adaptiveMult, playerX, playerY, rng } = params;
  let nextId = params.nextId;
  const timeScale = computeTimeScale(phase, elapsedMs);
  const difficulty = clamp(
    timeScale * clamp(adaptiveMult, ADAPTIVE_MIN_MULT, ADAPTIVE_MAX_MULT),
    0.72,
    2.25
  );

  const threats: Threat[] = [];
  const roll = rng.next();

  if (phase === 'PHASE_1') {
    threats.push(makeLinearThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    if (roll > 0.52) {
      threats.push(makeAoeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    } else if (roll < 0.25) {
      threats.push(makeConeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    }
  } else if (phase === 'PHASE_2') {
    // "Jaula": AoE closing space + fast linear threat requiring Q/E/Flash
    threats.push(makeAoeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    threats.push(makeLinearThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    if (roll > 0.65) {
      threats.push(makeConeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    }
  } else if (phase === 'PHASE_3') {
    threats.push(makeLinearThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    if (roll > 0.4) {
      threats.push(makeAoeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    } else {
      threats.push(makeConeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    }
  } else {
    // PHASE_4: Escalating mixed barrage keeping escape lanes fair
    threats.push(makeLinearThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    threats.push(makeAoeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    if (elapsedMs >= 30_000 || roll > 0.55) {
      threats.push(makeConeThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    }
    if (elapsedMs >= 60_000 && roll > 0.68) {
      threats.push(makeLinearThreat({ id: nextId++, playerX, playerY, difficulty, rng }));
    }
  }

  const baseInterval =
    phase === 'PHASE_1'
      ? 1_900
      : phase === 'PHASE_2'
        ? 2_050
        : phase === 'PHASE_3'
          ? 1_950
          : 1_750;
  const nextIntervalMs = Math.round(clamp(baseInterval / Math.sqrt(difficulty), 820, 2_350));

  return { threats, nextId, nextIntervalMs };
}

/**
 * Modulates simulated Smite thief probability deterministically from the
 * player's last 3 Smite Race outcomes (bounded to [0.30, 0.78]).
 */
export function computeThiefChance(
  recentAttempts: readonly SmiteAttemptRecord[]
): number {
  let chance = THIEF_CHANCE_BASE;
  for (const attempt of recentAttempts.slice(-3)) {
    if (
      attempt.outcome === 'EXACT_KILL' ||
      attempt.outcome === 'PREEMPTIVE_BEAT_THIEF'
    ) {
      chance += 0.08;
    } else {
      chance -= 0.1;
    }
  }
  return Math.round(clamp(chance, THIEF_CHANCE_MIN, THIEF_CHANCE_MAX) * 100) / 100;
}

/**
 * Creates a deterministic Smite Race spec with an adaptive thief probability
 * bounded inside [THIEF_CHANCE_MIN, THIEF_CHANCE_MAX] so streaks stay fair.
 */
export function createSmiteRaceSpec(
  rng: SeededRng,
  id = 1,
  spawnedAtMs = 0,
  thiefChance = THIEF_CHANCE_BASE
): SmiteRaceState {
  const maxHp = 2_400 + Math.round(rng.next() * 600);
  const drainPerSec = 420 + Math.round(rng.next() * 240);
  const boundedChance = clamp(thiefChance, THIEF_CHANCE_MIN, THIEF_CHANCE_MAX);
  const thiefActive = rng.next() < boundedChance;
  const thiefAttemptHp = thiefActive
    ? SMITE_LETHAL_HP + 70 + Math.round(rng.next() * 140)
    : null;

  return {
    id,
    hp: maxHp,
    maxHp,
    lethalHp: SMITE_LETHAL_HP,
    drainPerSec,
    thiefActive,
    thiefAttemptHp,
    thiefSmited: false,
    spawnedAtMs,
    resolved: false,
  };
}
