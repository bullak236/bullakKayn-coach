import { describe, expect, it } from 'vitest';
import {
  mergePersonalMatches,
  normalizeLcuPersonalMatch,
  normalizeRiotApiPersonalMatch,
  suggestStyleFromItems,
} from '@/lib/personalMatchIngest';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

describe('personalMatchIngest', () => {
  it('normalizes legacy LCU match by summonerId, keeps missing fields as null, excludes remakes/non-SR, and handles missing timeline', () => {
    const gameDetail = {
      gameId: 1555000001,
      platformId: 'LA2',
      queueId: 420,
      mapId: 11,
      gameVersion: '16.24.642.1234',
      gameCreation: 1735500000000,
      gameDuration: 1680,
      participantIdentities: [
        { participantId: 1, player: { summonerId: 800001, gameName: 'Player1' } },
        { participantId: 6, player: { summonerId: 800006, gameName: 'EnemyJg' } },
      ],
      participants: [
        {
          participantId: 1,
          teamId: 100,
          championId: 141,
          timeline: { lane: 'JUNGLE', role: 'NONE' },
          stats: {
            win: true,
            kills: 8,
            deaths: 2,
            assists: 6,
            totalMinionsKilled: 20,
            neutralMinionsKilled: 160,
            item0: 6699,
            item1: 6692,
            item2: 3036,
            item3: 3047,
            perk0: 8021,
          },
        },
        {
          participantId: 6,
          teamId: 200,
          championId: 64,
          timeline: { lane: 'JUNGLE', role: 'NONE' },
          stats: { win: false, kills: 3, deaths: 5, assists: 4 },
        },
      ],
    };

    const normalized = normalizeLcuPersonalMatch({
      gameDetail,
      timeline: null,
      localSummonerId: 800001,
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.matchKey).toBe('LA2_1555000001');
    expect(normalized?.queueBucket).toBe('SOLOQ');
    expect(normalized?.sources).toEqual(['LCU']);
    expect(normalized?.timeline).toBeNull();
    // Absent fields must be null, never 0
    expect(normalized?.stats.challenges).toBeNull();
    expect(normalized?.stats.totalTimeSpentDeadSec).toBeNull();
    expect(normalized?.transform).toBeNull();
    expect(normalized?.enemyJunglerId).toBe(64);
    expect(normalized?.mapSide).toBe('BLUE_SIDE');

    // Remake excluded
    const remake = normalizeLcuPersonalMatch({
      gameDetail: { ...gameDetail, gameDuration: 180 },
      timeline: null,
      localSummonerId: 800001,
    });
    expect(remake).toBeNull();

    // Non-SR (ARAM mapId 12) excluded
    const aram = normalizeLcuPersonalMatch({
      gameDetail: { ...gameDetail, mapId: 12 },
      timeline: null,
      localSummonerId: 800001,
    });
    expect(aram).toBeNull();
  });

  it('merges LCU + Riot API strictly by platformId + gameId and records fieldProvenance', () => {
    const lcu = normalizeLcuPersonalMatch({
      gameDetail: {
        gameId: 1555000001,
        platformId: 'LA2',
        queueId: 420,
        mapId: 11,
        gameVersion: '16.24.642.1234',
        gameCreation: 1735500000000,
        gameDuration: 1680,
        participantIdentities: [
          { participantId: 1, player: { summonerId: 800001 } },
        ],
        participants: [
          {
            participantId: 1,
            teamId: 100,
            championId: 141,
            stats: { win: true, kills: 8, deaths: 2, assists: 6, item0: 6699, item1: 6692 },
          },
        ],
      },
      timeline: null,
      localSummonerId: 800001,
    })!;

    const riot = normalizeRiotApiPersonalMatch({
      match: {
        metadata: { matchId: 'LA2_1555000001' },
        info: {
          platformId: 'LA2',
          gameId: 1555000001,
          queueId: 420,
          mapId: 11,
          gameVersion: '16.24.642.1234',
          gameCreation: 1735500000000,
          gameDuration: 1680,
          participants: [
            {
              participantId: 1,
              puuid: 'different-riot-puuid',
              teamId: 100,
              championId: 141,
              championTransform: 1,
              teamPosition: 'JUNGLE',
              win: true,
              kills: 8,
              deaths: 2,
              assists: 6,
              totalMinionsKilled: 22,
              neutralMinionsKilled: 168,
              totalTimeSpentDead: 42,
              item0: 6699,
              item1: 6692,
              challenges: { kda: 7.0 },
            },
          ],
        },
      },
      timeline: null,
      trackedPuuid: 'different-riot-puuid',
    })!;

    const merged = mergePersonalMatches(lcu, riot);
    expect(merged.matchKey).toBe('LA2_1555000001');
    expect(merged.sources).toEqual(['LCU', 'RIOT_API']);
    expect(merged.transform).toBe('RHAAST');
    expect(merged.fieldProvenance.transform).toBe('RIOT_API');
    expect(merged.stats.totalTimeSpentDeadSec).toBe(42);
    expect(merged.stats.challenges).toEqual({ kda: 7.0 });
  });

  it('suggests BLUE / RED / PURPLE style based on final items and transform', async () => {
    const bundle = await loadPatchFixtureBundle();
    const itemsById = new Map(bundle.items.map((i) => [i.id, i]));

    expect(suggestStyleFromItems('SHADOW_ASSASSIN', [6697, 6695, 6694], itemsById)).toBe('BLUE');
    expect(suggestStyleFromItems('RHAAST', [6699, 6692, 3036], itemsById)).toBe('PURPLE');
    expect(suggestStyleFromItems('RHAAST', [3071, 6333, 3065], itemsById)).toBe('RED');
  });
});
