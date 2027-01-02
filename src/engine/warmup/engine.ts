import {
  circleIntersectsCircle,
  circleIntersectsCone,
  circleIntersectsSegment,
  clamp,
  clampToArena,
  isCenterInsideRect,
  resolveWallCollision,
} from '@/engine/warmup/geometry';
import {
  computeAdaptiveDifficulty,
  computeThiefChance,
  createSeededRng,
  createSmiteRaceSpec,
  generatePatternWave,
} from '@/engine/warmup/patterns';
import {
  appendGhostFrame,
  classifySmiteCast,
  computeMedian,
  createEmptyTelemetry,
  getRollingDodgeStats,
  recordReactionSample,
  recordThreatOutcome,
} from '@/engine/warmup/telemetry';
import {
  ADAPTIVE_WINDOW_MS,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CENTRAL_WALL,
  COOLDOWNS_MS,
  E_DURATION_MS,
  E_SPEED_MULT,
  FLASH_MAX_DISTANCE,
  GHOST_SAMPLE_INTERVAL_MS,
  NEAR_MISS_MARGIN_PX,
  PLAYER_BASE_SPEED,
  PLAYER_RADIUS,
  Q_DASH_DISTANCE,
  Q_DASH_DURATION_MS,
  W_CAST_DURATION_MS,
  W_RANGE_BLUE,
  W_RANGE_RED,
  type DummyTarget,
  type Threat,
  type WarmupEngineState,
  type WarmupForm,
  type WarmupInput,
  type WarmupPhase,
  type WarmupSessionSummary,
} from '@/engine/warmup/types';

export interface CreateWarmupOptions {
  phase: WarmupPhase;
  form: WarmupForm;
  seed: number;
  dailyDateKey?: string | null;
  reducedMotion?: boolean;
}

export function createWarmupEngineState(
  options: CreateWarmupOptions
): WarmupEngineState {
  const startX = 240;
  const startY = ARENA_HEIGHT / 2;
  const rng = createSeededRng(options.seed);
  const firstSeedState = rng.getState();

  return {
    phase: options.phase,
    form: options.form,
    seed: options.seed >>> 0,
    rngState: firstSeedState,
    dailyDateKey: options.dailyDateKey ?? null,
    reducedMotion: options.reducedMotion ?? false,
    paused: false,
    pauseReason: null,
    gameOver: false,
    elapsedMs: 0,
    score: 0,
    lives: 3,
    maxLives: 3,
    adaptiveMult: 1.0,
    lastAdaptiveCheckMs: 0,
    nextWaveAtMs: 550,
    nextDummyAtMs: options.phase === 'PHASE_3' || options.phase === 'PHASE_4' ? 2_200 : Number.POSITIVE_INFINITY,
    nextSmiteRaceAtMs: options.phase === 'PHASE_3' || options.phase === 'PHASE_4' ? 12_000 : Number.POSITIVE_INFINITY,
    nextEntityId: 1,
    hitstopRemainingMs: 0,
    flashEffectRemainingMs: 0,
    nearMissFlashRemainingMs: 0,
    player: {
      x: startX,
      y: startY,
      targetX: startX,
      targetY: startY,
      moveDirX: 0,
      moveDirY: 0,
      radius: PLAYER_RADIUS,
      invulnRemainingMs: 0,
      eRemainingMs: 0,
      wasInsideWall: false,
      dash: null,
      wCast: null,
      lastMoveInputAtMs: 0,
    },
    cooldownsMs: {
      q: 0,
      w: 0,
      e: 0,
      flash: 0,
      smite: 0,
    },
    threats: [],
    dummies: [],
    smiteRace: null,
    telemetry: createEmptyTelemetry(),
    ghostFrames: [],
    lastGhostSampleMs: -GHOST_SAMPLE_INTERVAL_MS,
  };
}

