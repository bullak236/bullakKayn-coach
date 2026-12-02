import fs from 'node:fs/promises';
import path from 'node:path';
import type { EngineWeights } from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { EngineWeightsSchema } from '@/lib/schemas';

let cachedWeights: EngineWeights | null = null;

export async function loadEngineWeights(
  weightsPath?: string
): Promise<EngineWeights> {
  if (!weightsPath && cachedWeights) {
    return cachedWeights;
  }

  const targetPath =
    weightsPath ?? path.join(resolveProjectDataDir(), 'engine-weights.json');
  const raw = await fs.readFile(targetPath, 'utf-8');
  const parsed = EngineWeightsSchema.parse(JSON.parse(raw));

  if (!weightsPath) {
    cachedWeights = parsed;
  }

  return parsed;
}
