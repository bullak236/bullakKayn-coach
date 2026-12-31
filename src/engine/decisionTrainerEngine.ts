import { computeMatchSignals } from '@/engine/matchSignalsEngine';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { ItemStaticData } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export interface DecisionQuizQuestion {
  id: string;
  matchKey: string;
  minuteLabel: string;
  scenario: string;
  knowledgeId: string;
  knowledgeTitle: string;
  options: [string, string, string];
  correctIndex: 0 | 1 | 2;
  explanation: string;
}

export interface DecisionTrainerResult {
  status: 'READY' | 'NEEDS_APPROVED_KNOWLEDGE' | 'NO_MATCH_SITUATIONS';
  approvedKnowledgeCount: number;
  questions: DecisionQuizQuestion[];
}

const DISTRACTORS_BY_CATEGORY: Readonly<Record<string, [string, string]>> = {
  OBJECTIVES: [
    'Entrar solo a río sin visión para intentar robar el objetivo con Smite.',
    'Seguir limpiando campamentos propios y ignorar por completo el timer del objetivo.',
  ],
  MATCHUP: [
    'Buscar un 1v1 directo en el primer cangrejo aunque tus líneas no tengan prioridad.',
    'Forzar invade ciego a nivel 2 sin saber dónde empezó el jungla rival.',
  ],
  COMMON_MISTAKE: [
    'Seguir peleando escaramuzas en río sin volver a gastar el oro acumulado.',
    'Guardar el oro hasta tener 3000 para comprar un ítem completo de una sola vez.',
  ],
  CLEAR_ROUTE: [
    'Cortar el primer clear en 2 campamentos para caminar sin información a top.',
    'Ignorar tus campamentos del lado opuesto aunque el jungla rival se muestre.',
  ],
  TEAMFIGHT: [
    'Entrar de frente contra el tanque enemigo gastando E y R al inicio de la pelea.',
    'Perseguir al soporte enemigo lejos de la pelea mientras caen tus carries.',
  ],
  FORM: [
    'Elegir la forma que salga primero aunque no encaje con la composición rival.',
    'Retrasar la compra de ítems principales hasta desbloquear la transformación.',
  ],
};

function rotateOptions(
  correct: string,
  d1: string,
  d2: string,
  seed: number
): { options: [string, string, string]; correctIndex: 0 | 1 | 2 } {
  const pos = (Math.abs(seed) % 3) as 0 | 1 | 2;
  if (pos === 0) return { options: [correct, d1, d2], correctIndex: 0 };
  if (pos === 1) return { options: [d1, correct, d2], correctIndex: 1 };
  return { options: [d1, d2, correct], correctIndex: 2 };
}

/**
 * Generates "What do you do here?" decision quizzes strictly from user-approved
 * entries (`verifiedByUser === true`) matched against real SoloQ match events.
 */
