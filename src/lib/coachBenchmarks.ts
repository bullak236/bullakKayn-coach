import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveProjectDataDir } from '@/lib/dataDir';
import {
  CoachBenchmarksFileSchema,
  type CoachBenchmarksFile,
} from '@/lib/personalCoachSchemas';

export async function loadCoachBenchmarks(
  dataDir = resolveProjectDataDir()
): Promise<CoachBenchmarksFile> {
  const overridePath = path.join(dataDir, 'personal-coach', 'benchmarks.override.json');
  try {
    const rawOverride = await fs.readFile(overridePath, 'utf-8');
    return CoachBenchmarksFileSchema.parse(JSON.parse(rawOverride));
  } catch {
    // Fallback to repo default benchmarks
  }

  const defaultRaw = await fs.readFile(
    path.join(dataDir, 'coach-benchmarks.json'),
    'utf-8'
  );
  return CoachBenchmarksFileSchema.parse(JSON.parse(defaultRaw));
}

export async function saveCoachBenchmarksOverride(
  benchmarks: CoachBenchmarksFile,
  dataDir = resolveProjectDataDir()
): Promise<CoachBenchmarksFile> {
  const validated = CoachBenchmarksFileSchema.parse(benchmarks);
  const overridePath = path.join(dataDir, 'personal-coach', 'benchmarks.override.json');
  await fs.mkdir(path.dirname(overridePath), { recursive: true });
  const tmpPath = `${overridePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(validated, null, 2), 'utf-8');
  await fs.rename(tmpPath, overridePath);
  return validated;
}
