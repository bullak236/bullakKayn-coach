import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { resolveProjectDataDir } from '@/lib/dataDir';

export const RunePlaybookNumberSchema = z.object({
  value: z.string().min(1),
  unit: z.string().min(1),
  source: z.string().min(1),
  verifiedPatch: z.string().min(1),
});

export const RunePlaybookEntrySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['KEYSTONE', 'MINOR', 'SHARD']),
  nameEs: z.string().min(1),
  verifiedPatch: z.string().min(1),
  appliesTo: z.array(z.string().min(1)).min(1),
  whyThisRune: z.string().min(1),
  howItActivates: z.string().min(1),
  howToExploit: z.string().min(1),
  commonMistakes: z.string().min(1),
  numbers: z.record(z.string(), RunePlaybookNumberSchema),
  trackedVars: z.array(
    z.object({
      varKey: z.string().min(1),
      meaning: z.string().min(1),
      verifiedFromRealMatch: z.boolean(),
    })
  ),
});

export const RunePlaybooksFileSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z.array(RunePlaybookEntrySchema).min(1),
});

export type RunePlaybookEntry = z.infer<typeof RunePlaybookEntrySchema>;
export type RunePlaybooksFile = z.infer<typeof RunePlaybooksFileSchema>;

let cachedPlaybooks: RunePlaybooksFile | null = null;

export async function loadRunePlaybooks(
  dataDir = resolveProjectDataDir()
): Promise<RunePlaybooksFile> {
  if (cachedPlaybooks && dataDir === resolveProjectDataDir()) {
    return cachedPlaybooks;
  }
  const raw = await fs.readFile(
    path.join(dataDir, 'rune-playbooks.json'),
    'utf-8'
  );
  const parsed = RunePlaybooksFileSchema.parse(JSON.parse(raw));
  if (dataDir === resolveProjectDataDir()) {
    cachedPlaybooks = parsed;
  }
  return parsed;
}
