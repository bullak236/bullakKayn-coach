import path from 'node:path';
import { z } from 'zod';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';
import { MapSideSchema } from '@/lib/schemas';

export const PracticeDiaryEntrySchema = z.object({
  id: z.string().min(1),
  date: z.string().min(4),
  route: z.string().min(1).max(120),
  mapSide: MapSideSchema,
  clearTimeSec: z.number().int().min(60).max(600),
  smiteChargesUsed: z.number().int().min(0).max(2),
  note: z.string().max(240).default(''),
});
export type PracticeDiaryEntry = z.infer<typeof PracticeDiaryEntrySchema>;

function getDiaryPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'practice-diary.json');
}

export function readPracticeEntries(
  dataDir = resolveProjectDataDir()
): Promise<PracticeDiaryEntry[]> {
  return readJsonSafe(
    getDiaryPath(dataDir),
    z.array(PracticeDiaryEntrySchema),
    []
  );
}

export async function savePracticeEntries(
  entries: readonly PracticeDiaryEntry[],
  dataDir = resolveProjectDataDir()
): Promise<PracticeDiaryEntry[]> {
  const validated = z.array(PracticeDiaryEntrySchema).parse(entries);
  await atomicWriteJson(getDiaryPath(dataDir), validated);
  return validated;
}

export async function addPracticeEntry(
  input: Omit<PracticeDiaryEntry, 'id'>,
  dataDir = resolveProjectDataDir()
): Promise<PracticeDiaryEntry[]> {
  const existing = await readPracticeEntries(dataDir);
  const next: PracticeDiaryEntry = {
    ...input,
    id: `pr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  };
  return savePracticeEntries([next, ...existing].slice(0, 100), dataDir);
}