export function buildDecisionQuizzes(params: {
  matches: readonly NormalizedPersonalMatch[];
  knowledgeEntries: readonly KaynKnowledgeEntry[];
  championNamesById: ReadonlyMap<number, string>;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  maxQuestions?: number;
}): DecisionTrainerResult {
  const approved = params.knowledgeEntries.filter((e) => e.verifiedByUser);
  if (approved.length === 0) {
    return {
      status: 'NEEDS_APPROVED_KNOWLEDGE',
      approvedKnowledgeCount: 0,
      questions: [],
    };
  }

  const maxQ = params.maxQuestions ?? 5;
  const questions: DecisionQuizQuestion[] = [];
  const usedKeys = new Set<string>();

  for (const m of params.matches) {
    if (questions.length >= maxQ) break;
    if (m.isRemake || m.queueBucket !== 'SOLOQ') continue;
    const sig = computeMatchSignals(m, params.itemsById);

    // 1. Pre-objective death scenario
    const preObjDeath = sig.deaths.find(
      (d) => d.secToNextObjective !== null && d.secToNextObjective <= 90
    );
    const objKb = approved.find(
      (e) =>
        e.category === 'OBJECTIVES' &&
        e.conditions.metrics?.includes('deathsPreObjective')
    );
    if (preObjDeath && objKb && !usedKeys.has(`obj:${m.matchKey}`)) {
      usedKeys.add(`obj:${m.matchKey}`);
      const [d1, d2] = DISTRACTORS_BY_CATEGORY.OBJECTIVES!;
      const rotated = rotateOptions(objKb.actionableRule, d1, d2, questions.length + m.gameId);
      questions.push({
        id: `q_obj_${m.matchKey}_${preObjDeath.timestampSec}`,
        matchKey: m.matchKey,
        minuteLabel: preObjDeath.minuteLabel,
        scenario: `Partida ${m.matchKey} (min ${preObjDeath.minuteLabel}): faltan ${preObjDeath.secToNextObjective}s para objetivo y estás cerca de ${preObjDeath.mapZone}. ¿Qué hacés?`,
        knowledgeId: objKb.id,
        knowledgeTitle: objKb.title,
        ...rotated,
        explanation: objKb.summary,
      });
    }

    if (questions.length >= maxQ) break;

    // 2. Unspent gold death scenario
    const unspentDeath = sig.deaths.find(
      (d) => d.unspentGold !== null && d.unspentGold >= 1200
    );
    const goldKb = approved.find((e) => e.id === 'mistake_unspent_gold');
    if (unspentDeath && goldKb && !usedKeys.has(`gold:${m.matchKey}`)) {
      usedKeys.add(`gold:${m.matchKey}`);
      const [d1, d2] = DISTRACTORS_BY_CATEGORY.COMMON_MISTAKE!;
      const rotated = rotateOptions(goldKb.actionableRule, d1, d2, questions.length + m.gameId + 1);
      questions.push({
        id: `q_gold_${m.matchKey}_${unspentDeath.timestampSec}`,
        matchKey: m.matchKey,
        minuteLabel: unspentDeath.minuteLabel,
        scenario: `Partida ${m.matchKey} (min ${unspentDeath.minuteLabel}): tenés ${unspentDeath.unspentGold} oro sin gastar en ${unspentDeath.mapZone}. ¿Qué decidís?`,
        knowledgeId: goldKb.id,
        knowledgeTitle: goldKb.title,
        ...rotated,
        explanation: goldKb.summary,
      });
    }

    if (questions.length >= maxQ) break;

    // 3. Matchup early game scenario
    const muKb = m.enemyJunglerId
      ? approved.find(
          (e) =>
            e.category === 'MATCHUP' &&
            e.conditions.enemyJunglerIds?.includes(m.enemyJunglerId!)
        )
      : undefined;
    if (muKb && m.enemyJunglerId && !usedKeys.has(`mu:${m.enemyJunglerId}`)) {
      usedKeys.add(`mu:${m.enemyJunglerId}`);
      const enemyName =
        params.championNamesById.get(m.enemyJunglerId) ?? `Jungla ${m.enemyJunglerId}`;
      const [d1, d2] = DISTRACTORS_BY_CATEGORY.MATCHUP!;
      const rotated = rotateOptions(muKb.actionableRule, d1, d2, questions.length + m.enemyJunglerId);
      questions.push({
        id: `q_mu_${m.matchKey}_${m.enemyJunglerId}`,
        matchKey: m.matchKey,
        minuteLabel: '1:00',
        scenario: `Partida ${m.matchKey} vs ${enemyName}: estás por definir tu primer clear. ¿Cuál es el plan?`,
        knowledgeId: muKb.id,
        knowledgeTitle: muKb.title,
        ...rotated,
        explanation: muKb.summary,
      });
    }
  }

  return {
    status: questions.length > 0 ? 'READY' : 'NO_MATCH_SITUATIONS',
    approvedKnowledgeCount: approved.length,
    questions,
  };
}
