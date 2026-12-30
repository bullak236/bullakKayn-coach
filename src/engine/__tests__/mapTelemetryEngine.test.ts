import { describe, expect, it } from 'vitest';
import {
  buildMapTelemetry,
  gameCoordToSvg,
  SR_MAP_MAX_X,
  SR_MAP_MAX_Y,
  SR_MAP_MIN,
} from '@/engine/mapTelemetryEngine';
import { loadJungleMapNodes } from '@/lib/mapNodes';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

function makeTelemetryMatch(id: number, overrides: Partial<NormalizedPersonalMatch> = {}): NormalizedPersonalMatch {
  return {
    schemaVersion: 1,
    matchKey: `LA2_${id}`,
    platformId: 'LA2',
    gameId: id,
    queueId: 420,
    queueBucket: 'SOLOQ',
    mapId: 11,
    gameVersion: '16.24.642.1234',
    gameCreation: 1735500000000 + id * 1000,
    gameDurationSec: 1800,
    isRemake: false,
    win: true,
    sources: ['LCU'],
    fieldProvenance: { stats: 'LCU' },
    championId: 141,
    role: 'JUNGLE',
    mapSide: 'BLUE_SIDE',
    transform: 'RHAAST',
    style: 'PURPLE',
    enemyJunglerId: 64,
    enemyChampionIds: [122, 64, 61, 222, 117],
    allyChampionIds: [54, 157, 81, 412],
    stats: {
      kills: 6,
      deaths: 2,
      assists: 5,
      laneMinionsKilled: 18,
      jungleMinionsKilled: 160,
      totalCs: 178,
      totalDamageToChampions: 22000,
      visionScore: 25,
      controlWardsBought: 2,
      wardsKilled: 3,
      teamKills: 20,
      items: [6699, 6692],
      keystoneRuneId: 8021,
      perkVars: null,
      totalTimeSpentDeadSec: null,
      challenges: null,
    },
    timeline: {
      frames: [
        { minute: 1, timestampSec: 60, gold: 500, currentGold: 50, xp: 100, level: 1, minionsKilled: 0, jungleMinionsKilled: 0, x: 3800, y: 7800, enemyJgGold: 500, enemyJgXp: 100, enemyJgCs: 0 },
        { minute: 2, timestampSec: 120, gold: 780, currentGold: 330, xp: 400, level: 2, minionsKilled: 0, jungleMinionsKilled: 4, x: 3800, y: 7900, enemyJgGold: 750, enemyJgXp: 350, enemyJgCs: 4 },
        { minute: 3, timestampSec: 180, gold: 1050, currentGold: 600, xp: 750, level: 3, minionsKilled: 0, jungleMinionsKilled: 12, x: 6800, y: 5400, enemyJgGold: 1000, enemyJgXp: 700, enemyJgCs: 10 },
        { minute: 4, timestampSec: 240, gold: 1320, currentGold: 870, xp: 1120, level: 4, minionsKilled: 0, jungleMinionsKilled: 20, x: 8100, y: 3900, enemyJgGold: 1250, enemyJgXp: 1050, enemyJgCs: 16 },
        { minute: 5, timestampSec: 300, gold: 1550, currentGold: 300, xp: 1350, level: 4, minionsKilled: 0, jungleMinionsKilled: 24, x: 10200, y: 5100, enemyJgGold: 1400, enemyJgXp: 1200, enemyJgCs: 20 },
      ],
      itemEvents: [],
      skillEvents: [],
      deaths: [{ timestampSec: 540, x: 7500, y: 7500, killerChampionId: 64, causeTag: null }],
      kills: [{ timestampSec: 320, x: 10500, y: 4900, victimChampionId: 222 }],
      objectives: [{ timestampSec: 600, monsterType: 'DRAGON', monsterSubType: 'OCEAN_DRAGON', teamId: 100, x: 9866, y: 4414, participantInvolved: true }],
      transformMinuteSec: 700,
    },
    postGameReview: null,
    ...overrides,
  };
}

describe('mapTelemetryEngine', () => {
  it('converts Summoner Rift game coordinates to SVG 0..1000 calibrated with known tower positions', () => {
    expect(SR_MAP_MIN).toBe(-120);
    expect(SR_MAP_MAX_X).toBe(14870);
    expect(SR_MAP_MAX_Y).toBe(14980);

    // Blue Mid T1 (~5846, 6396) should sit bottom-left of center
    const blueMidT1 = gameCoordToSvg(5846, 6396);
    expect(blueMidT1.svgX).toBeGreaterThan(380);
    expect(blueMidT1.svgX).toBeLessThan(420);
    expect(blueMidT1.svgY).toBeGreaterThan(550);
    expect(blueMidT1.svgY).toBeLessThan(590);

    // Red Mid T1 (~8955, 8510) should sit top-right of center
    const redMidT1 = gameCoordToSvg(8955, 8510);
    expect(redMidT1.svgX).toBeGreaterThan(580);
    expect(redMidT1.svgX).toBeLessThan(620);
    expect(redMidT1.svgY).toBeGreaterThan(400);
    expect(redMidT1.svgY).toBeLessThan(450);

    // Map center
    const center = gameCoordToSvg(7375, 7430);
    expect(center.svgX).toBeCloseTo(500, 0);
    expect(center.svgY).toBeCloseTo(500, 0);
  });

  it('infers camps with confidence, includes early disclaimer, and enables heatmap ONLY with >= 10 matches', async () => {
    const mapNodes = await loadJungleMapNodes();

    const fewMatches = [makeTelemetryMatch(1), makeTelemetryMatch(2)];
    const small = buildMapTelemetry(fewMatches, mapNodes, {
      style: 'ALL',
      mapSide: 'ALL',
      outcome: 'ALL',
      phase: 'ALL',
    });
    expect(small.heatmapEnabled).toBe(false);
    expect(small.earlyRouteDisclaimer).toContain('no es el camino real');
    expect(small.earlyRoutePoints.length).toBeGreaterThanOrEqual(4);
    expect(small.inferredCamps.length).toBeGreaterThan(0);
    expect(['ALTA', 'MEDIA', 'BAJA']).toContain(small.inferredCamps[0]!.confidence);
    expect(small.deaths).toHaveLength(2);
    expect(small.kills).toHaveLength(2);
    expect(small.objectives).toHaveLength(2);

    const tenMatches = Array.from({ length: 10 }, (_, idx) =>
      makeTelemetryMatch(idx + 10)
    );
    const large = buildMapTelemetry(tenMatches, mapNodes, {
      style: 'ALL',
      mapSide: 'ALL',
      outcome: 'ALL',
      phase: 'ALL',
    });
    expect(large.heatmapEnabled).toBe(true);
    expect(large.heatmapCells.length).toBeGreaterThan(0);
  });
});
