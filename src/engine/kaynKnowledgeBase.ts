import { z } from 'zod';
import { KaynFormSchema } from '@/lib/schemas';

export const KnowledgeCategorySchema = z.enum([
  'MATCHUP',
  'FORM',
  'CLEAR_ROUTE',
  'OBJECTIVES',
  'TEAMFIGHT',
  'COMMON_MISTAKE',
]);
export type KnowledgeCategory = z.infer<typeof KnowledgeCategorySchema>;

export const KnowledgeConfidenceSchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);
export type KnowledgeConfidence = z.infer<typeof KnowledgeConfidenceSchema>;

export const KaynKnowledgeEntrySchema = z.object({
  id: z.string().min(3),
  category: KnowledgeCategorySchema,
  title: z.string().min(3),
  patch: z.string().min(1),
  source: z.string().min(3),
  confidence: KnowledgeConfidenceSchema,
  verifiedByUser: z.boolean().default(false),
  conditions: z.object({
    forms: z.array(KaynFormSchema).optional(),
    enemyJunglerIds: z.array(z.number().int().positive()).optional(),
    phases: z.array(z.enum(['EARLY', 'MID', 'LATE'])).optional(),
    metrics: z.array(z.string()).optional(),
  }),
  summary: z.string().min(10).max(260),
  actionableRule: z.string().min(10).max(260),
});
export type KaynKnowledgeEntry = z.infer<typeof KaynKnowledgeEntrySchema>;

export const KaynKnowledgeBaseFileSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(1),
  entries: z.array(KaynKnowledgeEntrySchema).min(1),
});
export type KaynKnowledgeBaseFile = z.infer<typeof KaynKnowledgeBaseFileSchema>;

export interface KnowledgeRetrievalContext {
  form?: 'BLUE' | 'RED' | 'PURPLE' | null;
  enemyJunglerId?: number | null;
  phases?: ReadonlyArray<'EARLY' | 'MID' | 'LATE'>;
  metrics?: ReadonlyArray<string>;
  mode?: 'POST_MATCH' | 'PRE_MATCH_MATCHUP' | 'WEEKLY_REVIEW' | 'FREE_QUESTION';
}

/**
 * Merges local user approvals (stored outside Git) over versioned defaults.
 */
export function mergeUserApprovals(
  entries: readonly KaynKnowledgeEntry[],
  approvals: Readonly<Record<string, boolean>>
): KaynKnowledgeEntry[] {
  return entries.map((entry) => ({
    ...entry,
    verifiedByUser:
      Object.prototype.hasOwnProperty.call(approvals, entry.id)
        ? Boolean(approvals[entry.id])
        : entry.verifiedByUser,
  }));
}

/**
 * Pure retriever returning ONLY entries relevant to the current matchup, form,
 * metric or coaching mode — prioritizing user-approved entries.
 */
export function retrieveRelevantKnowledge(
  entries: readonly KaynKnowledgeEntry[],
  context: KnowledgeRetrievalContext,
  limit = 4
): KaynKnowledgeEntry[] {
  const scored: Array<{ entry: KaynKnowledgeEntry; score: number }> = [];
  const metricSet = new Set(context.metrics ?? []);
  const phaseSet = new Set(context.phases ?? []);

  for (const entry of entries) {
    let score = 0;

    // Never leak unrelated matchup entries when querying a specific jungler (or without one)
    if (entry.category === 'MATCHUP') {
      if (
        context.enemyJunglerId &&
        entry.conditions.enemyJunglerIds?.includes(context.enemyJunglerId)
      ) {
        score += 100;
      } else {
        continue;
      }
    }

    if (context.form && entry.conditions.forms?.includes(context.form)) {
      score += 30;
    }

    if (entry.conditions.metrics?.some((m) => metricSet.has(m))) {
      score += 40;
    }

    if (entry.conditions.phases?.some((p) => phaseSet.has(p))) {
      score += 10;
    }

    if (context.mode === 'POST_MATCH' && entry.category === 'COMMON_MISTAKE') {
      score += 12;
    }
    if (
      context.mode === 'PRE_MATCH_MATCHUP' &&
      (entry.category === 'CLEAR_ROUTE' || entry.category === 'OBJECTIVES')
    ) {
      score += 8;
    }
    if (
      context.mode === 'WEEKLY_REVIEW' &&
      (entry.category === 'OBJECTIVES' || entry.category === 'COMMON_MISTAKE')
    ) {
      score += 10;
    }

    if (score <= 0) continue;

    if (entry.verifiedByUser) score += 25;
    if (entry.confidence === 'HIGH') score += 5;
    else if (entry.confidence === 'MEDIUM') score += 2;

    scored.push({ entry, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit))
    .map((s) => s.entry);
}
