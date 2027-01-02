import { describe, expect, it } from 'vitest';
import {
  applyWarmupInput,
  buildSessionSummary,
  createWarmupEngineState,
  stepWarmupEngine,
} from '@/engine/warmup/engine';
import {
  CENTRAL_WALL,
  COOLDOWNS_MS,
  FIXED_DT_MS,
  MAX_GHOST_FRAMES,
  SMITE_LETHAL_HP,
} from '@/engine/warmup/types';

function advanceFrames(
  state: ReturnType<typeof createWarmupEngineState>,
  frames: number
) {
  let s = state;
  for (let i = 0; i < frames; i++) {
    s = stepWarmupEngine(s, FIXED_DT_MS);
  }
  return s;
}

describe('warmup pure 60hz engine', () => {
  it('freezes elapsed time, positions and cooldowns while paused', () => {
    let state = createWarmupEngineState({
      phase: 'PHASE_2',
      form: 'SHADOW_ASSASSIN',
      seed: 101,
    });
    state = applyWarmupInput(state, { type: 'MOVE_TO', x: 180, y: 270 });
    state = applyWarmupInput(state, { type: 'CAST_Q', targetX: 400, targetY: 270 });
    state = advanceFrames(state, 5);

    const beforePause = {
      elapsedMs: state.elapsedMs,
      x: state.player.x,
      y: state.player.y,
      qCd: state.cooldownsMs.q,
    };

    state = applyWarmupInput(state, { type: 'SET_PAUSED', paused: true, reason: 'MANUAL' });
    state = advanceFrames(state, 60);

    expect(state.elapsedMs).toBe(beforePause.elapsedMs);
    expect(state.player.x).toBe(beforePause.x);
    expect(state.player.y).toBe(beforePause.y);
    expect(state.cooldownsMs.q).toBe(beforePause.qCd);
  });

  it('handles Kayn Q dash, W mobility difference (Blue vs Rhaast), E wall cross and Flash', () => {
    // 1. Q dash + cooldown
    let qState = createWarmupEngineState({
      phase: 'PHASE_2',
      form: 'SHADOW_ASSASSIN',
      seed: 202,
    });
    const startX = qState.player.x;
    qState = applyWarmupInput(qState, { type: 'CAST_Q', targetX: startX + 200, targetY: qState.player.y });
    expect(qState.cooldownsMs.q).toBe(COOLDOWNS_MS.q);
    qState = advanceFrames(qState, 16);
    expect(qState.player.x).toBeGreaterThan(startX + 40);

    // 2. W mobility: SHADOW_ASSASSIN moves freely, RHAAST pauses movement during 350 ms cast
    let blueW = createWarmupEngineState({ phase: 'PHASE_3', form: 'SHADOW_ASSASSIN', seed: 303 });
    blueW = applyWarmupInput(blueW, { type: 'MOVE_TO', x: blueW.player.x + 200, y: blueW.player.y });
    blueW = applyWarmupInput(blueW, { type: 'CAST_W', targetX: blueW.player.x + 120, targetY: blueW.player.y - 80 });
    const blueStart = blueW.player.x;
    blueW = advanceFrames(blueW, 10); // ~166 ms
    expect(blueW.player.x).toBeGreaterThan(blueStart + 15);

    let redW = createWarmupEngineState({ phase: 'PHASE_3', form: 'RHAAST', seed: 303 });
    redW = applyWarmupInput(redW, { type: 'MOVE_TO', x: redW.player.x + 200, y: redW.player.y });
    redW = applyWarmupInput(redW, { type: 'CAST_W', targetX: redW.player.x + 120, targetY: redW.player.y - 80 });
    const redStart = redW.player.x;
    redW = advanceFrames(redW, 10); // still inside 350 ms cast
    expect(redW.player.x).toBe(redStart);

    // 3. E wall cross
    let eState = createWarmupEngineState({ phase: 'PHASE_2', form: 'SHADOW_ASSASSIN', seed: 404 });
    eState = {
      ...eState,
      player: {
        ...eState.player,
        x: CENTRAL_WALL.x - 10,
        y: CENTRAL_WALL.y + CENTRAL_WALL.height / 2,
      },
    };
    eState = applyWarmupInput(eState, { type: 'CAST_E' });
    eState = applyWarmupInput(eState, {
      type: 'MOVE_TO',
      x: CENTRAL_WALL.x + CENTRAL_WALL.width + 60,
      y: CENTRAL_WALL.y + CENTRAL_WALL.height / 2,
    });
    eState = advanceFrames(eState, 25);
    expect(eState.telemetry.eWallCrosses).toBeGreaterThanOrEqual(1);
    expect(eState.cooldownsMs.e).toBeLessThan(COOLDOWNS_MS.e);

    // 4. Flash teleport clamped to arena & cooldown
    let fState = createWarmupEngineState({ phase: 'PHASE_2', form: 'SHADOW_ASSASSIN', seed: 505 });
    const fStartX = fState.player.x;
    fState = applyWarmupInput(fState, { type: 'CAST_FLASH', targetX: fStartX + 500, targetY: fState.player.y });
    expect(fState.cooldownsMs.flash).toBe(COOLDOWNS_MS.flash);
    expect(fState.player.x - fStartX).toBeGreaterThan(100);
    expect(fState.player.x - fStartX).toBeLessThanOrEqual(185);
  });

  it('classifies Smite Race outcomes with simulated thief (exact kill, preemptive, late stolen)', () => {
    // EXACT_KILL
    let exact = createWarmupEngineState({ phase: 'PHASE_3', form: 'RHAAST', seed: 11 });
    exact = {
      ...exact,
      smiteRace: {
        id: 1,
        hp: SMITE_LETHAL_HP - 40,
        maxHp: 2600,
        lethalHp: SMITE_LETHAL_HP,
        drainPerSec: 450,
        thiefActive: false,
        thiefAttemptHp: null,
        thiefSmited: false,
        spawnedAtMs: 0,
        resolved: false,
      },
    };
    exact = applyWarmupInput(exact, { type: 'CAST_SMITE' });
    expect(exact.telemetry.smiteAttempts[0]?.outcome).toBe('EXACT_KILL');

    // PREEMPTIVE_BEAT_THIEF: thief active, player smites inside preemptive window before thief fires
    let preemptive = createWarmupEngineState({ phase: 'PHASE_3', form: 'RHAAST', seed: 12 });
    preemptive = {
      ...preemptive,
      smiteRace: {
        id: 2,
        hp: SMITE_LETHAL_HP + 140,
        maxHp: 2600,
        lethalHp: SMITE_LETHAL_HP,
        drainPerSec: 450,
        thiefActive: true,
        thiefAttemptHp: SMITE_LETHAL_HP + 110,
        thiefSmited: false,
        spawnedAtMs: 0,
        resolved: false,
      },
    };
    preemptive = applyWarmupInput(preemptive, { type: 'CAST_SMITE' });
    expect(preemptive.telemetry.smiteAttempts[0]?.outcome).toBe('PREEMPTIVE_BEAT_THIEF');

    // EARLY_LEFT_ALIVE: no thief, way above lethal HP
    let early = createWarmupEngineState({ phase: 'PHASE_3', form: 'RHAAST', seed: 13 });
    early = {
      ...early,
      smiteRace: {
        id: 3,
        hp: SMITE_LETHAL_HP + 280,
        maxHp: 2600,
        lethalHp: SMITE_LETHAL_HP,
        drainPerSec: 450,
        thiefActive: false,
        thiefAttemptHp: null,
        thiefSmited: false,
        spawnedAtMs: 0,
        resolved: false,
      },
    };
    early = applyWarmupInput(early, { type: 'CAST_SMITE' });
    expect(early.telemetry.smiteAttempts[0]?.outcome).toBe('EARLY_LEFT_ALIVE');

    // LATE_STOLEN_BY_THIEF: waiting lets thief cross thiefAttemptHp and steal
    let stolen = createWarmupEngineState({ phase: 'PHASE_3', form: 'RHAAST', seed: 14 });
    stolen = {
      ...stolen,
      smiteRace: {
        id: 4,
        hp: SMITE_LETHAL_HP + 120,
        maxHp: 2600,
        lethalHp: SMITE_LETHAL_HP,
        drainPerSec: 600,
        thiefActive: true,
        thiefAttemptHp: SMITE_LETHAL_HP + 100,
        thiefSmited: false,
        spawnedAtMs: 0,
        resolved: false,
      },
    };
    stolen = advanceFrames(stolen, 10);
    expect(stolen.smiteRace?.resolved).toBe(true);
    expect(stolen.telemetry.smiteAttempts[0]?.outcome).toBe('LATE_STOLEN_BY_THIEF');
  });

  it('records reaction ms samples and caps ghost replay frames at MAX_GHOST_FRAMES', () => {
    let state = createWarmupEngineState({
      phase: 'PHASE_1',
      form: 'SHADOW_ASSASSIN',
      seed: 909,
    });
    state = {
      ...state,
      threats: [
        {
          id: 99,
          kind: 'LINEAR',
          x: state.player.x - 10,
          y: state.player.y - 120,
          endX: state.player.x - 10,
          endY: state.player.y + 120,
          radius: 12,
          angle: Math.PI / 2,
          speed: 320,
          halfSpread: 0,
          range: 240,
          telegraphMs: 420,
          activeMs: 900,
          elapsedMs: 100,
          hitPlayer: false,
          nearMissRecorded: false,
          reactionRecorded: false,
          reactionDetectedAtMs: null,
        },
      ],
    };

    // Wait ~180 ms and change direction to react
    state = advanceFrames(state, 10);
    state = applyWarmupInput(state, { type: 'MOVE_TO', x: state.player.x + 150, y: state.player.y });
    state = advanceFrames(state, 3);
    expect(state.telemetry.reactionSamplesMs.length).toBeGreaterThanOrEqual(1);

    // Run long enough with forced invulnerability/high lives to verify ghost cap
    let capped = { ...state, lives: 999 };
    capped = advanceFrames(capped, MAX_GHOST_FRAMES * 8);
    expect(capped.ghostFrames.length).toBeLessThanOrEqual(MAX_GHOST_FRAMES);

    const summary = buildSessionSummary(capped);
    expect(summary.ghostFrames.length).toBeLessThanOrEqual(MAX_GHOST_FRAMES);
    expect(summary.survivalSec).toBeGreaterThan(0);
  });

  it('reduces hitstop and flash effect when reducedMotion is true without shortening threat telegraphMs', () => {
    const makeHitState = (reducedMotion: boolean) => {
      const base = createWarmupEngineState({
        phase: 'PHASE_1',
        form: 'SHADOW_ASSASSIN',
        seed: 808,
        reducedMotion,
      });
      return {
        ...base,
        threats: [
          {
            id: 77,
            kind: 'AOE_CIRCLE' as const,
            x: base.player.x,
            y: base.player.y,
            endX: base.player.x,
            endY: base.player.y,
            radius: 48,
            angle: 0,
            speed: 0,
            halfSpread: 0,
            range: 48,
            telegraphMs: 550,
            activeMs: 220,
            elapsedMs: 560, // active right now
            hitPlayer: false,
            nearMissRecorded: false,
            reactionRecorded: false,
            reactionDetectedAtMs: null,
          },
        ],
      };
    };

    const normal = stepWarmupEngine(makeHitState(false), FIXED_DT_MS);
    const reduced = stepWarmupEngine(makeHitState(true), FIXED_DT_MS);

    expect(normal.hitstopRemainingMs).toBeGreaterThan(reduced.hitstopRemainingMs);
    expect(normal.flashEffectRemainingMs).toBeGreaterThan(reduced.flashEffectRemainingMs);
    // Telegraph clarity MUST stay identical
    expect(normal.threats[0]?.telegraphMs).toBe(reduced.threats[0]?.telegraphMs);
  });
});
