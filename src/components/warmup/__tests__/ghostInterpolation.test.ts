import { describe, expect, it } from 'vitest';
import {
  matchesKeybind,
  sampleGhostAtTime,
} from '@/components/warmup/ghostInterpolation';

describe('ghostInterpolation & keybinds', () => {
  it('returns null when frames are empty or elapsedMs exceeds last frame', () => {
    expect(sampleGhostAtTime([], 50)).toBeNull();
    expect(
      sampleGhostAtTime(
        [
          { t: 0, x: 100, y: 200, e: 0 },
          { t: 100, x: 150, y: 200, e: 0 },
        ],
        250
      )
    ).toBeNull();
  });

  it('interpolates x and y linearly between neighboring frames and preserves wall flag', () => {
    const frames = [
      { t: 0, x: 200, y: 200, e: 0 as const },
      { t: 100, x: 300, y: 250, e: 1 as const },
    ];
    expect(sampleGhostAtTime(frames, 50)).toEqual({
      x: 250,
      y: 225,
      e: 0,
    });
    expect(sampleGhostAtTime(frames, 100)).toEqual({
      x: 300,
      y: 250,
      e: 1,
    });
  });

  it('matches remappable keybinds case-insensitively', () => {
    expect(matchesKeybind('q', 'Q')).toBe(true);
    expect(matchesKeybind('D', 'd')).toBe(true);
    expect(matchesKeybind(' ', 'Space')).toBe(true);
    expect(matchesKeybind('w', 'Q')).toBe(false);
  });
});