function threatHitsCircle(threat: Threat, x: number, y: number, radius: number): boolean {
  if (threat.kind === 'AOE_CIRCLE') {
    return circleIntersectsCircle(x, y, radius, threat.x, threat.y, threat.radius);
  }
  if (threat.kind === 'CONE') {
    return circleIntersectsCone(
      x,
      y,
      radius,
      threat.x,
      threat.y,
      threat.angle,
      threat.halfSpread,
      threat.range
    );
  }
  return circleIntersectsSegment(
    x,
    y,
    radius,
    threat.x,
    threat.y,
    threat.endX,
    threat.endY,
    threat.radius
  );
}

function markReactionOnActiveThreats(state: WarmupEngineState): void {
  for (const threat of state.threats) {
    if (threat.reactionRecorded || threat.elapsedMs >= threat.telegraphMs + threat.activeMs) {
      continue;
    }
    const dangerRadius = state.player.radius + 95;
    if (threatHitsCircle(threat, state.player.x, state.player.y, dangerRadius)) {
      threat.reactionRecorded = true;
      threat.reactionDetectedAtMs = state.elapsedMs;
      recordReactionSample(state.telemetry, threat.elapsedMs);
    }
  }
}

export function applyWarmupInput(
  prev: WarmupEngineState,
  input: WarmupInput
): WarmupEngineState {
  if (input.type === 'SET_PAUSED') {
    return {
      ...prev,
      paused: input.paused,
      pauseReason: input.paused ? (input.reason ?? 'MANUAL') : null,
    };
  }

  if (prev.paused || prev.gameOver) {
    return prev;
  }

  const state: WarmupEngineState = {
    ...prev,
    player: { ...prev.player },
    cooldownsMs: { ...prev.cooldownsMs },
    telemetry: {
      ...prev.telemetry,
      hitsByKind: { ...prev.telemetry.hitsByKind },
      reactionSamplesMs: [...prev.telemetry.reactionSamplesMs],
      smiteAttempts: [...prev.telemetry.smiteAttempts],
      dodgeWindow: [...prev.telemetry.dodgeWindow],
    },
    threats: prev.threats.map((t) => ({ ...t })),
    dummies: prev.dummies.map((d) => ({ ...d })),
    smiteRace: prev.smiteRace ? { ...prev.smiteRace } : null,
  };

  if (input.type === 'MOVE_TO') {
    const clamped = clampToArena(input.x, input.y, state.player.radius);
    const dx = clamped.x - state.player.x;
    const dy = clamped.y - state.player.y;
    const len = Math.hypot(dx, dy);
    if (len > 4) {
      const ndx = dx / len;
      const ndy = dy / len;
      const prevDot = state.player.moveDirX * ndx + state.player.moveDirY * ndy;
      if (state.player.moveDirX === 0 && state.player.moveDirY === 0) {
        markReactionOnActiveThreats(state);
      } else if (prevDot < Math.cos(Math.PI / 6)) {
        markReactionOnActiveThreats(state);
      }
      state.player.moveDirX = ndx;
      state.player.moveDirY = ndy;
    }
    state.player.targetX = clamped.x;
    state.player.targetY = clamped.y;
    state.player.lastMoveInputAtMs = state.elapsedMs;
    return state;
  }

  if (input.type === 'CAST_Q') {
    if (state.phase === 'PHASE_1' || state.cooldownsMs.q > 0 || state.player.dash) {
      return prev;
    }
    const dx = input.targetX - state.player.x;
    const dy = input.targetY - state.player.y;
    const angle = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : 0;
    const target = clampToArena(
      state.player.x + Math.cos(angle) * Q_DASH_DISTANCE,
      state.player.y + Math.sin(angle) * Q_DASH_DISTANCE,
      state.player.radius
    );
    state.player.dash = {
      startX: state.player.x,
      startY: state.player.y,
      targetX: target.x,
      targetY: target.y,
      elapsedMs: 0,
      durationMs: Q_DASH_DURATION_MS,
    };
    state.player.targetX = target.x;
    state.player.targetY = target.y;
    state.cooldownsMs.q = COOLDOWNS_MS.q;
    markReactionOnActiveThreats(state);

    // Check Q-clutch if escaping an active telegraph right underneath Kayn
    if (state.threats.some((t) => !t.hitPlayer && threatHitsCircle(t, state.player.x, state.player.y, state.player.radius + 14))) {
      state.telemetry.qClutchDodges += 1;
      state.score += 35;
    }
    return state;
  }

  if (input.type === 'CAST_W') {
    if (
      (state.phase !== 'PHASE_3' && state.phase !== 'PHASE_4') ||
      state.cooldownsMs.w > 0 ||
      state.player.wCast
    ) {
      return prev;
    }
    const dx = input.targetX - state.player.x;
    const dy = input.targetY - state.player.y;
    const angle = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : 0;
    const range = state.form === 'SHADOW_ASSASSIN' ? W_RANGE_BLUE : W_RANGE_RED;
    state.player.wCast = {
      originX: state.player.x,
      originY: state.player.y,
      angle,
      range,
      elapsedMs: 0,
      durationMs: W_CAST_DURATION_MS,
      mobile: state.form === 'SHADOW_ASSASSIN',
      hitResolved: false,
    };
    state.cooldownsMs.w = COOLDOWNS_MS.w;
    state.telemetry.wAttempts += 1;
    return state;
  }

  if (input.type === 'CAST_E') {
    if (state.phase === 'PHASE_1' || state.cooldownsMs.e > 0) {
      return prev;
    }
    state.player.eRemainingMs = E_DURATION_MS;
    state.cooldownsMs.e = COOLDOWNS_MS.e;
    markReactionOnActiveThreats(state);
    return state;
  }

  if (input.type === 'CAST_FLASH') {
    if (state.phase === 'PHASE_1' || state.cooldownsMs.flash > 0) {
      return prev;
    }
    const wasInDanger = state.threats.some(
      (t) =>
        !t.hitPlayer &&
        threatHitsCircle(t, state.player.x, state.player.y, state.player.radius + 18)
    );
    const dx = input.targetX - state.player.x;
    const dy = input.targetY - state.player.y;
    const dist = Math.min(Math.hypot(dx, dy), FLASH_MAX_DISTANCE);
    const angle = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : 0;
    const dest = clampToArena(
      state.player.x + Math.cos(angle) * dist,
      state.player.y + Math.sin(angle) * dist,
      state.player.radius
    );
    const resolved = resolveWallCollision(
      dest.x,
      dest.y,
      state.player.radius,
      CENTRAL_WALL,
      state.player.eRemainingMs > 0
    );
    state.player.x = resolved.x;
    state.player.y = resolved.y;
    state.player.targetX = resolved.x;
    state.player.targetY = resolved.y;
    state.player.dash = null;
    state.cooldownsMs.flash = COOLDOWNS_MS.flash;
    state.telemetry.flashUsedCount += 1;
    markReactionOnActiveThreats(state);
    if (wasInDanger) {
      state.telemetry.flashSaves += 1;
      state.score += 50;
    }
    return state;
  }

  if (input.type === 'CAST_SMITE') {
    if (
      (state.phase !== 'PHASE_3' && state.phase !== 'PHASE_4') ||
      !state.smiteRace ||
      state.smiteRace.resolved ||
      state.cooldownsMs.smite > 0
    ) {
      return prev;
    }
    const record = classifySmiteCast({
      raceId: state.smiteRace.id,
      hp: state.smiteRace.hp,
      lethalHp: state.smiteRace.lethalHp,
      thiefActive: state.smiteRace.thiefActive,
      thiefAttemptHp: state.smiteRace.thiefAttemptHp,
      elapsedMs: state.elapsedMs - state.smiteRace.spawnedAtMs,
    });
    state.telemetry.smiteAttempts.push(record);
    state.cooldownsMs.smite = COOLDOWNS_MS.smite;
    state.smiteRace.resolved = true;
    if (record.outcome === 'EXACT_KILL') state.score += 180;
    else if (record.outcome === 'PREEMPTIVE_BEAT_THIEF') state.score += 130;
    return state;
  }

  return prev;
}

