import {
  DEFAULT_PERSONAL_COACH_SETTINGS,
  atomicWriteJson,
  defaultPersonalCoachRepository,
  readJsonSafe,
} from '@/lib/personalCoachRepository';
import type {
  MatchupNoteEntry,
  NormalizedPersonalMatch,
  PersonalCoachBackupBundle,
  PersonalCoachSettings,
  PostGameReview,
  RoutinePlan,
} from '@/lib/personalCoachSchemas';
import type { IngestedMatchRecord } from '@/lib/personalMatchIngest';

export { DEFAULT_PERSONAL_COACH_SETTINGS, atomicWriteJson, readJsonSafe };

export function listPersonalMatches(
  dataDir?: string
): Promise<NormalizedPersonalMatch[]> {
  return defaultPersonalCoachRepository.listMatches(dataDir);
}

export function saveRawAndUpsertMatches(
  records: readonly IngestedMatchRecord[],
  dataDir?: string
): Promise<{ added: number; merged: number; total: number }> {
  return defaultPersonalCoachRepository.saveRawAndUpsertMatches(records, dataDir);
}

export function updateMatchPostGameReview(
  matchKey: string,
  reviewUpdate: Partial<PostGameReview>,
  dataDir?: string
): Promise<NormalizedPersonalMatch | null> {
  return defaultPersonalCoachRepository.updateMatchPostGameReview(
    matchKey,
    reviewUpdate,
    dataDir
  );
}

export function readPersonalCoachSettings(
  dataDir?: string
): Promise<PersonalCoachSettings> {
  return defaultPersonalCoachRepository.readSettings(dataDir);
}

export function writePersonalCoachSettings(
  settings: Partial<PersonalCoachSettings>,
  dataDir?: string
): Promise<PersonalCoachSettings> {
  return defaultPersonalCoachRepository.writeSettings(settings, dataDir);
}

export function readRoutinePlan(dataDir?: string): Promise<RoutinePlan | null> {
  return defaultPersonalCoachRepository.readRoutine(dataDir);
}

export function writeRoutinePlan(
  plan: RoutinePlan,
  dataDir?: string
): Promise<RoutinePlan> {
  return defaultPersonalCoachRepository.writeRoutine(plan, dataDir);
}

export function readMatchupNotes(
  dataDir?: string
): Promise<Record<string, MatchupNoteEntry>> {
  return defaultPersonalCoachRepository.readMatchupNotes(dataDir);
}

export function upsertMatchupNote(
  entry: Omit<MatchupNoteEntry, 'updatedAt'>,
  dataDir?: string
): Promise<Record<string, MatchupNoteEntry>> {
  return defaultPersonalCoachRepository.upsertMatchupNote(entry, dataDir);
}

export function exportPersonalCoachBackup(
  dataDir?: string
): Promise<PersonalCoachBackupBundle> {
  return defaultPersonalCoachRepository.exportBackup(dataDir);
}

export function importPersonalCoachBackup(
  rawBundle: unknown,
  dataDir?: string
): Promise<{ added: number; merged: number; total: number }> {
  return defaultPersonalCoachRepository.importBackup(rawBundle, dataDir);
}
