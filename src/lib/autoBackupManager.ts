import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { CoachingExperimentSchema } from '@/engine/experimentsEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { readExperiments, saveExperiments } from '@/lib/experimentsStore';
import { CoachMemoryFileSchema, readCoachMemory, saveCoachMemory } from '@/lib/coachMemoryStore';
import { atomicWriteJson } from '@/lib/personalCoachRepository';
import {
  MatchupNoteEntrySchema,
  NormalizedPersonalMatchSchema,
  PersonalCoachSettingsSchema,
  RankSnapshotSchema,
  RoutinePlanSchema,
} from '@/lib/personalCoachSchemas';
import {
  exportPersonalCoachBackup,
  importPersonalCoachBackup,
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';
import { PracticeDiaryEntrySchema, readPracticeEntries, savePracticeEntries } from '@/lib/practiceDiaryStore';
import { readRankSnapshots } from '@/lib/rankTracker';
import { defaultPersonalCoachRepository } from '@/lib/personalCoachRepository';

export const FullAutoBackupSchema = z.object({
  schemaVersion: z.literal(2),
  exportedAt: z.string().min(1),
  matches: z.array(NormalizedPersonalMatchSchema),
  routine: RoutinePlanSchema.nullable(),
  matchupNotes: z.record(z.string(), MatchupNoteEntrySchema),
  settings: PersonalCoachSettingsSchema.nullable(),
  rankSnapshots: z.array(RankSnapshotSchema).default([]),
  experiments: z.array(CoachingExperimentSchema).default([]),
  practiceDiary: z.array(PracticeDiaryEntrySchema).default([]),
  coachMemory: CoachMemoryFileSchema.nullable().default(null),
});

export type FullAutoBackupBundle = z.infer<typeof FullAutoBackupSchema>;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_LAST_BACKUPS = 7;

export async function createAutomaticBackup(options: {
  dataDir?: string;
  force?: boolean;
} = {}): Promise<{ created: boolean; backupPath: string | null }> {
  const dataDir = options.dataDir ?? resolveProjectDataDir();
  const settings = await readPersonalCoachSettings(dataDir);
  if (!options.force && settings.lastBackupAt) {
    const elapsed = Date.now() - Date.parse(settings.lastBackupAt);
    if (Number.isFinite(elapsed) && elapsed < ONE_DAY_MS) {
      return { created: false, backupPath: null };
    }
  }

  const [base, rankSnapshots, experiments, practiceDiary, coachMemory] =
    await Promise.all([
      exportPersonalCoachBackup(dataDir),
      readRankSnapshots(dataDir),
      readExperiments(dataDir),
      readPracticeEntries(dataDir),
      readCoachMemory(dataDir),
    ]);

  const nowIso = new Date().toISOString();
  const dayKey = nowIso.slice(0, 10);
  const backupsDir = path.join(dataDir, 'personal-coach', 'backups');
  await fs.mkdir(backupsDir, { recursive: true });
  const backupPath = path.join(backupsDir, `backup-${dayKey}.json`);

  const bundle: FullAutoBackupBundle = FullAutoBackupSchema.parse({
    schemaVersion: 2,
    exportedAt: nowIso,
    matches: base.matches,
    routine: base.routine,
    matchupNotes: base.matchupNotes,
    settings: base.settings,
    rankSnapshots,
    experiments,
    practiceDiary,
    coachMemory,
  });

  await atomicWriteJson(backupPath, bundle);
  await writePersonalCoachSettings({ lastBackupAt: nowIso }, dataDir);

  // Retain only last 7 backup files
  const files = (await fs.readdir(backupsDir))
    .filter((f) => f.startsWith('backup-') && f.endsWith('.json'))
    .sort()
    .reverse();
  for (const oldFile of files.slice(KEEP_LAST_BACKUPS)) {
    await fs.unlink(path.join(backupsDir, oldFile)).catch(() => undefined);
  }

  return { created: true, backupPath };
}

export async function restoreFromBackupFile(
  backupFilePath: string,
  dataDir = resolveProjectDataDir()
): Promise<{
  matchesRestored: number;
  experimentsRestored: number;
  practiceEntriesRestored: number;
}> {
  const raw = JSON.parse(await fs.readFile(backupFilePath, 'utf-8'));
  const bundle = FullAutoBackupSchema.parse(raw);

  const baseResult = await importPersonalCoachBackup(
    {
      schemaVersion: 1,
      exportedAt: bundle.exportedAt,
      matches: bundle.matches,
      routine: bundle.routine,
      matchupNotes: bundle.matchupNotes,
      settings: bundle.settings,
    },
    dataDir
  );

  if (bundle.rankSnapshots.length > 0) {
    await defaultPersonalCoachRepository.appendRankSnapshots(
      bundle.rankSnapshots,
      dataDir
    );
  }
  await saveExperiments(bundle.experiments, dataDir);
  await savePracticeEntries(bundle.practiceDiary, dataDir);
  if (bundle.coachMemory) {
    await saveCoachMemory(bundle.coachMemory, dataDir);
  }

  return {
    matchesRestored: baseResult.total,
    experimentsRestored: bundle.experiments.length,
    practiceEntriesRestored: bundle.practiceDiary.length,
  };
}