function spawnDummy(
  nextId: number,
  elapsedMs: number,
  rng: ReturnType<typeof createSeededRng>
): DummyTarget {
  const fromLeft = rng.next() < 0.5;
  const x = fromLeft ? 150 + rng.next() * 190 : 620 + rng.next() * 190;
  const y = 110 + rng.next() * (ARENA_HEIGHT - 220);
  return {
    id: nextId,
    x,
    y,
    vx: (fromLeft ? 1 : -1) * (48 + rng.next() * 34),
    vy: (rng.next() - 0.5) * 65,
    radius: 22,
    hp: 2,
    wHitAtMs: null,
    spawnedAtMs: elapsedMs,
    expiresAtMs: elapsedMs + 6_500,
  };
}

export function stepWarmupEngine(
  prev: WarmupEngineState,
  dtMs: number
): WarmupEngineState {
  if (prev.paused || prev.gameOver || dtMs <= 0) {
    return prev;
  }

  const dt = Math.min(dtMs, 50); // clamp big tab-switch spikes
  const state: WarmupEngineState = {
    ...prev,
    player: {
      ...prev.player,
      dash: prev.player.dash ? { ...prev.player.dash } : null,
      wCast: prev.player.wCast ? { ...prev.player.wCast } : null,
    },
    cooldownsMs: { ...prev.cooldownsMs },
    telemetry: {
      ...prev.telemetry,
      hitsByKind: { ...prev.telemetry.hitsByKind },
      reactionSamplesMs: [...prev.telemetry.reactionSamplesMs],
      smiteAttempts: [...prev.telemetry.smiteAttempts],
      dodgeWindow: [...prev.telemetry.dodgeWindow],
    },
    threats: prev.threats.map((t) => ({ ...t })),
    dummies: prev.dummies.map((d) => ({ ...d })),
    smiteRace: prev.smiteRace ? { ...prev.smiteRace } : null,
    ghostFrames: [...prev.ghostFrames],
  };

  // Decay visual feedback timers
  state.flashEffectRemainingMs = Math.max(0, state.flashEffectRemainingMs - dt);
  state.nearMissFlashRemainingMs = Math.max(0, state.nearMissFlashRemainingMs - dt);

  if (state.hitstopRemainingMs > 0) {
    state.hitstopRemainingMs = Math.max(0, state.hitstopRemainingMs - dt);
    return state;
  }

  state.elapsedMs += dt;
  const dtSec = dt / 1000;

  // Cooldowns & buffs
  state.cooldownsMs.q = Math.max(0, state.cooldownsMs.q - dt);
  state.cooldownsMs.w = Math.max(0, state.cooldownsMs.w - dt);
  state.cooldownsMs.e = Math.max(0, state.cooldownsMs.e - dt);
  state.cooldownsMs.flash = Math.max(0, state.cooldownsMs.flash - dt);
  state.cooldownsMs.smite = Math.max(0, state.cooldownsMs.smite - dt);
  state.player.invulnRemainingMs = Math.max(0, state.player.invulnRemainingMs - dt);
  state.player.eRemainingMs = Math.max(0, state.player.eRemainingMs - dt);

  const canPassWall = state.player.eRemainingMs > 0;
  const speed =
    PLAYER_BASE_SPEED *
    (canPassWall ? E_SPEED_MULT : 1) *
    (state.form === 'SHADOW_ASSASSIN' ? 1.06 : 1);

  // Player W cast resolution (Blue moves freely; Rhaast pauses movement during cast)
  let movementLockedByW = false;
  if (state.player.wCast) {
    state.player.wCast.elapsedMs += dt;
    if (!state.player.wCast.mobile && state.player.wCast.elapsedMs < state.player.wCast.durationMs) {
      movementLockedByW = true;
    }
    if (!state.player.wCast.hitResolved && state.player.wCast.elapsedMs >= state.player.wCast.durationMs * 0.65) {
      state.player.wCast.hitResolved = true;
      const wx = state.player.wCast.originX;
      const wy = state.player.wCast.originY;
      const wEndX = wx + Math.cos(state.player.wCast.angle) * state.player.wCast.range;
      const wEndY = wy + Math.sin(state.player.wCast.angle) * state.player.wCast.range;
      let hitAny = false;
      for (const d of state.dummies) {
        if (circleIntersectsSegment(d.x, d.y, d.radius, wx, wy, wEndX, wEndY, 22)) {
          d.wHitAtMs = state.elapsedMs;
          d.hp = Math.max(0, d.hp - 1);
          hitAny = true;
          state.score += 65;
        }
      }
      if (hitAny) {
        state.telemetry.wHits += 1;
      }
    }
    if (state.player.wCast.elapsedMs >= state.player.wCast.durationMs) {
      state.player.wCast = null;
    }
  }

  // Player dash (Q) or right-click movement
  if (state.player.dash) {
    state.player.dash.elapsedMs += dt;
    const progress = clamp(state.player.dash.elapsedMs / state.player.dash.durationMs, 0, 1);
    const nextX = state.player.dash.startX + (state.player.dash.targetX - state.player.dash.startX) * progress;
    const nextY = state.player.dash.startY + (state.player.dash.targetY - state.player.dash.startY) * progress;
    const resolved = resolveWallCollision(nextX, nextY, state.player.radius, CENTRAL_WALL, canPassWall);
    state.player.x = resolved.x;
    state.player.y = resolved.y;

    if (progress >= 1) {
      // Q spin hits nearby dummies (combo if W hit within last 3.5 s)
      for (const d of state.dummies) {
        if (circleIntersectsCircle(state.player.x, state.player.y, 72, d.x, d.y, d.radius)) {
          d.hp = Math.max(0, d.hp - 1);
          if (d.wHitAtMs !== null && state.elapsedMs - d.wHitAtMs <= 3_500) {
            state.telemetry.wqCombos += 1;
            state.score += 110;
          } else {
            state.score += 40;
          }
        }
      }
      state.player.dash = null;
    }
  } else if (!movementLockedByW) {
    const dx = state.player.targetX - state.player.x;
    const dy = state.player.targetY - state.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1.5) {
      const stepDist = Math.min(dist, speed * dtSec);
      const nextPos = clampToArena(
        state.player.x + (dx / dist) * stepDist,
        state.player.y + (dy / dist) * stepDist,
        state.player.radius
      );
      const resolved = resolveWallCollision(
        nextPos.x,
        nextPos.y,
        state.player.radius,
        CENTRAL_WALL,
        canPassWall
      );
      state.player.x = resolved.x;
      state.player.y = resolved.y;
    }
  }

  // Track E wall cross completion
  const insideWallNow = isCenterInsideRect(state.player.x, state.player.y, CENTRAL_WALL);
  if (canPassWall && insideWallNow && !state.player.wasInsideWall) {
    state.telemetry.eWallCrosses += 1;
    state.score += 25;
  }
  state.player.wasInsideWall = insideWallNow;

  // Deterministic RNG instance
  const rng = createSeededRng(state.rngState);

  // Adaptive difficulty check every 10 s rolling window
  if (state.elapsedMs - state.lastAdaptiveCheckMs >= ADAPTIVE_WINDOW_MS) {
    const stats = getRollingDodgeStats(state.telemetry, state.elapsedMs);
    state.adaptiveMult = computeAdaptiveDifficulty(
      state.adaptiveMult,
      stats.dodgeRate,
      stats.sampleSize
    );
    state.lastAdaptiveCheckMs = state.elapsedMs;
  }

  // Spawn next threat wave
  if (state.elapsedMs >= state.nextWaveAtMs) {
    const wave = generatePatternWave({
      phase: state.phase,
      elapsedMs: state.elapsedMs,
      adaptiveMult: state.adaptiveMult,
      playerX: state.player.x,
      playerY: state.player.y,
      rng,
      nextId: state.nextEntityId,
    });
    state.threats.push(...wave.threats);
    state.nextEntityId = wave.nextId;
    state.nextWaveAtMs = state.elapsedMs + wave.nextIntervalMs;
  }

  // Spawn mobile dummies (Phase 3 & 4)
  if (state.elapsedMs >= state.nextDummyAtMs && state.dummies.length < 2) {
    state.dummies.push(spawnDummy(state.nextEntityId++, state.elapsedMs, rng));
    state.nextDummyAtMs = state.elapsedMs + 5_500;
  }

  // Move and prune dummies
  state.dummies = state.dummies.filter((d) => {
    d.x += d.vx * dtSec;
    d.y += d.vy * dtSec;
    if (d.x < 70 || d.x > ARENA_WIDTH - 70) d.vx *= -1;
    if (d.y < 70 || d.y > ARENA_HEIGHT - 70) d.vy *= -1;
    d.x = clamp(d.x, 70, ARENA_WIDTH - 70);
    d.y = clamp(d.y, 70, ARENA_HEIGHT - 70);
    return d.hp > 0 && state.elapsedMs < d.expiresAtMs;
  });

  // Smite Race lifecycle (Phase 3 & 4)
  if (!state.smiteRace && state.elapsedMs >= state.nextSmiteRaceAtMs) {
    const thiefChance = computeThiefChance(state.telemetry.smiteAttempts);
    state.smiteRace = createSmiteRaceSpec(
      rng,
      state.nextEntityId++,
      state.elapsedMs,
      thiefChance
    );
    state.nextSmiteRaceAtMs = state.elapsedMs + 18_000;
  }
  if (state.smiteRace && !state.smiteRace.resolved) {
    state.smiteRace.hp = Math.max(0, state.smiteRace.hp - state.smiteRace.drainPerSec * dtSec);
    if (
      state.smiteRace.thiefActive &&
      state.smiteRace.thiefAttemptHp !== null &&
      state.smiteRace.hp <= state.smiteRace.thiefAttemptHp
    ) {
      state.smiteRace.thiefSmited = true;
      state.smiteRace.resolved = true;
      state.telemetry.smiteAttempts.push({
        raceId: state.smiteRace.id,
        playerHpOnCast: null,
        lethalHp: state.smiteRace.lethalHp,
        deltaHp: null,
        thiefActive: true,
        thiefAttemptHp: state.smiteRace.thiefAttemptHp,
        outcome: 'LATE_STOLEN_BY_THIEF',
        elapsedMs: Math.round(state.elapsedMs - state.smiteRace.spawnedAtMs),
      });
    } else if (state.smiteRace.hp <= 0) {
      state.smiteRace.resolved = true;
    }
  } else if (state.smiteRace && state.smiteRace.resolved && state.elapsedMs - state.smiteRace.spawnedAtMs > 8_500) {
    state.smiteRace = null;
  }

  state.rngState = rng.getState();

  // Update threats & evaluate collisions / near misses
  const remainingThreats: Threat[] = [];
  for (const threat of state.threats) {
    threat.elapsedMs += dt;
    const activeStart = threat.telegraphMs;
    const activeEnd = threat.telegraphMs + threat.activeMs;
    const isActive = threat.elapsedMs >= activeStart && threat.elapsedMs <= activeEnd;

    if (isActive && !threat.hitPlayer) {
      const hit = threatHitsCircle(threat, state.player.x, state.player.y, state.player.radius);
      if (hit && state.player.invulnRemainingMs <= 0) {
        threat.hitPlayer = true;
        state.lives = Math.max(0, state.lives - 1);
        state.player.invulnRemainingMs = 650;
        // Reduced motion lowers hitstop and flash while preserving threat telegraphs
        state.hitstopRemainingMs = state.reducedMotion ? 16 : 65;
        state.flashEffectRemainingMs = state.reducedMotion ? 70 : 220;
        recordThreatOutcome(
          state.telemetry,
          state.elapsedMs,
          threat.kind,
          false,
          Boolean(state.player.wCast)
        );
        if (state.lives <= 0) {
          state.gameOver = true;
        }
      } else if (
        !hit &&
        !threat.nearMissRecorded &&
        threatHitsCircle(
          threat,
          state.player.x,
          state.player.y,
          state.player.radius + NEAR_MISS_MARGIN_PX
        )
      ) {
        threat.nearMissRecorded = true;
        state.telemetry.nearMisses += 1;
        state.nearMissFlashRemainingMs = state.reducedMotion ? 0 : 140;
        state.score += 18;
      }
    }

    if (threat.elapsedMs < activeEnd) {
      remainingThreats.push(threat);
    } else if (!threat.hitPlayer) {
      recordThreatOutcome(state.telemetry, state.elapsedMs, threat.kind, true, false);
      state.score += 10;
    }
  }
  state.threats = remainingThreats;

  // Survival score tick
  if (!state.gameOver) {
    state.score += dtSec * 8;
  }

  // Record bounded Ghost Replay frame
  if (state.elapsedMs - state.lastGhostSampleMs >= GHOST_SAMPLE_INTERVAL_MS) {
    appendGhostFrame(state.ghostFrames, {
      t: Math.round(state.elapsedMs),
      x: Math.round(state.player.x),
      y: Math.round(state.player.y),
      e: canPassWall ? 1 : 0,
    });
    state.lastGhostSampleMs = state.elapsedMs;
  }

  return state;
}

