import { buildOrderedPlanAndRunes } from '@/engine/buildEngine';
import { buildClearGuidePlan } from '@/engine/clearGuideEngine';
import { scoreDraftForm } from '@/engine/formScorer';
import { buildMacroAndPathingPlan } from '@/engine/macroCoach';
import {
  resolveAllyParticipants,
  resolveEnemyRoles,
} from '@/engine/roleResolver';
import { buildSkillOrderPlan } from '@/engine/skillOrderEngine';
import type {
  DraftAnalysisResult,
  DraftInput,
  EngineContext,
} from '@/engine/types';

export function analyzeDraft(
  input: DraftInput,
  context: EngineContext
): DraftAnalysisResult {
  const startMs = performance.now();

  const resolvedEnemies = resolveEnemyRoles(input.enemies, context);
  const resolvedAllies = resolveAllyParticipants(input.allies, context);

  const formRecommendation = scoreDraftForm(
    resolvedEnemies,
    resolvedAllies,
    context.weights
  );

  const { orderedBuild, runes, firstBackPlan } = buildOrderedPlanAndRunes(
    formRecommendation.recommendedForm,
    resolvedEnemies,
    resolvedAllies,
    context
  );

  const { macroPlan, pathingPlan } = buildMacroAndPathingPlan(
    input.mapSide,
    formRecommendation.recommendedForm,
    resolvedEnemies,
    resolvedAllies,
    context
  );

  const skillOrder = buildSkillOrderPlan(
    formRecommendation,
    pathingPlan,
    macroPlan,
    context.kaynSpells
  );

  const clearGuide = buildClearGuidePlan(
    pathingPlan,
    skillOrder,
    macroPlan,
    context.clearGuides
  );

  const computeTimeMs = Number((performance.now() - startMs).toFixed(3));

  return {
    patchVersion: context.patchVersion,
    mapSide: input.mapSide,
    resolvedEnemies,
    resolvedAllies,
    formRecommendation,
    runes,
    skillOrder,
    orderedBuild,
    firstBackPlan,
    macroPlan,
    pathingPlan,
    clearGuide,
    computeTimeMs,
  };
}
