import { describe, expect, it } from 'vitest';
import { buildSkillOrderPlan } from '@/engine/skillOrderEngine';
import type {
  ChampionSpellSummary,
  FormRecommendation,
  MacroPlan,
  PathingPlan,
  SpellSlot,
} from '@/engine/types';

const MOCK_KAYN_SPELLS: ChampionSpellSummary[] = [
  {
    slot: 'Q',
    name: 'Reaping Slash',
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/spell/KaynQ.png',
    cooldowns: [7, 6.5, 6, 5.5, 5],
  },
  {
    slot: 'W',
    name: "Blade's Reach",
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/spell/KaynW.png',
    cooldowns: [13, 12, 11, 10, 9],
  },
  {
    slot: 'E',
    name: 'Shadow Step',
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/spell/KaynE.png',
    cooldowns: [21, 19, 17, 15, 13],
  },
  {
    slot: 'R',
    name: 'Umbral Trespass',
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/spell/KaynR.png',
    cooldowns: [120, 100, 80],
  },
];

function makeFormRec(form: 'BLUE' | 'RED' | 'PURPLE'): FormRecommendation {
  return {
    recommendedForm: form,
    confidencePercent: 80,
    scores: { BLUE: 50, RED: 50, PURPLE: 50 },
    ranking: [{ form, score: 50 }],
    topReasons: ['Test reason'],
    ruleBreakdown: [],
    orbConflictAlert: null,
  };
}

