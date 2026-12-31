import fs from 'node:fs/promises';
import path from 'node:path';
import {
  checkEvalRegression,
  EvalBaselineSchema,
  EvalSuiteFileSchema,
  runEvalSuite,
} from '@/engine/coachEvalHarness';
import { KaynKnowledgeBaseFileSchema } from '@/engine/kaynKnowledgeBase';

async function main() {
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

  const summary = await runEvalSuite({
    cases: suite.cases,
    knowledgeEntries: kb.entries,
  });
  const gate = checkEvalRegression(summary, baseline);

  console.log(`Eval Coach BullakKayn (${summary.totalCases} casos):`);
  console.log(`  primaryProblemMatch : ${summary.primaryProblemMatch}% (min ${baseline.minPrimaryProblemMatch}%)`);
  console.log(`  evidenceAccuracy    : ${summary.evidenceAccuracy}% (min ${baseline.minEvidenceAccuracy}%)`);
  console.log(`  actionability       : ${summary.actionability}% (min ${baseline.minActionability}%)`);
  console.log(`  zeroHallucination   : ${summary.zeroHallucination}% (min ${baseline.minZeroHallucination}%)`);
  console.log(`  brevity             : ${summary.brevity}% (min ${baseline.minBrevity}%)`);
  console.log(`  overallScore        : ${summary.overallScore}% (min ${baseline.minOverallScore}%)`);

  if (!gate.passed) {
    console.error('REGRESIÓN DETECTADA:', gate.failures.join(' | '));
    process.exit(1);
  }
  console.log('OK: sin regresiones respecto del baseline.');
}

void main();
