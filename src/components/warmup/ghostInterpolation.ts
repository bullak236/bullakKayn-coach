import type { GhostFrame } from '@/engine/warmup/types';

export interface InterpolatedGhostPoint {
  x: number;
  y: number;
  e: 0 | 1;
}

/**
 * Linearly interpolates the recorded Ghost Replay silhouette at `elapsedMs`.
 * Returns null if no frames exist or once the replay has ended.
 */
export function sampleGhostAtTime(
  frames: readonly GhostFrame[],
  elapsedMs: number
): InterpolatedGhostPoint | null {
  if (frames.length === 0 || elapsedMs < 0) return null;
  const first = frames[0]!;
  if (elapsedMs <= first.t) {
    return { x: first.x, y: first.y, e: first.e };
  }
  const last = frames[frames.length - 1]!;
  if (elapsedMs > last.t) return null;

  // Binary search for bracketing frames
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid]!.t <= elapsedMs) lo = mid;
    else hi = mid;
  }

  const a = frames[lo]!;
  const b = frames[hi]!;
  const span = Math.max(1, b.t - a.t);
  const ratio = Math.min(1, Math.max(0, (elapsedMs - a.t) / span));

  return {
    x: a.x + (b.x - a.x) * ratio,
    y: a.y + (b.y - a.y) * ratio,
    e: ratio >= 0.99 ? b.e : a.e,
  };
}

/**
 * Case-insensitive comparison between KeyboardEvent.key and a stored keybind label.
 */
export function matchesKeybind(eventKey: string, boundKey: string): boolean {
  const normEvent = eventKey === ' ' ? 'space' : eventKey.trim().toLowerCase();
  const normBound = boundKey === ' ' ? 'space' : boundKey.trim().toLowerCase();
  return normEvent.length > 0 && normEvent === normBound;
}
