import { describe, expect, it } from 'vitest';
import {
  circleIntersectsCircle,
  circleIntersectsCone,
  circleIntersectsRect,
  circleIntersectsSegment,
  clampToArena,
  resolveWallCollision,
} from '@/engine/warmup/geometry';
import { ARENA_HEIGHT, ARENA_WIDTH, CENTRAL_WALL } from '@/engine/warmup/types';

describe('warmup geometry', () => {
  it('detects circle-circle intersections accurately', () => {
    expect(circleIntersectsCircle(100, 100, 16, 120, 100, 10)).toBe(true);
    expect(circleIntersectsCircle(100, 100, 16, 130, 100, 10)).toBe(false);
    expect(circleIntersectsCircle(100, 100, 16, 126, 100, 10)).toBe(true); // exact tangent
  });

  it('detects circle-segment intersections for linear skillshots with width', () => {
    // Horizontal line from (100, 200) to (400, 200) with half-width 10
    expect(circleIntersectsSegment(250, 218, 12, 100, 200, 400, 200, 10)).toBe(true);
    expect(circleIntersectsSegment(250, 225, 12, 100, 200, 400, 200, 10)).toBe(false);
    // Past the segment end
    expect(circleIntersectsSegment(430, 200, 12, 100, 200, 400, 200, 10)).toBe(false);
    // Just inside start cap
    expect(circleIntersectsSegment(88, 200, 12, 100, 200, 400, 200, 10)).toBe(true);
  });

  it('detects circle-cone intersections inside angle and radius only', () => {
    const originX = 200;
    const originY = 200;
    const angle = 0; // pointing +X
    const halfSpread = Math.PI / 6; // ±30°
    const range = 160;

    // Directly ahead within range
    expect(circleIntersectsCone(300, 200, 12, originX, originY, angle, halfSpread, range)).toBe(true);
    // Behind origin
    expect(circleIntersectsCone(120, 200, 12, originX, originY, angle, halfSpread, range)).toBe(false);
    // Way off angle
    expect(circleIntersectsCone(240, 320, 12, originX, originY, angle, halfSpread, range)).toBe(false);
    // Beyond range
    expect(circleIntersectsCone(400, 200, 12, originX, originY, angle, halfSpread, range)).toBe(false);
  });

  it('detects circle-rect intersections', () => {
    expect(circleIntersectsRect(CENTRAL_WALL.x - 5, CENTRAL_WALL.y + 40, 14, CENTRAL_WALL)).toBe(true);
    expect(circleIntersectsRect(CENTRAL_WALL.x - 30, CENTRAL_WALL.y + 40, 14, CENTRAL_WALL)).toBe(false);
  });

  it('blocks the central wall when E is inactive and lets Kayn cross when E is active', () => {
    const insideX = CENTRAL_WALL.x + 8;
    const insideY = CENTRAL_WALL.y + CENTRAL_WALL.height / 2;
    const radius = 16;

    const blocked = resolveWallCollision(insideX, insideY, radius, CENTRAL_WALL, false);
    expect(blocked.crossed).toBe(false);
    expect(circleIntersectsRect(blocked.x, blocked.y, radius - 0.5, CENTRAL_WALL)).toBe(false);

    const passed = resolveWallCollision(insideX, insideY, radius, CENTRAL_WALL, true);
    expect(passed.x).toBe(insideX);
    expect(passed.y).toBe(insideY);
    expect(passed.crossed).toBe(true);
  });

  it('clamps positions within arena bounds considering player radius', () => {
    expect(clampToArena(-50, 999, 16)).toEqual({
      x: 16,
      y: ARENA_HEIGHT - 16,
    });
    expect(clampToArena(9999, -20, 16)).toEqual({
      x: ARENA_WIDTH - 16,
      y: 16,
    });
  });
});