function makePathing(
  kind: 'FULL_CLEAR' | 'MID_GANK_LVL3' | 'INVADE'
): PathingPlan {
  if (kind === 'INVADE') {
    return {
      mapSide: 'BLUE_SIDE',
      routeName: 'Invade Picuchillos',
      priorityLane: 'BOT',
      orbAlignmentNote: 'Test',
      dangerZones: [],
      steps: [
        { stepNumber: 1, nodeId: 'RED_RAPTORS', action: 'INVADE', note: 'Invade' },
        { stepNumber: 2, nodeId: 'RED_RED', action: 'INVADE', note: 'Buff' },
        { stepNumber: 3, nodeId: 'BLUE_BLUE', action: 'CLEAR', note: 'Blue' },
        { stepNumber: 4, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Gromp' },
        { stepNumber: 5, nodeId: 'BLUE_WOLVES', action: 'CLEAR', note: 'Wolves' },
        { stepNumber: 6, nodeId: 'BLUE_RAPTORS', action: 'CLEAR', note: 'Raptors' },
        { stepNumber: 7, nodeId: 'BOT_SCUTTLE', action: 'SCUTTLE', note: 'Scuttle' },
        { stepNumber: 8, nodeId: 'LANE_BOT', action: 'GANK', note: 'Gank' },
      ],
    };
  }

  if (kind === 'MID_GANK_LVL3') {
    return {
      mapSide: 'BLUE_SIDE',
      routeName: 'Start Picuchillos -> Mid Lvl 3',
      priorityLane: 'MID',
      orbAlignmentNote: 'Test',
      dangerZones: [],
      steps: [
        { stepNumber: 1, nodeId: 'BLUE_RAPTORS', action: 'START', note: 'Raptors' },
        { stepNumber: 2, nodeId: 'BLUE_KRUGS', action: 'CLEAR', note: 'Krugs' },
        { stepNumber: 3, nodeId: 'BLUE_RED', action: 'CLEAR', note: 'Red' },
        { stepNumber: 4, nodeId: 'LANE_MID', action: 'GANK', note: 'Mid gank' },
        { stepNumber: 5, nodeId: 'BLUE_WOLVES', action: 'CLEAR', note: 'Wolves' },
        { stepNumber: 6, nodeId: 'BLUE_BLUE', action: 'CLEAR', note: 'Blue' },
        { stepNumber: 7, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Gromp' },
        { stepNumber: 8, nodeId: 'TOP_SCUTTLE', action: 'SCUTTLE', note: 'Scuttle' },
      ],
    };
  }

  return {
    mapSide: 'BLUE_SIDE',
    routeName: 'Full Clear Top-to-Bot',
    priorityLane: 'BOT',
    orbAlignmentNote: 'Test',
    dangerZones: [],
    steps: [
      { stepNumber: 1, nodeId: 'BLUE_BLUE', action: 'START', note: 'Blue' },
      { stepNumber: 2, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Gromp' },
      { stepNumber: 3, nodeId: 'BLUE_WOLVES', action: 'CLEAR', note: 'Wolves' },
      { stepNumber: 4, nodeId: 'BLUE_RAPTORS', action: 'CLEAR', note: 'Raptors' },
      { stepNumber: 5, nodeId: 'BLUE_RED', action: 'CLEAR', note: 'Red' },
      { stepNumber: 6, nodeId: 'BLUE_KRUGS', action: 'CLEAR', note: 'Krugs' },
      { stepNumber: 7, nodeId: 'BOT_SCUTTLE', action: 'SCUTTLE', note: 'Scuttle' },
      { stepNumber: 8, nodeId: 'LANE_BOT', action: 'GANK', note: 'Gank' },
    ],
  };
}

function makeMacro(
  earlyGameTempo: MacroPlan['earlyGameTempo'],
  canFightEarly1v1 = false,
  allySetupScore = 1.5
): MacroPlan {
  return {
    jungleMatchup: {
      enemyJunglerName: 'Lee Sin',
      enemyJunglerId: 64,
      threatLevel: canFightEarly1v1 ? 1 : 3,
      canFightEarly1v1,
      canInvadeRaptors: false,
      summary: 'Test matchup',
    },
    laneScores: {
      TOP: { lane: 'TOP', score: 5, orbProfiles: ['RED'], enemyNames: ['Darius'], allySetupScore: 1, summary: '' },
      MID: { lane: 'MID', score: 10, orbProfiles: ['BLUE'], enemyNames: ['Orianna'], allySetupScore, summary: '' },
      BOT: { lane: 'BOT', score: 14, orbProfiles: ['BLUE'], enemyNames: ['Jinx', 'Lulu'], allySetupScore, summary: '' },
    },
    priorityLane: 'BOT',
    earlyGameTempo,
    orbAlignmentNote: 'Test',
    teamfightPlan: ['A', 'B', 'C'],
    enemyKeyCooldowns: [],
  };
}

function assertValid18Levels(levels: SpellSlot[]) {
  expect(levels).toHaveLength(18);
  // LoL rules: never Q twice at level 2, always R at 6/11/16
  expect(levels[0]).toBe('Q');
  expect(levels[1]).toBe('E');
  expect(levels[1]).not.toBe('Q');
  expect(levels[5]).toBe('R');
  expect(levels[10]).toBe('R');
  expect(levels[15]).toBe('R');

  const count = (slot: SpellSlot) => levels.filter((s) => s === slot).length;
  expect(count('Q')).toBe(5);
  expect(count('W')).toBe(5);
  expect(count('E')).toBe(5);
  expect(count('R')).toBe(3);
}

describe('skillOrderEngine', () => {
  it('picks Q2 at level 3 on Full Clear / Power-farm and applies 3Q -> W -> Q -> E for BLUE', () => {
    const plan = buildSkillOrderPlan(
      makeFormRec('BLUE'),
      makePathing('FULL_CLEAR'),
      makeMacro('POWER_FARM', false),
      MOCK_KAYN_SPELLS
    );

    assertValid18Levels(plan.levels);
    expect(plan.level3Choice).toBe('Q2_FAST_CLEAR');
    expect(plan.levels.slice(0, 4)).toEqual(['Q', 'E', 'Q', 'W']);
    expect(plan.maxOrderLabel).toBe('3Q → W → Q → E');
    // 3rd Q at level 5, W maxed by level 10, Q maxed by level 13, E maxed at level 18
    expect(plan.levels[4]).toBe('Q');
    expect(plan.levels.slice(0, 10).filter((s) => s === 'W')).toHaveLength(5);
    expect(plan.levels.slice(0, 13).filter((s) => s === 'Q')).toHaveLength(5);
    expect(plan.kaynSpells).toHaveLength(4);
    expect(plan.level3Reason).toMatch(/4–5|cangrejo|2:55/i);
  });

  it('picks W at level 3 on early invade or level 3 gank route', () => {
    const invadePlan = buildSkillOrderPlan(
      makeFormRec('RED'),
      makePathing('INVADE'),
      makeMacro('PERMA_GANK', true, 2),
      MOCK_KAYN_SPELLS
    );

    assertValid18Levels(invadePlan.levels);
    expect(invadePlan.level3Choice).toBe('W_EARLY_PLAY');
    expect(invadePlan.levels.slice(0, 4)).toEqual(['Q', 'E', 'W', 'Q']);
    expect(invadePlan.maxOrderLabel).toBe('Q → W → E');
    expect(invadePlan.level3Reason).toMatch(/90%|slow|gank|escape/i);

    const midGankPlan = buildSkillOrderPlan(
      makeFormRec('BLUE'),
      makePathing('MID_GANK_LVL3'),
      makeMacro('BALANCED_TEMPO', true, 2),
      MOCK_KAYN_SPELLS
    );
    assertValid18Levels(midGankPlan.levels);
    expect(midGankPlan.level3Choice).toBe('W_EARLY_PLAY');
    expect(midGankPlan.levels.slice(0, 4)).toEqual(['Q', 'E', 'W', 'Q']);
  });

  it('maxes Q -> W -> E for both RED and PURPLE forms', () => {
    for (const form of ['RED', 'PURPLE'] as const) {
      const plan = buildSkillOrderPlan(
        makeFormRec(form),
        makePathing('FULL_CLEAR'),
        makeMacro('BALANCED_TEMPO', false),
        MOCK_KAYN_SPELLS
      );

      assertValid18Levels(plan.levels);
      expect(plan.maxOrderLabel).toBe('Q → W → E');
      // Q maxed by level 9, W maxed by level 13, E maxed at level 18
      expect(plan.levels.slice(0, 9).filter((s) => s === 'Q')).toHaveLength(5);
      expect(plan.levels.slice(0, 13).filter((s) => s === 'W')).toHaveLength(5);
      expect(plan.maxOrderReason).toMatch(/%HP|curaci|cooldown|Rhaast/i);
    }
  });
});
