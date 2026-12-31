import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  KaynKnowledgeBaseFileSchema,
  mergeUserApprovals,
  type KaynKnowledgeEntry,
} from '@/engine/kaynKnowledgeBase';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';

const KnowledgeApprovalsSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(1),
  approvals: z.record(z.string(), z.boolean()),
});

function getApprovalsPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'knowledge-approvals.json');
}

export async function loadKaynKnowledgeBase(
  dataDir = resolveProjectDataDir()
): Promise<KaynKnowledgeEntry[]> {
  const filePath = path.join(dataDir, 'kayn-knowledge-base.json');
  const raw = JSON.parse(await fs.readFile(filePath, 'utf-8'));
  const parsed = KaynKnowledgeBaseFileSchema.parse(raw);
  const approvalsFile = await readJsonSafe(
    getApprovalsPath(dataDir),
    KnowledgeApprovalsSchema,
    { schemaVersion: 1, updatedAt: '', approvals: {} }
  );
  return mergeUserApprovals(parsed.entries, approvalsFile.approvals);
}

export async function setKaynKnowledgeApproval(
  entryId: string,
  approved: boolean,
  dataDir = resolveProjectDataDir()
): Promise<KaynKnowledgeEntry[]> {
  const approvalsPath = getApprovalsPath(dataDir);
  const current = await readJsonSafe(approvalsPath, KnowledgeApprovalsSchema, {
    schemaVersion: 1,
    updatedAt: '',
    approvals: {},
  });
  await atomicWriteJson(approvalsPath, {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    approvals: {
      ...current.approvals,
      [entryId]: approved,
    },
  });
  return loadKaynKnowledgeBase(dataDir);
}
