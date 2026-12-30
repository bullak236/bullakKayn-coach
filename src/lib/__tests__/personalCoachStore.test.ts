import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  exportPersonalCoachBackup,
  importPersonalCoachBackup,
  listPersonalMatches,
  saveRawAndUpsertMatches,
} from '@/lib/personalCoachStore';
import { normalizeLcuPersonalMatch } from '@/lib/personalMatchIngest';

describe('personalCoachStore (atomic storage, dedup, backup)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-personal-store-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('syncing the same match twice produces zero duplicates and persists raw JSON', async () => {
    const rawDetail = {
      gameId: 777111222,
      platformId: 'LA2',
      queueId: 420,
      mapId: 11,
      gameVersion: '16.24.642.1234',
      gameCreation: 1735500000000,
      gameDuration: 1500,
      participantIdentities: [
        { participantId: 1, player: { summonerId: 100 } },
      ],
      participants: [
        {
          participantId: 1,
          teamId: 100,
          championId: 141,
          stats: { win: true, kills: 5, deaths: 1, assists: 5 },
        },
      ],
    };

    const match = normalizeLcuPersonalMatch({
      gameDetail: rawDetail,
      timeline: null,
      localSummonerId: 100,
    })!;

    await saveRawAndUpsertMatches(
      [{ match, rawPayload: rawDetail, source: 'LCU' }],
      tempDir
    );
    await saveRawAndUpsertMatches(
      [{ match, rawPayload: rawDetail, source: 'LCU' }],
      tempDir
    );

    const all = await listPersonalMatches(tempDir);
    expect(all).toHaveLength(1);
    expect(all[0]?.matchKey).toBe('LA2_777111222');

    const rawFile = path.join(tempDir, 'personal-coach', 'raw', 'LA2_777111222.LCU.json');
    const rawExists = await fs.stat(rawFile).then(() => true, () => false);
    expect(rawExists).toBe(true);
  });

  it('exports and imports backup JSON cleanly without duplicating existing matches', async () => {
    const rawDetail = {
      gameId: 888333444,
      platformId: 'LA2',
      queueId: 420,
      mapId: 11,
      gameVersion: '16.24.642.1234',
      gameCreation: 1735500000000,
      gameDuration: 1560,
      participantIdentities: [
        { participantId: 1, player: { summonerId: 100 } },
      ],
      participants: [
        {
          participantId: 1,
          teamId: 200,
          championId: 141,
          stats: { win: false, kills: 4, deaths: 4, assists: 2 },
        },
      ],
    };
    const match = normalizeLcuPersonalMatch({
      gameDetail: rawDetail,
      timeline: null,
      localSummonerId: 100,
    })!;

    await saveRawAndUpsertMatches(
      [{ match, rawPayload: rawDetail, source: 'LCU' }],
      tempDir
    );

    const backup = await exportPersonalCoachBackup(tempDir);
    expect(backup.matches).toHaveLength(1);

    // Import into a brand new directory
    const tempDir2 = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-personal-import-'));
    try {
      const result1 = await importPersonalCoachBackup(backup, tempDir2);
      expect(result1.added).toBe(1);
      expect(result1.merged).toBe(0);

      // Re-importing same backup merges without duplicating
      const result2 = await importPersonalCoachBackup(backup, tempDir2);
      expect(result2.added).toBe(0);
      expect(result2.total).toBe(1);
    } finally {
      await fs.rm(tempDir2, { recursive: true, force: true });
    }
  });
});
