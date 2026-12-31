import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyCorpusKaynForm,
  dequantizeFeatureVectorUint8,
  extractKeyEvents,
  extractMinuteFrameFeatures,
  extractPreDraftFeatures,
  FEATURE_SCHEMA_CHECKSUM,
  FEATURE_SCHEMA_DESCRIPTOR,
  FEATURE_SCHEMA_VERSION,
  isCleanSoloqMatch,
  PRE_DRAFT_FEATURE_NAMES,
  quantizeFeatureVectorUint8,
  roundTimestampToUtcDay,
  type RawMatchInfoForCorpus,
} from '@/engine/corpusFeatures';

function makeCleanMatchInfo(
  overrides: Partial<RawMatchInfoForCorpus> = {}
): RawMatchInfoForCorpus {
  return {
    queueId: 420,
    mapId: 11,
    gameDuration: 1800,
    gameCreation: Date.parse('2026-12-30T15:30:45.123Z'),
    gameVersion: '16.24.846.9498',
    platformId: 'LA2',
    participants: [
      {
        participantId: 2,
        championId: 141,
        teamId: 100,
        teamPosition: 'JUNGLE',
        timePlayed: 1800,
        totalMinionsKilled: 20,
        neutralMinionsKilled: 160,
        totalDamageDealtToChampions: 22000,
        championTransform: 1,
        item0: 6699,
        item1: 6692,
      },
      {
        participantId: 7,
        championId: 64,
        teamId: 200,
        teamPosition: 'JUNGLE',
        timePlayed: 1800,
        totalMinionsKilled: 18,
        neutralMinionsKilled: 150,
        totalDamageDealtToChampions: 19000,
      },
    ],
    ...overrides,
  };
}

describe('corpusFeatures (shared schema v1)', () => {
  it('locks FEATURE_SCHEMA_VERSION and canonical SHA-256 checksum matching node:crypto', () => {
    expect(FEATURE_SCHEMA_VERSION).toBe(1);
    const computed = createHash('sha256')
      .update(JSON.stringify(FEATURE_SCHEMA_DESCRIPTOR))
      .digest('hex');
    expect(FEATURE_SCHEMA_CHECKSUM).toBe(computed);
  });

  it('excludes kaynForm and championTransform from pre-draft features (strictly causal)', () => {
    const names: readonly string[] = PRE_DRAFT_FEATURE_NAMES;
    expect(names).not.toContain('kaynForm');
    expect(names).not.toContain('championTransform');

    const feats = extractPreDraftFeatures({
      mapSide: 'BLUE_SIDE',
      stratum: 'MASTER_PLUS',
      enemyJgId: 64,
      enemyChampionIds: [122, 64, 61, 222, 117],
      allyChampionIds: [54, 157, 81, 412],
      isRangedChampion: (id) => [61, 222, 117, 81].includes(id),
    });
    expect(feats).toEqual({
      isBlueSide: 1,
      isMasterPlus: 1,
      enemyJgId: 64,
      enemyRangedCount: 3,
      enemyMeleeCount: 2,
      allyRangedCount: 1,
      allyMeleeCount: 3,
    });
  });

  it('validates clean SoloQ matches and rejects remakes, ARAM, early surrender and AFKs', () => {
    expect(isCleanSoloqMatch(makeCleanMatchInfo()).ok).toBe(true);
    expect(isCleanSoloqMatch(makeCleanMatchInfo({ queueId: 450 })).reason).toBe(
      'WRONG_QUEUE_OR_MAP'
    );
    expect(isCleanSoloqMatch(makeCleanMatchInfo({ gameDuration: 600 })).reason).toBe(
      'REMAKE_OR_SHORT'
    );
    expect(
      isCleanSoloqMatch(
        makeCleanMatchInfo({
          participants: [
            { championId: 141, teamId: 100, teamPosition: 'JUNGLE', gameEndedInEarlySurrender: true, timePlayed: 1800, totalMinionsKilled: 100, totalDamageDealtToChampions: 10000 },
            { championId: 64, teamId: 200, teamPosition: 'JUNGLE', timePlayed: 1800, totalMinionsKilled: 100, totalDamageDealtToChampions: 10000 },
          ],
        })
      ).reason
    ).toBe('EARLY_SURRENDER');
    expect(
      isCleanSoloqMatch(
        makeCleanMatchInfo({
          participants: [
            { championId: 141, teamId: 100, teamPosition: 'JUNGLE', timePlayed: 1800, totalMinionsKilled: 100, totalDamageDealtToChampions: 10000 },
            { championId: 64, teamId: 200, teamPosition: 'JUNGLE', timePlayed: 400, totalMinionsKilled: 0, totalDamageDealtToChampions: 0 },
          ],
        })
      ).reason
    ).toBe('AFK_DETECTED');
  });

  it('matches golden-features.json byte-for-byte on causal minute frames and cancels ITEM_UNDO', async () => {
    const golden = JSON.parse(
      await fs.readFile(
        path.resolve('src/test-fixtures/corpus/golden-features.json'),
        'utf-8'
      )
    );
    expect(golden.checksum).toBe(FEATURE_SCHEMA_CHECKSUM);

    const actual = extractMinuteFrameFeatures({
      frames: golden.input.frames,
      kaynParticipantId: golden.input.kaynParticipantId,
      enemyJgParticipantId: golden.input.enemyJgParticipantId,
      kaynTeamId: golden.input.kaynTeamId,
      stratum: golden.input.stratum,
      completedItemIds: new Set(golden.input.completedItemIds),
    });

    expect(actual).toEqual(golden.expectedMinuteFrames);
  });

  it('rounds timestamps to UTC day, classifies descriptive Kayn form and extracts key events', async () => {
    expect(roundTimestampToUtcDay(Date.parse('2026-12-31T23:59:59.000Z'))).toBe(
      '2026-12-31'
    );
    expect(
      classifyCorpusKaynForm(
        { championTransform: 1, item0: 6699, item1: 6692 },
        new Set([6699, 6692])
      )
    ).toBe('PURPLE');
    expect(
      classifyCorpusKaynForm(
        { championTransform: 2, item0: 6699 },
        new Set([6699])
      )
    ).toBe('BLUE');

    const golden = JSON.parse(
      await fs.readFile(
        path.resolve('src/test-fixtures/corpus/golden-features.json'),
        'utf-8'
      )
    );
    const events = extractKeyEvents({
      frames: golden.input.frames,
      kaynParticipantId: golden.input.kaynParticipantId,
      kaynTeamId: golden.input.kaynTeamId,
    });
    expect(events).toHaveLength(2);
    expect(events[1]?.eventType).toBe('DEATH');
    // Strictly causal: death at 595s (min 9) uses latest prior frame (min 4 -> 1000 gold, not min 10)
    expect(events[1]?.currentGoldBefore).toBe(1000);
  });

  it('quantizes and dequantizes uint8 feature vectors within bounded error', () => {
    const mins = [-5000, -5000, 0];
    const maxs = [5000, 5000, 100];
    const vec = [1250, -2500, 50];
    const bytes = quantizeFeatureVectorUint8(vec, mins, maxs);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(3);

    const restored = dequantizeFeatureVectorUint8(bytes, mins, maxs);
    for (let i = 0; i < vec.length; i++) {
      expect(Math.abs(restored[i]! - vec[i]!)).toBeLessThanOrEqual(
        (maxs[i]! - mins[i]!) / 255 + 1e-6
      );
    }
  });
});
