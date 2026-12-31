import path from 'node:path';
import { z } from 'zod';
import {
  MatchMissionRecordSchema,
  type MatchMissionRecord,
} from '@/engine/matchMissionEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';

const MissionsFileSchema = z.object({
  schemaVersion: z.literal(1),
  active: MatchMissionRecordSchema.nullable(),
  history: z.array(MatchMissionRecordSchema),
});
export type MissionsFile = z.infer<typeof MissionsFileSchema>;

function getMissionsPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'missions.json');
}

export function readMissionsFile(
  dataDir = resolveProjectDataDir()
): Promise<MissionsFile> {
  return readJsonSafe(getMissionsPath(dataDir), MissionsFileSchema, {
    schemaVersion: 1,
    active: null,
    history: [],
  });
}

export async function saveMissionsFile(
  file: MissionsFile,
  dataDir = resolveProjectDataDir()
): Promise<MissionsFile> {
  const parsed = MissionsFileSchema.parse({
    ...file,
    history: file.history.slice(0, 100),
  });
  await atomicWriteJson(getMissionsPath(dataDir), parsed);
  return parsed;
}

export async function startMission(
  draft: Omit<MatchMissionRecord, 'id' | 'createdAt'>,
  dataDir = resolveProjectDataDir()
): Promise<MissionsFile> {
  const current = await readMissionsFile(dataDir);
  const nextActive: MatchMissionRecord = {
    ...draft,
    id: `mis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  return saveMissionsFile({ ...current, active: nextActive }, dataDir);
}
