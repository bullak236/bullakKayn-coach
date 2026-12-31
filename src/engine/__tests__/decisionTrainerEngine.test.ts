import { describe, expect, it } from 'vitest';
import { buildDecisionQuizzes } from '@/engine/decisionTrainerEngine';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

const MATCH_WITH_EVENTS: NormalizedPersonalMatch = {
  schemaVersion: 1,
  matchKey: 'LA2_8801',
  platformId: 'LA2',
  gameId: 8801,
  queueId: 420,
  queueBucket: 'SOLOQ',
  mapId: 11,
  gameVersion: '16.24.1',
  gameCreation: 1735600000000,
  gameDurationSec: 1800,
  isRemake: false,
  win: false,
  sources: ['RIOT_API'],
  fieldProvenance: { stats: 'RIOT_API', timeline: 'RIOT_API' },
  championId: 141,
  role: 'JUNGLE',
  mapSide: 'BLUE_SIDE',
  transform: 'RHAAST',
  style: 'PURPLE',
  enemyJunglerId: 64,
  enemyChampionIds: [122, 64, 61, 222, 117],
  allyChampionIds: [54, 157, 81, 412],
  stats: {
    kills: 3,
    deaths: 5,
    assists: 4,
    laneMinionsKilled: 18,
    jungleMinionsKilled: 150,
    totalCs: 168,
    totalDamageToChampions: 18000,
    visionScore: 15,
    controlWardsBought: 0,
    wardsKilled: 1,
    teamKills: 15,
    items: [6699, 6692],
    keystoneRuneId: 8021,
    perkVars: null,
    totalTimeSpentDeadSec: 110,
    challenges: null,
  },
  timeline: {
    frames: [
      { minute: 8, timestampSec: 480, gold: 2600, currentGold: 1350, xp: 3100, level: 6, minionsKilled: 2, jungleMinionsKilled: 42, x: 9600, y: 4500, enemyJgGold: 2900, enemyJgXp: 3400, enemyJgCs: 48, enemyJgLevel: 7 },
    ],
    itemEvents: [],
    skillEvents: [],
    deaths: [
      { timestampSec: 495, x: 9800, y: 4400, killerChampionId: 64, assistingCount: 2, causeTag: null },
    ],
    kills: [],
    objectives: [
      { timestampSec: 540, monsterType: 'DRAGON', monsterSubType: 'OCEAN_DRAGON', teamId: 200, x: 9800, y: 4400, participantInvolved: false, assistingCount: 2 },
    ],
    buildings: [],
    transformMinuteSec: 720,
  },
  postGameReview: null,
};

const KB_BASE: KaynKnowledgeEntry[] = [
  {
    id: 'obj_no_death_90s',
    category: 'OBJECTIVES',
    title: 'Evitar muertes pre-objetivo',
    patch: '16.24',
    source: 'Interna',
    confidence: 'HIGH',
    verifiedByUser: false,
    conditions: { metrics: ['deathsPreObjective'] },
    summary: 'Morir antes de objetivo cuesta el dragón.',
    actionableRule: 'No facecheckees río sin E cuando faltan menos de 90 s para un objetivo.',
  },
  {
    id: 'mu_leesin_64',
    category: 'MATCHUP',
    title: 'Vs Lee Sin',
    patch: '16.24',
    source: 'Interna',
    confidence: 'HIGH',
    verifiedByUser: false,
    conditions: { enemyJunglerIds: [64], phases: ['EARLY'] },
    summary: 'Lee Sin castiga nivel 3.',
    actionableRule: 'Iniciá en el lado opuesto a su buff y evitá pelear el primer cangrejo sin prio.',
  },
  {
    id: 'mistake_unspent_gold',
    category: 'COMMON_MISTAKE',
    title: 'Pelear con >1200 oro sin gastar',
    patch: '16.24',
    source: 'Interna',
    confidence: 'HIGH',
    verifiedByUser: false,
    conditions: { metrics: ['firstBackMin'] },
    summary: 'Pelear un ítem abajo regala escaramuzas.',
    actionableRule: 'Forzá un recall limpio antes de pelear cuando cargues más de 1200 oro.',
  },
];

describe('decisionTrainerEngine (6.3)', () => {
  it('refuses to generate quizzes when zero knowledge entries are approved by the user', () => {
    const res = buildDecisionQuizzes({
      matches: [MATCH_WITH_EVENTS],
      knowledgeEntries: KB_BASE,
      championNamesById: new Map([[64, 'Lee Sin']]),
    });
    expect(res.status).toBe('NEEDS_APPROVED_KNOWLEDGE');
    expect(res.approvedKnowledgeCount).toBe(0);
    expect(res.questions).toEqual([]);
  });

  it('generates grounded 3-option quizzes strictly from user-approved knowledge entries', () => {
    const approved = KB_BASE.map((e) => ({ ...e, verifiedByUser: true }));
    const res = buildDecisionQuizzes({
      matches: [MATCH_WITH_EVENTS],
      knowledgeEntries: approved,
      championNamesById: new Map([[64, 'Lee Sin']]),
    });

    expect(res.status).toBe('READY');
    expect(res.approvedKnowledgeCount).toBe(3);
    expect(res.questions.length).toBeGreaterThanOrEqual(2);

    const first = res.questions[0]!;
    expect(first.options).toHaveLength(3);
    expect(first.matchKey).toBe('LA2_8801');
    const correctOption = first.options[first.correctIndex]!;
    const sourceEntry = approved.find((e) => e.id === first.knowledgeId)!;
    expect(sourceEntry).toBeDefined();
    expect(correctOption).toBe(sourceEntry.actionableRule);
  });
});
