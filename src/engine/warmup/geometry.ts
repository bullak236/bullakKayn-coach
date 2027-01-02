import { ARENA_HEIGHT, ARENA_WIDTH, type ArenaRect } from '@/engine/warmup/types';

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clampToArena(
  x: number,
  y: number,
  radius: number
): { x: number; y: number } {
  return {
    x: clamp(x, radius, ARENA_WIDTH - radius),
    y: clamp(y, radius, ARENA_HEIGHT - radius),
  };
}

export function circleIntersectsCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const rSum = ar + br;
  return dx * dx + dy * dy <= rSum * rSum;
}

export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

export function circleIntersectsSegment(
  cx: number,
  cy: number,
  cr: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  halfWidth: number
): boolean {
  return distanceToSegment(cx, cy, ax, ay, bx, by) <= cr + halfWidth;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function circleIntersectsCone(
  cx: number,
  cy: number,
  cr: number,
  originX: number,
  originY: number,
  angle: number,
  halfSpread: number,
  range: number
): boolean {
  const dx = cx - originX;
  const dy = cy - originY;
  const dist = Math.hypot(dx, dy);
  if (dist > range + cr) return false;
  if (dist <= cr) return true;

  const targetAngle = Math.atan2(dy, dx);
  const delta = Math.abs(normalizeAngle(targetAngle - angle));
  const angularSlack = Math.asin(clamp(cr / dist, 0, 1));
  return delta <= halfSpread + angularSlack;
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  cr: number,
  rect: ArenaRect
): boolean {
  const nearestX = clamp(cx, rect.x, rect.x + rect.width);
  const nearestY = clamp(cy, rect.y, rect.y + rect.height);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= cr * cr;
}

export function isCenterInsideRect(
  cx: number,
  cy: number,
  rect: ArenaRect
): boolean {
  return (
    cx >= rect.x &&
    cx <= rect.x + rect.width &&
    cy >= rect.y &&
    cy <= rect.y + rect.height
  );
}

/**
 * Blocks the player against the central wall unless E (`canPassWall`) is active.
 */
export function resolveWallCollision(
  x: number,
  y: number,
  radius: number,
  wall: ArenaRect,
  canPassWall: boolean
): { x: number; y: number; crossed: boolean } {
  const touching = circleIntersectsRect(x, y, radius, wall);
  if (!touching) {
    return { x, y, crossed: false };
  }
  if (canPassWall) {
    return { x, y, crossed: true };
  }

  const leftEdge = wall.x - radius;
  const rightEdge = wall.x + wall.width + radius;
  const topEdge = wall.y - radius;
  const bottomEdge = wall.y + wall.height + radius;

  const penLeft = Math.abs(x - leftEdge);
  const penRight = Math.abs(rightEdge - x);
  const penTop = Math.abs(y - topEdge);
  const penBottom = Math.abs(bottomEdge - y);

  const minPen = Math.min(penLeft, penRight, penTop, penBottom);
  if (minPen === penLeft) return { x: leftEdge, y, crossed: false };
  if (minPen === penRight) return { x: rightEdge, y, crossed: false };
  if (minPen === penTop) return { x, y: topEdge, crossed: false };
  return { x, y: bottomEdge, crossed: false };
}
