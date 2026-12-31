import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDiagnosisFromEvalCase,
  checkEvalRegression,
  EvalBaselineSchema,
  EvalSuiteFileSchema,
  runEvalSuite,
  scoreEvalTurn,
} from '@/engine/coachEvalHarness';
import { KaynKnowledgeBaseFileSchema } from '@/engine/kaynKnowledgeBase';

describe('coachEvalHarness (40-case regression gate)', () => {
  it('passes all 40 anonymized evaluation cases above the stored baseline with 100% zeroHallucination', async () => {
    const suiteRaw = JSON.parse(
      await fs.readFile(path.resolve('src/test-fixtures/eval/kayn-eval-suite-40.json'), 'utf-8')
    );
    const baselineRaw = JSON.parse(
      await fs.readFile(path.resolve('src/test-fixtures/eval/eval-baseline.json'), 'utf-8')
    );
    const kbRaw = JSON.parse(
      await fs.readFile(path.resolve('data/kayn-knowledge-base.json'), 'utf-8')
    );

    const suite = EvalSuiteFileSchema.parse(suiteRaw);
    const baseline = EvalBaselineSchema.parse(baselineRaw);
    const kb = KaynKnowledgeBaseFileSchema.parse(kbRaw);

    expect(suite.cases.length).toBeGreaterThanOrEqual(40);

    const summary = await runEvalSuite({
      cases: suite.cases,
      knowledgeEntries: kb.entries,
    });
    const gate = checkEvalRegression(summary, baseline);

    expect(gate.failures).toEqual([]);
    expect(gate.passed).toBe(true);
    expect(summary.zeroHallucination).toBe(100);
    expect(summary.evidenceAccuracy).toBe(100);
    expect(summary.brevity).toBe(100);
  });

  it('drops zeroHallucination to 0 when an assertion fabricates a metric value', async () => {
    const suiteRaw = JSON.parse(
      await fs.readFile(path.resolve('src/test-fixtures/eval/kayn-eval-suite-40.json'), 'utf-8')
    );
    const suite = EvalSuiteFileSchema.parse(suiteRaw);
    const evalCase = suite.cases[0]!;
    const diagnosis = buildDiagnosisFromEvalCase(evalCase);

    const score = scoreEvalTurn(
      evalCase,
      {
        source: 'GEMINI',
        verified: true,
        fallbackReason: null,
        answer: 'Tu mediana de muertes es 99.9.',
        citations: [],
        toolsUsed: [],
        assertions: [
          {
            claim: 'Tu mediana de muertes es 99.9.',
            metric: evalCase.groundTruth.expectedPrimaryMetric,
            value: 99.9,
            matchKey: null,
            knowledgeId: null,
            action: 'Reducí las muertes urgentemente en la próxima partida.',
            verified: true,
            knowledgeTitle: null,
            knowledgeVerifiedByUser: null,
          },
        ],
        knowledgeUsed: [],
        pipelineStages: { analystModel: 'fake', reviewerApplied: false, droppedByVerifier: 0 },
        suggestedRecommendation: null,
      },
      diagnosis,
      new Set()
    );

    expect(score.zeroHallucination).toBe(0);
    expect(score.evidenceAccuracy).toBe(0);
    expect(score.overallScore).toBeLessThan(70);
  });
});
