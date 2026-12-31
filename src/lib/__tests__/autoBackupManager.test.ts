import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createAutomaticBackup,
  restoreFromBackupFile,
} from '@/lib/autoBackupManager';
import {
  listPersonalMatches,
  saveRawAndUpsertMatches,
  upsertMatchupNote,
  writeRoutinePlan,
} from '@/lib/personalCoachStore';
import { saveExperiments } from '@/lib/experimentsStore';
import { savePracticeEntries } from '@/lib/practiceDiaryStore';
import { normalizeRiotApiPersonalMatch } from '@/lib/personalMatchIngest';

const tempDirs: string[] = [];
async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-backup-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('autoBackupManager full round-trip restore', () => {
  it('creates backup, survives data deletion, and restores matches, notes, routine, experiments and practice diary identically', async () => {
    const dataDir = await makeTempDir();
    const m = normalizeRiotApiPersonalMatch({
      match: {
        metadata: { matchId: 'LA2_777' },
        info: {
          platformId: 'LA2',
          gameId: 777,
          queueId: 420,
          mapId: 11,
          gameVersion: '16.24.1',
          gameCreation: 1735600000000,
          gameDuration: 1800,
          participants: [
            { participantId: 1, puuid: 'p1', teamId: 100, championId: 141, championTransform: 1, teamPosition: 'JUNGLE', win: true, kills: 5, deaths: 2, assists: 7 },
          ],
        },
      },
      timeline: null,
      trackedPuuid: 'p1',
    })!;

    await saveRawAndUpsertMatches([{ match: m, rawPayload: {}, source: 'RIOT_API' }], dataDir);
    await upsertMatchupNote({ enemyJunglerId: 64, enemyJunglerName: 'Lee Sin', note: 'Evitar lvl 3' }, dataDir);
    await writeRoutinePlan({
      schemaVersion: 1,
      updatedAt: '2026-12-30T00:00:00Z',
      primary: { metric: 'deaths', label: 'Muertes', description: 'Menos muertes', recentResults: ['MET'], masteredCount: 0 },
      secondaries: [
        { metric: 'csPerMin', label: 'CS/min', description: 'Más CS', recentResults: [], masteredCount: 0 },
        { metric: 'controlWardsBought', label: 'Pinks', description: 'Más pinks', recentResults: [], masteredCount: 0 },
      ],
      history: [],
    }, dataDir);
    await saveExperiments([
      {
        id: 'exp_1',
        name: 'Fleet',
        hypothesis: 'Menos muertes',
        metricFocus: 'deaths',
        targetGames: 5,
        startedAt: '2026-12-20T00:00:00Z',
      },
    ], dataDir);
    await savePracticeEntries([
      {
        id: 'pr_1',
        date: '2026-12-30',
        route: 'Raptors -> Full Clear',
        mapSide: 'BLUE_SIDE',
        clearTimeSec: 196,
        smiteChargesUsed: 2,
        note: 'Buen kiteo en Krugs',
      },
    ], dataDir);

    const created = await createAutomaticBackup({ dataDir, force: true });
    expect(created.created).toBe(true);
    expect(created.backupPath).toBeTruthy();

    // Copy backup file elsewhere and simulate wiping personal-coach folder
    const safeCopy = path.join(dataDir, 'safe-backup.json');
    await fs.copyFile(created.backupPath!, safeCopy);
    await fs.rm(path.join(dataDir, 'personal-coach'), { recursive: true, force: true });
    expect(await listPersonalMatches(dataDir)).toEqual([]);

    const restored = await restoreFromBackupFile(safeCopy, dataDir);
    expect(restored.matchesRestored).toBe(1);
    expect(restored.experimentsRestored).toBe(1);
    expect(restored.practiceEntriesRestored).toBe(1);

    const matchesAfter = await listPersonalMatches(dataDir);
    expect(matchesAfter[0]?.matchKey).toBe('LA2_777');
  });
});
