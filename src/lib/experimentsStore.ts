import path from 'node:path';
import { z } from 'zod';
import {
  CoachingExperimentSchema,
  type CoachingExperiment,
} from '@/engine/experimentsEngine';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';

function getExperimentsPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'experiments.json');
}

export function readExperiments(
  dataDir = resolveProjectDataDir()
): Promise<CoachingExperiment[]> {
  return readJsonSafe(
    getExperimentsPath(dataDir),
    z.array(CoachingExperimentSchema),
    []
  );
}

export async function saveExperiments(
  experiments: readonly CoachingExperiment[],
  dataDir = resolveProjectDataDir()
): Promise<CoachingExperiment[]> {
  const validated = z.array(CoachingExperimentSchema).parse(experiments);
  await atomicWriteJson(getExperimentsPath(dataDir), validated);
  return validated;
}

export async function addExperiment(
  input: Omit<CoachingExperiment, 'id' | 'startedAt'> & { startedAt?: string },
  dataDir = resolveProjectDataDir()
): Promise<CoachingExperiment[]> {
  const existing = await readExperiments(dataDir);
  const next: CoachingExperiment = {
    ...input,
    id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    startedAt: input.startedAt ?? new Date().toISOString(),
  };
  return saveExperiments([next, ...existing], dataDir);
}