export function buildSessionSummary(state: WarmupEngineState): WarmupSessionSummary {
  const { telemetry } = state;
  const dodgeRate =
    telemetry.threatsResolved > 0
      ? Math.round((telemetry.threatsDodged / telemetry.threatsResolved) * 1000) / 10
      : 100;
  const wAccuracy =
    telemetry.wAttempts > 0
      ? Math.round((telemetry.wHits / telemetry.wAttempts) * 1000) / 10
      : null;
  const smiteErrors = telemetry.smiteAttempts
    .filter((a) => a.deltaHp !== null)
    .map((a) => Math.abs(a.deltaHp!));
  const avgSmiteErrorAbsHp =
    smiteErrors.length > 0
      ? Math.round(smiteErrors.reduce((sum, v) => sum + v, 0) / smiteErrors.length)
      : null;

  return {
    phase: state.phase,
    form: state.form,
    seed: state.seed,
    dailyDateKey: state.dailyDateKey,
    score: Math.round(state.score),
    survivalSec: Math.round((state.elapsedMs / 1000) * 10) / 10,
    avgReactionMs: computeMedian(telemetry.reactionSamplesMs),
    dodgeRate,
    nearMisses: telemetry.nearMisses,
    hitsByKind: { ...telemetry.hitsByKind },
    hitsDuringWCast: telemetry.hitsDuringWCast,
    qClutchDodges: telemetry.qClutchDodges,
    eWallCrosses: telemetry.eWallCrosses,
    flashSaves: telemetry.flashSaves,
    wAccuracy,
    wqCombos: telemetry.wqCombos,
    smiteAttempts: [...telemetry.smiteAttempts],
    avgSmiteErrorAbsHp,
    finalAdaptiveMult: state.adaptiveMult,
    ghostFrames: [...state.ghostFrames],
  };
}
