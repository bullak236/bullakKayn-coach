import { describe, expect, it } from 'vitest';
import {
  buildDailyDuelComparison,
  formatLocalDateKey,
  getYesterdayDateKey,
} from '@/engine/warmup/dailyDuel';
import { deriveDailySeed } from '@/engine/warmup/patterns';

describe('dailyDuel', () => {
  it('formats local date keys without UTC drift', () => {
    expect(formatLocalDateKey(new Date(2027, 0, 2, 0, 15, 0))).toBe('2027-01-02');
    expect(formatLocalDateKey(new Date(2026, 11, 31, 23, 45, 0))).toBe('2026-12-31');
  });

  it('computes yesterday date key accurately across year and month boundaries', () => {
    expect(getYesterdayDateKey('2027-01-01')).toBe('2026-12-31');
    expect(getYesterdayDateKey('2027-03-01')).toBe('2027-02-28');
    expect(getYesterdayDateKey('2027-01-02')).toBe('2027-01-01');
  });

  it('returns deterministic seed and handles empty, yesterday-only and today-vs-yesterday comparisons', () => {
    const empty = buildDailyDuelComparison('2027-01-02', {});
    expect(empty.todaySeed).toBe(deriveDailySeed('2027-01-02'));
    expect(empty.todayRecord).toBeNull();
    expect(empty.yesterdayRecord).toBeNull();
    expect(empty.scoreDeltaVsYesterday).toBeNull();
    expect(empty.headline.toLowerCase()).toContain('semilla');

    const yesterdayOnly = buildDailyDuelComparison('2027-01-02', {
      '2027-01-01': {
        dateKey: '2027-01-01',
        seed: deriveDailySeed('2027-01-01'),
        bestScore: 950,
        bestSurvivalSec: 58,
        bestReactionMs: 205,
        attempts: 3,
        updatedAt: '2027-01-01T20:00:00.000Z',
      },
    });
    expect(yesterdayOnly.yesterdayRecord?.bestScore).toBe(950);
    expect(yesterdayOnly.todayRecord).toBeNull();
    expect(yesterdayOnly.headline).toContain('950');

    const both = buildDailyDuelComparison('2027-01-02', {
      '2027-01-01': {
        dateKey: '2027-01-01',
        seed: deriveDailySeed('2027-01-01'),
        bestScore: 950,
        bestSurvivalSec: 58,
        bestReactionMs: 205,
        attempts: 3,
        updatedAt: '2027-01-01T20:00:00.000Z',
      },
      '2027-01-02': {
        dateKey: '2027-01-02',
        seed: deriveDailySeed('2027-01-02'),
        bestScore: 1120,
        bestSurvivalSec: 71.5,
        bestReactionMs: 188,
        attempts: 2,
        updatedAt: '2027-01-02T01:00:00.000Z',
      },
    });
    expect(both.scoreDeltaVsYesterday).toBe(170);
    expect(both.survivalDeltaSec).toBe(13.5);
    expect(both.reactionDeltaMs).toBe(-17); // negative = faster reaction!
    expect(both.headline).toContain('+170');
  });
});
