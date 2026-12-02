import fs from 'node:fs/promises';
import path from 'node:path';
import type { JungleMapNodesFile } from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { JungleMapNodesFileSchema } from '@/lib/schemas';

let cachedMapNodes: JungleMapNodesFile | null = null;

export async function loadJungleMapNodes(): Promise<JungleMapNodesFile> {
  if (cachedMapNodes) {
    return cachedMapNodes;
  }

  const filePath = path.join(resolveProjectDataDir(), 'jungle-map-nodes.json');
  const raw = await fs.readFile(filePath, 'utf-8');
  const parsed = JungleMapNodesFileSchema.parse(JSON.parse(raw));
  cachedMapNodes = parsed;
  return parsed;
}
