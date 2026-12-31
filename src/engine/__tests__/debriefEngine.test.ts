import { describe, expect, it } from 'vitest';
import { buildMatchDebrief } from '@/engine/debriefEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeDebriefMatch(withTimeline = true): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: 'LA2_7701',
    platformId: 'LA2',
    gameId: 7701,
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
      kills: 4,
      deaths: 2,
      assists: 5,
      laneMinionsKilled: 20,
      jungleMinionsKilled: 140,
      totalCs: 160,
      totalDamageToChampions: 19000,
      visionScore: 16,
      controlWardsBought: 0,
      wardsKilled: 1,
      teamKills: 18,
      items: [6699, 6692],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: 80,
      challenges: null,
    },
    timeline: withTimeline
      ? {
          frames: [
            { minute: 4, timestampSec: 240, gold: 1100, currentGold: 950, xp: 1200, level: 3, minionsKilled: 0, jungleMinionsKilled: 16, x: 4000, y: 4000, enemyJgGold: 1400, enemyJgXp: 1500, enemyJgCs: 24, enemyJgLevel: 4 },
            { minute: 8, timestampSec: 480, gold: 2500, currentGold: 600, xp: 3100, level: 6, minionsKilled: 2, jungleMinionsKilled: 40, x: 9600, y: 4500, enemyJgGold: 2900, enemyJgXp: 3500, enemyJgCs: 48, enemyJgLevel: 7 },
            { minute: 13, timestampSec: 780, gold: 4400, currentGold: 1500, xp: 5200, level: 8, minionsKilled: 10, jungleMinionsKilled: 70, x: 7000, y: 7000, enemyJgGold: 4600, enemyJgXp: 5600, enemyJgCs: 75, enemyJgLevel: 9 },
          ],
          itemEvents: [],
          skillEvents: [],
          deaths: [
            // Death 1: isolated, unspent gold 1500, no objective lost
            { timestampSec: 795, x: 7000, y: 7000, killerChampionId: 64, assistingCount: 1, causeTag: null },
            // Death 2: 45 s before Dragon, enemy takes Dragon + ally tower
            { timestampSec: 495, x: 9800, y: 4400, killerChampionId: 64, assistingCount: 2, causeTag: null },
          ],
          kills: [],
          objectives: [
            { timestampSec: 540, monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', teamId: 200, x: 9800, y: 4400, participantInvolved: false, assistingCount: 2 },
          ],
          buildings: [
            { timestampSec: 560, teamId: 100, buildingType: 'TOWER_BUILDING', laneType: 'BOT_LANE', x: 10500, y: 1000 },
          ],
          transformMinuteSec: 720,
        }
      : null,
    postGameReview: null,
  };
}

describe('debriefEngine (6.2)', () => {
  it('ranks up to 3 most expensive moments with exact replay minute, putting pre-objective death with loss first', () => {
    const debrief = buildMatchDebrief(makeDebriefMatch(true));

    expect(debrief.status).toBe('READY');
    expect(debrief.matchKey).toBe('LA2_7701');
    expect(debrief.moments.length).toBeGreaterThanOrEqual(2);
    expect(debrief.moments.length).toBeLessThanOrEqual(3);

    // Most costly moment must be the 8:15 death before Dragon + Tower loss
    expect(debrief.moments[0]?.minuteLabel).toBe('8:15');
    expect(debrief.moments[0]?.category).toBe('DEATH_PRE_OBJECTIVE');
    expect(debrief.moments[0]?.costScore).toBeGreaterThan(debrief.moments[1]!.costScore);
    expect(debrief.moments[0]?.replayQuestion.length).toBeGreaterThan(10);
    expect(debrief.moments[0]?.precisionNote.toLowerCase()).toContain('minuto');
  });

  it('returns REQUIRES_TIMELINE and empty moments when timeline is missing (never invents minutes)', () => {
    const debrief = buildMatchDebrief(makeDebriefMatch(false));
    expect(debrief.status).toBe('REQUIRES_TIMELINE');
    expect(debrief.moments).toEqual([]);
  });
});
