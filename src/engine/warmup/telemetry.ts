import {
  ADAPTIVE_WINDOW_MS,
  MAX_GHOST_FRAMES,
  type GhostFrame,
  type SmiteAttemptRecord,
  type SmiteOutcome,
  type ThreatKind,
  type WarmupTelemetry,
} from '@/engine/warmup/types';

export function createEmptyTelemetry(): WarmupTelemetry {
  return {
    threatsResolved: 0,
    threatsDodged: 0,
    nearMisses: 0,
    hitsByKind: {
      LINEAR: 0,
      AOE_CIRCLE: 0,
      CONE: 0,
    },
    hitsDuringWCast: 0,
    reactionSamplesMs: [],
    qClutchDodges: 0,
    eWallCrosses: 0,
    flashUsedCount: 0,
    flashSaves: 0,
    wAttempts: 0,
    wHits: 0,
    wqCombos: 0,
    smiteAttempts: [],
    dodgeWindow: [],
  };
}

export function recordThreatOutcome(
  telemetry: WarmupTelemetry,
  atMs: number,
  kind: ThreatKind,
  dodged: boolean,
  duringWCast: boolean
): void {
  telemetry.threatsResolved += 1;
  if (dodged) {
    telemetry.threatsDodged += 1;
  } else {
    telemetry.hitsByKind[kind] += 1;
    if (duringWCast) {
      telemetry.hitsDuringWCast += 1;
    }
  }
  telemetry.dodgeWindow.push({ atMs, dodged });
  const cutoff = atMs - ADAPTIVE_WINDOW_MS;
  while (telemetry.dodgeWindow.length > 0 && telemetry.dodgeWindow[0]!.atMs < cutoff) {
    telemetry.dodgeWindow.shift();
  }
}

export function getRollingDodgeStats(
  telemetry: WarmupTelemetry,
  nowMs: number
): { dodgeRate: number; sampleSize: number } {
  const cutoff = nowMs - ADAPTIVE_WINDOW_MS;
  const recent = telemetry.dodgeWindow.filter((sample) => sample.atMs >= cutoff);
  if (recent.length === 0) return { dodgeRate: 0.75, sampleSize: 0 };
  const dodgedCount = recent.filter((s) => s.dodged).length;
  return { dodgeRate: dodgedCount / recent.length, sampleSize: recent.length };
}

export function recordReactionSample(
  telemetry: WarmupTelemetry,
  reactionMs: number
): void {
  if (reactionMs >= 60 && reactionMs <= 950) {
    telemetry.reactionSamplesMs.push(Math.round(reactionMs));
  }
}

export function classifySmiteCast(params: {
  raceId: number;
  hp: number;
  lethalHp: number;
  thiefActive: boolean;
  thiefAttemptHp: number | null;
  elapsedMs: number;
}): SmiteAttemptRecord {
  const { raceId, hp, lethalHp, thiefActive, thiefAttemptHp, elapsedMs } = params;
  const roundedHp = Math.round(hp);
  let outcome: SmiteOutcome;

  if (roundedHp <= lethalHp) {
    outcome = 'EXACT_KILL';
  } else if (
    thiefActive &&
    thiefAttemptHp !== null &&
    roundedHp <= thiefAttemptHp + 80
  ) {
    outcome = 'PREEMPTIVE_BEAT_THIEF';
  } else {
    outcome = 'EARLY_LEFT_ALIVE';
  }

  return {
    raceId,
    playerHpOnCast: roundedHp,
    lethalHp,
    deltaHp: roundedHp - lethalHp,
    thiefActive,
    thiefAttemptHp,
    outcome,
    elapsedMs: Math.round(elapsedMs),
  };
}

export function appendGhostFrame(
  frames: GhostFrame[],
  frame: GhostFrame
): void {
  frames.push(frame);
  if (frames.length > MAX_GHOST_FRAMES) {
    frames.splice(0, frames.length - MAX_GHOST_FRAMES);
  }
}

export function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return Math.round(sorted[mid]!);
  }
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}
