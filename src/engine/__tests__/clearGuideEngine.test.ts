import { describe, expect, it } from 'vitest';
import { buildClearGuidePlan } from '@/engine/clearGuideEngine';
import type { MacroPlan, PathingPlan, SkillOrderPlan } from '@/engine/types';
import { loadKaynClearGuides } from '@/lib/clearGuides';

function parseTimerToSeconds(timer: string): number {
  const [m, s] = timer.split(':').map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
}

const FULL_CLEAR_PATHING: PathingPlan = {
  mapSide: 'BLUE_SIDE',
  routeName: 'Full Clear Top-to-Bot',
  priorityLane: 'BOT',
  orbAlignmentNote: 'BOT ideal',
  dangerZones: [],
  steps: [
    { stepNumber: 1, nodeId: 'BLUE_BLUE', action: 'START', note: 'Start Blue' },
    { stepNumber: 2, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Gromp' },
    { stepNumber: 3, nodeId: 'BLUE_WOLVES', action: 'CLEAR', note: 'Wolves' },
    { stepNumber: 4, nodeId: 'BLUE_RAPTORS', action: 'CLEAR', note: 'Raptors' },
    { stepNumber: 5, nodeId: 'BLUE_RED', action: 'CLEAR', note: 'Red' },
    { stepNumber: 6, nodeId: 'BLUE_KRUGS', action: 'CLEAR', note: 'Krugs' },
    { stepNumber: 7, nodeId: 'BOT_SCUTTLE', action: 'SCUTTLE', note: 'Scuttle' },
    { stepNumber: 8, nodeId: 'LANE_BOT', action: 'GANK', note: 'Gank Bot' },
  ],
};

function makeSkillOrder(level3Choice: SkillOrderPlan['level3Choice']): SkillOrderPlan {
  const lvl3 = level3Choice === 'Q2_FAST_CLEAR' ? 'Q' : 'W';
  const lvl4 = level3Choice === 'Q2_FAST_CLEAR' ? 'W' : 'Q';
  return {
    levels: ['Q', 'E', lvl3, lvl4, 'Q', 'R', 'W', 'W', 'W', 'W', 'R', 'Q', 'Q', 'E', 'E', 'R', 'E', 'E'],
    maxOrderLabel: '3Q → W → Q → E',
    level3Choice,
    level3Reason: 'Test',
    maxOrderReason: 'Test',
    kaynSpells: [],
  };
}

function makeMacro(canFightEarly1v1: boolean): MacroPlan {
  return {
    jungleMatchup: {
      enemyJunglerName: canFightEarly1v1 ? 'Amumu' : 'Lee Sin',
      enemyJunglerId: canFightEarly1v1 ? 32 : 64,
      threatLevel: canFightEarly1v1 ? 0 : 3,
      canFightEarly1v1,
      canInvadeRaptors: canFightEarly1v1,
      summary: 'Test',
    },
    laneScores: {
      TOP: { lane: 'TOP', score: 5, orbProfiles: ['RED'], enemyNames: ['Darius'], allySetupScore: 1, summary: '' },
      MID: { lane: 'MID', score: 10, orbProfiles: ['BLUE'], enemyNames: ['Orianna'], allySetupScore: 1, summary: '' },
      BOT: { lane: 'BOT', score: 15, orbProfiles: ['BLUE'], enemyNames: ['Jinx', 'Lulu'], allySetupScore: 1, summary: '' },
    },
    priorityLane: 'BOT',
    earlyGameTempo: 'POWER_FARM',
    orbAlignmentNote: 'Test',
    teamfightPlan: ['A', 'B', 'C'],
    enemyKeyCooldowns: [],
  };
}

describe('clearGuideEngine (Season 26 benchmarks)', () => {
  it('starts at 0:55, finishes 6 camps before 2:55 scuttle, maps 1:1 with pathingPlan, and saves ~4-5s with Q2 over W', async () => {
    const clearGuides = await loadKaynClearGuides();

    const q2Guide = buildClearGuidePlan(
      FULL_CLEAR_PATHING,
      makeSkillOrder('Q2_FAST_CLEAR'),
      makeMacro(false),
      clearGuides
    );

    const wGuide = buildClearGuidePlan(
      FULL_CLEAR_PATHING,
      makeSkillOrder('W_EARLY_PLAY'),
      makeMacro(false),
      clearGuides
    );

    expect(q2Guide.summary.campSpawnTime).toBe('0:55');
    expect(q2Guide.summary.grompKrugsSpawnTime).toBe('1:07');
    expect(q2Guide.summary.scuttleSpawnTime).toBe('2:55');
    expect(q2Guide.steps).toHaveLength(FULL_CLEAR_PATHING.steps.length);
    q2Guide.steps.forEach((step, idx) => {
      expect(step.nodeId).toBe(FULL_CLEAR_PATHING.steps[idx]!.nodeId);
      expect(step.stepNumber).toBe(idx + 1);
      expect(step.abilitiesToUse.length).toBeGreaterThan(10);
      expect(step.kitingTip.length).toBeGreaterThan(10);
    });

    expect(q2Guide.steps[0]?.targetStartTime).toBe('0:55');

    // 6th camp finishes strictly before 2:55 (175s)
    const q2FinishSec = parseTimerToSeconds(q2Guide.summary.estimatedClearTime);
    const wFinishSec = parseTimerToSeconds(wGuide.summary.estimatedClearTime);
    expect(q2FinishSec).toBeLessThan(175);
    expect(wFinishSec).toBeLessThanOrEqual(175);
    expect(wFinishSec - q2FinishSec).toBeGreaterThanOrEqual(4);

    // Skill-up progression: E after camp 1 (lvl 2), Q/W after camp 3 (lvl 3), missing after camp 6 (lvl 4)
    expect(q2Guide.steps[0]?.levelAfterCamp).toBe(2);
    expect(q2Guide.steps[0]?.skillUpHere).toBe('E');
    expect(q2Guide.steps[2]?.levelAfterCamp).toBe(3);
    expect(q2Guide.steps[2]?.skillUpHere).toBe('Q');
    expect(q2Guide.steps[5]?.levelAfterCamp).toBe(4);
    expect(q2Guide.steps[5]?.skillUpHere).toBe('W');

    expect(wGuide.steps[2]?.skillUpHere).toBe('W');
    expect(wGuide.steps[5]?.skillUpHere).toBe('Q');
  });

  it('spends Smite 2 on camp 5/6 when avoiding 1v1 and holds Smite for Scuttle when 1v1 is contestable', async () => {
    const clearGuides = await loadKaynClearGuides();

    const avoidDuelGuide = buildClearGuidePlan(
      FULL_CLEAR_PATHING,
      makeSkillOrder('Q2_FAST_CLEAR'),
      makeMacro(false),
      clearGuides
    );
    expect(avoidDuelGuide.steps[0]?.smiteUsage).toBe('USE_SMITE_1');
    expect(
      avoidDuelGuide.steps.slice(4, 6).some((s) => s.smiteUsage === 'USE_SMITE_2')
    ).toBe(true);
    expect(avoidDuelGuide.steps[6]?.smiteUsage).not.toBe('HOLD_FOR_SCUTTLE');

    const contestGuide = buildClearGuidePlan(
      FULL_CLEAR_PATHING,
      makeSkillOrder('Q2_FAST_CLEAR'),
      makeMacro(true),
      clearGuides
    );
    expect(contestGuide.steps[0]?.smiteUsage).toBe('USE_SMITE_1');
    expect(contestGuide.steps[6]?.smiteUsage).toBe('HOLD_FOR_SCUTTLE');
  });
});
