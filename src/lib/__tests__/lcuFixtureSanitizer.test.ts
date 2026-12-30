import { describe, expect, it } from 'vitest';
import {
  formatFieldPresenceMarkdown,
  inspectLcuFieldPresence,
  sanitizeLcuPayload,
} from '@/lib/lcuFixtureSanitizer';

describe('lcuFixtureSanitizer', () => {
  const sampleSummoner = {
    accountId: 99887766,
    summonerId: 11223344,
    puuid: 'real-puuid-secret-12345',
    gameName: 'MirkoReal',
    tagLine: 'LAS',
    displayName: 'MirkoReal',
  };

  const sampleMatchList = {
    games: {
      games: [
        {
          gameId: 1555000111,
          platformId: 'LA2',
          queueId: 420,
          mapId: 11,
          gameVersion: '16.24.642.1234',
          gameCreation: 1735500000000,
          gameDuration: 1620,
          participantIdentities: [
            {
              participantId: 1,
              player: {
                accountId: 99887766,
                summonerId: 11223344,
                summonerName: 'MirkoReal',
                gameName: 'MirkoReal',
                tagLine: 'LAS',
              },
            },
          ],
        },
      ],
    },
  };

  const sampleGameDetail = {
    gameId: 1555000111,
    platformId: 'LA2',
    queueId: 420,
    mapId: 11,
    gameVersion: '16.24.642.1234',
    gameDuration: 1620,
    participantIdentities: [
      {
        participantId: 1,
        player: {
          accountId: 99887766,
          summonerId: 11223344,
          summonerName: 'MirkoReal',
          gameName: 'MirkoReal',
          tagLine: 'LAS',
        },
      },
      {
        participantId: 2,
        player: {
          accountId: 55443322,
          summonerId: 66778899,
          summonerName: 'EnemyOne',
          riotIdGameName: 'EnemyOne',
          riotIdTagline: 'LA2',
        },
      },
    ],
    participants: [
      {
        participantId: 1,
        teamId: 100,
        championId: 141,
        timeline: { lane: 'JUNGLE', role: 'NONE' },
        stats: {
          win: true,
          neutralMinionsKilled: 148,
          perk0: 8021,
          perk0Var1: 1450,
          perk0Var2: 0,
          perk0Var3: 0,
        },
      },
    ],
  };

  const sampleTimeline = {
    frames: [
      {
        timestamp: 60000,
        participantFrames: {
          '1': {
            participantId: 1,
            jungleMinionsKilled: 4,
            position: { x: 3500, y: 7800 },
          },
        },
        events: [
          {
            type: 'SKILL_LEVEL_UP',
            timestamp: 15000,
            participantId: 1,
            skillSlot: 1,
          },
          {
            type: 'ITEM_PURCHASED',
            timestamp: 18000,
            participantId: 1,
            itemId: 1103,
          },
          {
            type: 'ITEM_UNDO',
            timestamp: 20000,
            participantId: 1,
            beforeId: 1103,
            afterId: 0,
          },
        ],
      },
    ],
  };

  it('deterministically anonymizes Riot IDs, puuids, summonerIds, accountIds and player names across payloads', () => {
    const state = {
      summonerIds: new Map<string, number>(),
      accountIds: new Map<string, number>(),
      puuids: new Map<string, string>(),
      names: new Map<string, string>(),
    };

    const cleanSummoner = sanitizeLcuPayload(sampleSummoner, state) as typeof sampleSummoner;
    const cleanGame = sanitizeLcuPayload(sampleGameDetail, state) as typeof sampleGameDetail;

    expect(cleanSummoner.gameName).not.toBe('MirkoReal');
    expect(cleanSummoner.tagLine).not.toBe('LAS');
    expect(cleanSummoner.puuid).not.toBe('real-puuid-secret-12345');
    expect(cleanSummoner.summonerId).not.toBe(11223344);
    expect(cleanSummoner.accountId).not.toBe(99887766);

    // Deterministic across payloads so player matching still works in sanitized fixtures
    expect(cleanGame.participantIdentities[0]?.player.summonerId).toBe(
      cleanSummoner.summonerId
    );
    expect(cleanGame.participantIdentities[0]?.player.accountId).toBe(
      cleanSummoner.accountId
    );
    expect(cleanGame.participantIdentities[1]?.player.summonerName).not.toBe('EnemyOne');
    expect(cleanGame.participantIdentities[1]?.player.riotIdGameName).not.toBe('EnemyOne');
    expect(cleanGame.participantIdentities[1]?.player.riotIdTagline).not.toBe('LA2');
  });

  it('reports games count, single-game warning, and real field presence table', () => {
    const report = inspectLcuFieldPresence({
      matchList: sampleMatchList,
      gameDetail: sampleGameDetail,
      timeline: sampleTimeline,
    });

    expect(report.gamesReturnedCount).toBe(1);
    expect(report.singleGameBugWarning).toBe(true);
    expect(report.fields.find((f) => f.field === 'perkNVar1..3')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'lane / role')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'jungleMinionsKilled')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'skillSlot')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'ITEM_PURCHASED')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'ITEM_UNDO')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'gameId')?.present).toBe(true);
    expect(report.fields.find((f) => f.field === 'platformId')?.present).toBe(true);

    const md = formatFieldPresenceMarkdown(report);
    expect(md).toContain('ADVERTENCIA');
    expect(md).toContain('perkNVar1..3');
    expect(md).toContain('ITEM_UNDO');
  });
});
