import { describe, expect, it } from 'vitest';
import {
  createLcuSanitizerState,
  formatFieldPresenceMarkdown,
  inspectLcuFieldPresence,
  sanitizeLcuPayload,
} from '@/lib/lcuFixtureSanitizer';

describe('lcuFixtureSanitizer', () => {
  const sampleSummoner = {
    accountId: 99887766,
    currentAccountId: 99887766,
    originalAccountId: 99887766,
    encryptedAccountId: 'enc-acc-1',
    summonerId: 11223344,
    encryptedSummonerId: 'enc-sum-1',
    puuid: 'real-puuid-secret-12345',
    currentPuuid: 'real-puuid-secret-12345',
    gameName: 'MirkoReal',
    tagLine: 'LAS',
    displayName: 'MirkoReal',
    internalName: 'mirkoreal',
    riotId: 'MirkoReal#LAS',
    profileUri: '/lol-match-history/v1/products/lol/real-puuid-secret-12345/matches',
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
                currentAccountId: 99887766,
                summonerId: 11223344,
                summonerName: 'MirkoReal',
                gameName: 'MirkoReal',
                tagLine: 'LAS',
                matchHistoryUri: '/v1/stats/player_history/LA2/99887766',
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
          currentAccountId: 99887766,
          summonerId: 11223344,
          summonerName: 'MirkoReal',
          gameName: 'MirkoReal',
          tagLine: 'LAS',
          matchHistoryUri: '/v1/stats/player_history/LA2/99887766',
        },
      },
      {
        participantId: 2,
        player: {
          accountId: 55443322,
          currentAccountId: 55443322,
          summonerId: 66778899,
          puuid: 'other-puuid-999',
          summonerName: 'EnemyOne',
          riotIdGameName: 'EnemyOne',
          riotIdTagline: 'LAS',
          matchHistoryUri: '/v1/stats/player_history/LA2/55443322',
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

  it('deterministically anonymizes all IDs, names, tags, currentAccountId, matchHistoryUri and URLs with zero leakage', () => {
    const state = createLcuSanitizerState();

    const cleanSummoner = sanitizeLcuPayload(sampleSummoner, state) as typeof sampleSummoner;
    const cleanMatchList = sanitizeLcuPayload(sampleMatchList, state) as typeof sampleMatchList;
    const cleanGame = sanitizeLcuPayload(sampleGameDetail, state) as typeof sampleGameDetail;
    const cleanTimeline = sanitizeLcuPayload(sampleTimeline, state) as typeof sampleTimeline;

    // Deterministic cross-field and cross-payload linking
    expect(cleanSummoner.accountId).toBe(cleanSummoner.currentAccountId);
    expect(cleanSummoner.accountId).toBe(cleanSummoner.originalAccountId);
    expect(cleanSummoner.accountId).toBe(900001);
    expect(cleanGame.participantIdentities[0]?.player.summonerId).toBe(
      cleanSummoner.summonerId
    );
    expect(cleanGame.participantIdentities[0]?.player.accountId).toBe(
      cleanSummoner.accountId
    );
    expect(cleanGame.participantIdentities[0]?.player.currentAccountId).toBe(
      cleanSummoner.accountId
    );
    expect(cleanGame.participantIdentities[0]?.player.matchHistoryUri).toBe(
      `/v1/stats/player_history/LA2/${cleanSummoner.accountId}`
    );
    expect(cleanMatchList.games.games[0]?.participantIdentities[0]?.player.matchHistoryUri).toBe(
      `/v1/stats/player_history/LA2/${cleanSummoner.accountId}`
    );
    expect(cleanSummoner.riotId).toBe(`${cleanSummoner.gameName}#ANON`);
    expect(cleanSummoner.profileUri).toBe(
      `/lol-match-history/v1/products/lol/${cleanSummoner.puuid}/matches`
    );

    // Exhaustive zero-leak check across the full serialized output of all 4 payloads
    const serialized = JSON.stringify({
      cleanSummoner,
      cleanMatchList,
      cleanGame,
      cleanTimeline,
    });

    const forbiddenValues = [
      '99887766',
      '55443322',
      '11223344',
      '66778899',
      'real-puuid-secret-12345',
      'other-puuid-999',
      'enc-acc-1',
      'enc-sum-1',
      'MirkoReal',
      'mirkoreal',
      'EnemyOne',
      'LAS',
    ];

    for (const secret of forbiddenValues) {
      expect(
        serialized,
        `Original PII value "${secret}" leaked in sanitized output`
      ).not.toContain(secret);
    }

    // Tag fields must never retain LA2
    expect(cleanGame.participantIdentities[1]?.player.riotIdTagline).toBe('ANON');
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
