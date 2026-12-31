import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KaynKnowledgeBaseFileSchema,
  mergeUserApprovals,
  retrieveRelevantKnowledge,
} from '@/engine/kaynKnowledgeBase';

describe('kaynKnowledgeBase', () => {
  it('validates the versioned data/kayn-knowledge-base.json file with unverified defaults', async () => {
    const raw = JSON.parse(
      await fs.readFile(path.resolve('data/kayn-knowledge-base.json'), 'utf-8')
    );
    const parsed = KaynKnowledgeBaseFileSchema.parse(raw);

    expect(parsed.entries.length).toBeGreaterThanOrEqual(28);
    const ids = new Set<string>();
    for (const entry of parsed.entries) {
      expect(ids.has(entry.id), `Duplicate id: ${entry.id}`).toBe(false);
      ids.add(entry.id);
      expect(entry.patch).toMatch(/^\d+\.\d+/);
      expect(entry.source.length).toBeGreaterThan(3);
      expect(entry.verifiedByUser).toBe(false);
      expect(entry.summary.length).toBeGreaterThan(15);
      expect(entry.summary.length).toBeLessThanOrEqual(240);
      expect(entry.actionableRule.length).toBeGreaterThan(10);
    }

    const matchupIds = parsed.entries
      .filter((e) => e.category === 'MATCHUP')
      .flatMap((e) => e.conditions.enemyJunglerIds ?? []);
    expect(matchupIds).toContain(64); // Lee Sin
    expect(matchupIds).toContain(234); // Viego
    expect(matchupIds).toContain(107); // Rengar
    expect(matchupIds).toContain(113); // Sejuani
  });

  it('retrieves only entries matching enemy jungler matchup and excludes unrelated junglers', async () => {
    const raw = JSON.parse(
      await fs.readFile(path.resolve('data/kayn-knowledge-base.json'), 'utf-8')
    );
    const parsed = KaynKnowledgeBaseFileSchema.parse(raw);

    const hits = retrieveRelevantKnowledge(
      parsed.entries,
      {
        enemyJunglerId: 64,
        mode: 'PRE_MATCH_MATCHUP',
      },
      4
    );

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((e) => e.conditions.enemyJunglerIds?.includes(64))).toBe(true);
    expect(
      hits.some(
        (e) =>
          e.category === 'MATCHUP' &&
          !(e.conditions.enemyJunglerIds ?? []).includes(64)
      )
    ).toBe(false);
  });

  it('prioritizes user-approved entries and retrieves form + metric relevant entries', async () => {
    const raw = JSON.parse(
      await fs.readFile(path.resolve('data/kayn-knowledge-base.json'), 'utf-8')
    );
    const parsed = KaynKnowledgeBaseFileSchema.parse(raw);

    const targetObjEntry = parsed.entries.find((e) =>
      e.conditions.metrics?.includes('deathsPreObjective')
    )!;
    const merged = mergeUserApprovals(parsed.entries, {
      [targetObjEntry.id]: true,
    });

    const hits = retrieveRelevantKnowledge(
      merged,
      {
        form: 'PURPLE',
        metrics: ['deathsPreObjective'],
        mode: 'WEEKLY_REVIEW',
      },
      4
    );

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(4);
    expect(hits[0]?.id).toBe(targetObjEntry.id);
    expect(hits[0]?.verifiedByUser).toBe(true);
  });
});
