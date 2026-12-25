import type {
  ChampionSpellSummary,
  FormRecommendation,
  MacroPlan,
  PathingPlan,
  SkillLevel3Choice,
  SkillOrderPlan,
  SpellSlot,
} from '@/engine/types';

// Exact 18-level sequences obeying LoL skill-up rules:
// - Level 1: Q
// - Level 2: E (never 2nd point in Q at level 2)
// - Levels 6, 11, 16: R
// - Exactly 5Q, 5W, 5E, 3R
const BLUE_Q2_LEVELS: readonly SpellSlot[] = [
  'Q', 'E', 'Q', 'W', 'Q', 'R', 'W', 'W', 'W', 'W', 'R', 'Q', 'Q', 'E', 'E', 'R', 'E', 'E',
];
const BLUE_W3_LEVELS: readonly SpellSlot[] = [
  'Q', 'E', 'W', 'Q', 'Q', 'R', 'W', 'W', 'W', 'W', 'R', 'Q', 'Q', 'E', 'E', 'R', 'E', 'E',
];
const RHAAST_Q2_LEVELS: readonly SpellSlot[] = [
  'Q', 'E', 'Q', 'W', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E', 'R', 'E', 'E',
];
const RHAAST_W3_LEVELS: readonly SpellSlot[] = [
  'Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E', 'R', 'E', 'E',
];

export function buildSkillOrderPlan(
  formRecommendation: FormRecommendation,
  pathingPlan: PathingPlan,
  macroPlan: MacroPlan,
  kaynSpells: readonly ChampionSpellSummary[]
): SkillOrderPlan {
  const form = formRecommendation.recommendedForm;

  const hasEarlyInvade = pathingPlan.steps.some((s) => s.action === 'INVADE');
  const hasLevel3Gank = pathingPlan.steps
    .slice(0, 4)
    .some((s) => s.action === 'GANK');
  const hasAggressivePermaGank =
    macroPlan.earlyGameTempo === 'PERMA_GANK' &&
    macroPlan.jungleMatchup.canFightEarly1v1 &&
    macroPlan.laneScores[macroPlan.priorityLane].allySetupScore >= 2;

  const level3Choice: SkillLevel3Choice =
    hasEarlyInvade || hasLevel3Gank || hasAggressivePermaGank
      ? 'W_EARLY_PLAY'
      : 'Q2_FAST_CLEAR';

  let levels: SpellSlot[];
  let maxOrderLabel: string;
  let maxOrderReason: string;

  if (form === 'BLUE') {
    levels =
      level3Choice === 'Q2_FAST_CLEAR'
        ? [...BLUE_Q2_LEVELS]
        : [...BLUE_W3_LEVELS];
    maxOrderLabel = '3Q → W → Q → E';
    maxOrderReason =
      '3 puntos en Q aseguran velocidad de farmeo temprana; ya transformado en Asesino Sombrío, la W se castea en movimiento con mayor rango y pasa a ser tu herramienta principal de poke y burst seguro.';
  } else {
    levels =
      level3Choice === 'Q2_FAST_CLEAR'
        ? [...RHAAST_Q2_LEVELS]
        : [...RHAAST_W3_LEVELS];
    maxOrderLabel = 'Q → W → E';
    maxOrderReason =
      form === 'PURPLE'
        ? 'Maxear Q primero reduce su cooldown y escala el daño porcentual (%HP) y curación de Rhaast Letalidad; luego W baja el enfriamiento del derribo para encadenar burst.'
        : 'Maxear Q primero reduce su cooldown y maximiza el daño por %HP máximo y la curación de Rhaast Bruiser; W de segundo reduce el enfriamiento del knock-up en peleas largas.';
  }

  const level3Reason =
    level3Choice === 'Q2_FAST_CLEAR'
      ? `Subí 2.º punto en Q en nivel 3: recorta ~4–5 s el full clear para llegar nivel 4 antes del Cangrejo de 2:55${!macroPlan.jungleMatchup.canFightEarly1v1 ? ` evitando duelos tempranos contra ${macroPlan.jungleMatchup.enemyJunglerName}` : ''}.`
      : hasEarlyInvade
        ? 'Subí W en nivel 3 para el invade/skirmish temprano: su slow de 90% habilita el robo, seguimiento de kill o escape seguro en jungla enemiga.'
        : 'Subí W en nivel 3 para la jugada temprana: su slow de 90% asegura el gank de nivel 3 o escape en escaramuza.';

  return {
    levels,
    maxOrderLabel,
    level3Choice,
    level3Reason,
    maxOrderReason,
    kaynSpells: [...kaynSpells],
  };
}
