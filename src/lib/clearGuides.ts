import fs from 'node:fs/promises';
import path from 'node:path';
import type { KaynClearGuidesFile } from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { KaynClearGuidesFileSchema } from '@/lib/schemas';

let cachedClearGuides: KaynClearGuidesFile | null = null;

export async function loadKaynClearGuides(
  filePath?: string
): Promise<KaynClearGuidesFile> {
  if (!filePath && cachedClearGuides) {
    return cachedClearGuides;
  }

  const targetPath =
    filePath ?? path.join(resolveProjectDataDir(), 'kayn-clear-guides.json');
  const raw = await fs.readFile(targetPath, 'utf-8');
  const parsed = KaynClearGuidesFileSchema.parse(JSON.parse(raw));

  if (!filePath) {
    cachedClearGuides = parsed;
  }

  return parsed;
}
