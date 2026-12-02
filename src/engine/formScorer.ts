import type {
  EngineWeights,
  FormRecommendation,
  KaynForm,
  LaneId,
  OrbConflictAlert,
  ResolvedDraftParticipant,
  Role,
  RuleEvaluation,
} from '@/engine/types';

interface ScoringInput {
  enemies: readonly ResolvedDraftParticipant[];
  allies: readonly ResolvedDraftParticipant[];
  weights: EngineWeights['formScoring'];
}

type RuleEvaluator = (input: ScoringInput) => RuleEvaluation[];

const ROLE_TO_LANE: Readonly<Record<Role, LaneId | null>> = {
  TOP: 'TOP',
  JUNGLE: null,
  MID: 'MID',
  ADC: 'BOT',
  SUPPORT: 'BOT',
};

function joinNames(participants: readonly ResolvedDraftParticipant[]): string {
  return participants.map((p) => p.name).join(', ');
}

const evaluateBlueRules: RuleEvaluator = ({ enemies, weights }) => {
  const evaluations: RuleEvaluation[] = [];

  const squishies = enemies.filter((e) => e.tags.durability === 'SQUISHY');
  const rangedEnemies = enemies.filter(
    (e) => e.orbProfile === 'BLUE' || e.attackRange >= 350
  );
  const rangedSquishies = squishies.filter(
    (e) => e.orbProfile === 'BLUE' || e.attackRange >= 350
  );
  const tanks = enemies.filter((e) => e.tags.durability === 'TANK');
  const pointAndClick = enemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  );
  const reliableCc = enemies.filter(
    (e) => e.tags.ccReliability === 'RELIABLE' && e.tags.hardCcScore >= 2
  );
  const totalHpStacking = enemies.reduce((acc, e) => acc + e.tags.hpStacking, 0);

  if (squishies.length > 0) {
    evaluations.push({
      target: 'BLUE',
      delta: squishies.length * weights.blueSquishyBonus,
      reason: `${squishies.length} objetivos frágiles vulnerables al burst de Asesino Sombrío (${joinNames(squishies)}).`,
    });
  }

  if (rangedSquishies.length >= 3) {
    evaluations.push({
      target: 'BLUE',
      delta: weights.blueThreePlusSquishyClusterBonus,
      reason: `Backline de ${rangedSquishies.length} campeones de rango (${joinNames(rangedSquishies)}) que kitean a Rhaast pero caen ante flanqueos con E + W de Kayn Azul.`,
    });
  }

  if (rangedEnemies.length >= 3) {
    const mobileRanged = rangedEnemies.filter((e) => e.tags.mobilityScore >= 2);
    const mobilityClause =
      mobileRanged.length >= 2
        ? ` y alta movilidad en ${joinNames(mobileRanged)}`
        : '';
    evaluations.push({
      target: 'BLUE',
      delta: rangedEnemies.length * weights.blueRangedKitingBonus,
      reason: `Amplio rango/kiteo rival (${joinNames(rangedEnemies)})${mobilityClause}, donde el alcance aumentado de W y la entrada por muros con E de Azul marcan la diferencia.`,
    });
  }

  if (totalHpStacking <= 6) {
    evaluations.push({
      target: 'BLUE',
      delta: weights.blueLowHpPoolBonus,
      reason: `Baja acumulación global de vida máxima en el equipo enemigo, maximizando el valor de la letalidad plana.`,
    });
  }

  if (pointAndClick.length > 0) {
    evaluations.push({
      target: 'BLUE',
      delta: pointAndClick.length * weights.bluePointAndClickCcPenalty,
      reason: `CC asegurado point-and-click (${joinNames(pointAndClick)}) exige entrar con paciencia o Filo de la Noche.`,
    });
  }

  if (reliableCc.length >= 2) {
    evaluations.push({
      target: 'BLUE',
      delta: reliableCc.length * weights.blueReliableCcPenalty,
      reason: `Control de masas confiable en peleas cerradas (${joinNames(reliableCc)}).`,
    });
  }

  if (tanks.length > 0) {
    evaluations.push({
      target: 'BLUE',
      delta: tanks.length * weights.blueTankPenalty,
      reason: `Presencia de tanques duros (${joinNames(tanks)}) que absorben combos de letalidad.`,
    });
  }

  return evaluations;
};

const evaluateRedRules: RuleEvaluator = ({ enemies, allies, weights }) => {
  const evaluations: RuleEvaluation[] = [];

  const tanks = enemies.filter((e) => e.tags.durability === 'TANK');
  const bruisers = enemies.filter((e) => e.tags.durability === 'BRUISER');
  const frontliners = [...tanks, ...bruisers];
  const meleeEnemies = enemies.filter((e) => e.orbProfile === 'RED');
  const hpStackers = enemies.filter((e) => e.tags.hpStacking >= 2);
  const totalHpStacking = enemies.reduce((acc, e) => acc + e.tags.hpStacking, 0);

  if (tanks.length > 0) {
    evaluations.push({
      target: 'RED',
      delta: tanks.length * weights.redTankBonus,
      reason: `${tanks.length} tanques frontales (${joinNames(tanks)}) ideales para el daño por % de vida máxima y curación de Rhaast.`,
    });
  }

  if (bruisers.length > 0) {
    evaluations.push({
      target: 'RED',
      delta: bruisers.length * weights.redBruiserBonus,
      reason: `Peleas extendidas contra luchadores (${joinNames(bruisers)}) donde el derribo en área de W y el sustain de Rhaast dominan.`,
    });
  }

  if (frontliners.length >= 3) {
    evaluations.push({
      target: 'RED',
      delta: weights.redThreePlusFrontlineClusterBonus,
      reason: `Composición rival pesada con ${frontliners.length} frontlines (${joinNames(frontliners)}): las teamfights serán largas de desgaste.`,
    });
  }

  if (totalHpStacking >= 7 && hpStackers.length >= 2) {
    evaluations.push({
      target: 'RED',
      delta: totalHpStacking * weights.redHpStackingMultiplier,
      reason: `Alta acumulación de vida máxima en ${joinNames(hpStackers)}, multiplicando el escalado porcentual de Q y R en Rhaast.`,
    });
  } else if (totalHpStacking > 0) {
    evaluations.push({
      target: 'RED',
      delta: Math.round(totalHpStacking * (weights.redHpStackingMultiplier * 0.5)),
      reason: `Escalado base de pelea prolongada frente a la vida enemiga.`,
    });
  }

  if (meleeEnemies.length >= 3) {
    evaluations.push({
      target: 'RED',
      delta: meleeEnemies.length * weights.redMeleeBrawlBonus,
      reason: `${meleeEnemies.length} campeones cuerpo a cuerpo (${joinNames(meleeEnemies)}) se agrupan en rango óptimo de Q + W de Rhaast.`,
    });
  }

  // Optional Ally Modifiers (only active when enough allies are provided to establish team identity)
  if (allies.length >= 3) {
    const allyFrontliners = allies.filter(
      (a) => a.tags.durability === 'TANK' || a.tags.durability === 'BRUISER'
    );
    if (allyFrontliners.length === 0) {
      evaluations.push({
        target: 'RED',
        delta: weights.redAllyNoFrontlineBonus,
        reason: `Tus aliados (${joinNames(allies)}) no tienen frontline: Rhaast aporta la línea frontal y el engage secundario que necesita el equipo.`,
      });
    }

    const allyAd = allies.filter((a) => a.tags.damageProfile === 'AD');
    const allyAp = allies.filter((a) => a.tags.damageProfile === 'AP');
    if (allyAd.length >= 3 && allyAp.length === 0) {
      evaluations.push({
        target: 'RED',
        delta: weights.redAllyFullAdBonus,
        reason: `Composición aliada Full AD (${joinNames(allyAd)}): el rival comprará armadura, favoreciendo a Rhaast con reducción de Cuchilla Oscura.`,
      });
    }
  }

  return evaluations;
};

const evaluatePurpleRules: RuleEvaluator = ({ enemies, weights }) => {
  const evaluations: RuleEvaluation[] = [];

  const tanks = enemies.filter((e) => e.tags.durability === 'TANK');
  const heavyArmorTanks = enemies.filter(
    (e) => e.tags.durability === 'TANK' && e.tags.armorStacking >= 3
  );
  const bruisers = enemies.filter((e) => e.tags.durability === 'BRUISER');
  const squishies = enemies.filter((e) => e.tags.durability === 'SQUISHY');
  const rangedSquishies = squishies.filter(
    (e) => e.orbProfile === 'BLUE' || e.attackRange >= 350
  );
  const meleeEnemies = enemies.filter((e) => e.orbProfile === 'RED');
  const meleeSkirmishers = enemies.filter(
    (e) =>
      e.orbProfile === 'RED' &&
      (e.tags.durability === 'BRUISER' || e.tags.durability === 'SQUISHY')
  );
  const totalArmorStacking = enemies.reduce(
    (acc, e) => acc + e.tags.armorStacking,
    0
  );
  const pointAndClick = enemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  );

  const isHybridZone =
    tanks.length === 0 &&
    meleeEnemies.length >= 3 &&
    squishies.length >= 2 &&
    rangedSquishies.length <= 2;

  if (isHybridZone) {
    evaluations.push({
      target: 'PURPLE',
      delta: weights.purpleHybridZoneBonus,
      reason: `Draft híbrido de skirmishers sin tanques puros (${joinNames(meleeSkirmishers)}): Rhaast Letalidad (Morado) gana los duelos cuerpo a cuerpo y detona carries de un combo.`,
    });
  }

  if (meleeSkirmishers.length >= 2 && tanks.length === 0) {
    evaluations.push({
      target: 'PURPLE',
      delta: meleeSkirmishers.length * weights.purpleBruiserSkirmisherBonus,
      reason: `Duelos explosivos contra peleadores de armadura moderada (${joinNames(meleeSkirmishers)}) donde el escalado de AD/Letalidad dispara el daño y curación de Q + R.`,
    });
  } else if (bruisers.length > 0 && tanks.length <= 1) {
    evaluations.push({
      target: 'PURPLE',
      delta: bruisers.length * Math.round(weights.purpleBruiserSkirmisherBonus * 0.6),
      reason: `Capacidad híbrida para pelear escaramuzas contra ${joinNames(bruisers)}.`,
    });
  }

  if (squishies.length >= 2 && tanks.length === 0) {
    evaluations.push({
      target: 'PURPLE',
      delta: squishies.length * weights.purpleSquishyBurstBonus,
      reason: `Objetivos blandos (${joinNames(squishies)}) vulnerables al burst de Rhaast con letalidad y Serylda.`,
    });
  }

  if (tanks.length === 0 && totalArmorStacking <= 5) {
    evaluations.push({
      target: 'PURPLE',
      delta: weights.purpleLowArmorFrontlineBonus,
      reason: `Baja armadura base/stacking en el equipo enemigo, permitiendo que la letalidad en Rhaast rinda todo el mid-late game.`,
    });
  }

  if (heavyArmorTanks.length > 0) {
    evaluations.push({
      target: 'PURPLE',
      delta: heavyArmorTanks.length * weights.purpleHeavyArmorTankPenalty,
      reason: `Tanques de armadura pesada (${joinNames(heavyArmorTanks)}) frenan la build Morada frente a Rhaast Bruiser tradicional.`,
    });
  }

  if (pointAndClick.length >= 2) {
    evaluations.push({
      target: 'PURPLE',
      delta: pointAndClick.length * weights.purplePointAndClickCcPenalty,
      reason: `Múltiples CCs asegurados (${joinNames(pointAndClick)}) castigan armar Rhaast frágil sin vida temprana.`,
    });
  }

  return evaluations;
};

const ALL_RULE_EVALUATORS: readonly RuleEvaluator[] = [
  evaluateBlueRules,
  evaluateRedRules,
  evaluatePurpleRules,
];

export function scoreDraftForm(
  enemies: readonly ResolvedDraftParticipant[],
  allies: readonly ResolvedDraftParticipant[],
  weights: EngineWeights
): FormRecommendation {
  const scoringWeights = weights.formScoring;
  const breakdown: RuleEvaluation[] = [];

  for (const evaluator of ALL_RULE_EVALUATORS) {
    breakdown.push(
      ...evaluator({
        enemies,
        allies,
        weights: scoringWeights,
      })
    );
  }

  const rawScores: Record<KaynForm, number> = {
    BLUE: 0,
    RED: 0,
    PURPLE: 0,
  };

  for (const rule of breakdown) {
    rawScores[rule.target] += rule.delta;
  }

  const scores: Record<KaynForm, number> = {
    BLUE: Math.max(0, Math.round(rawScores.BLUE)),
    RED: Math.max(0, Math.round(rawScores.RED)),
    PURPLE: Math.max(0, Math.round(rawScores.PURPLE)),
  };

  const formOrder: readonly KaynForm[] = ['BLUE', 'RED', 'PURPLE'];
  const ranking = formOrder
    .map((form) => ({ form, score: scores[form] }))
    .sort((a, b) => b.score - a.score);

  const winner = ranking[0]!;
  const runnerUp = ranking[1]!;
  const margin = Math.max(0, winner.score - runnerUp.score);

  const confidencePercent = Math.min(
    scoringWeights.confidenceMax,
    Math.max(
      50,
      Math.round(
        scoringWeights.confidenceBase +
          margin * scoringWeights.confidenceMarginMultiplier
      )
    )
  );

  // Extract top 3 positive reasons for the winning form (plus the strongest warning/counter-reason if fewer than 3)
  const positiveWinnerRules = breakdown
    .filter((r) => r.target === winner.form && r.delta > 0)
    .sort((a, b) => b.delta - a.delta);

  const topReasons = positiveWinnerRules.slice(0, 3).map((r) => r.reason);
  if (topReasons.length < 3) {
    const extraContext = breakdown
      .filter((r) => r.target !== winner.form && r.delta < 0)
      .sort((a, b) => a.delta - b.delta);
    for (const extra of extraContext) {
      if (topReasons.length >= 3) break;
      topReasons.push(extra.reason);
    }
  }

  const orbConflictAlert = detectOrbConflict(winner.form, enemies);

  return {
    recommendedForm: winner.form,
    confidencePercent,
    scores,
    ranking,
    topReasons,
    ruleBreakdown: breakdown,
    orbConflictAlert,
  };
}

function detectOrbConflict(
  recommendedForm: KaynForm,
  enemies: readonly ResolvedDraftParticipant[]
): OrbConflictAlert | null {
  // Both RED (Rhaast Bruiser) and PURPLE (Rhaast Lethality/Hybrid) transform into Rhaast -> require RED orbs
  const targetOrbColor: 'BLUE' | 'RED' =
    recommendedForm === 'BLUE' ? 'BLUE' : 'RED';
  const opposingOrbColor: 'BLUE' | 'RED' =
    targetOrbColor === 'RED' ? 'BLUE' : 'RED';

  const matchingEnemies = enemies.filter(
    (e) =>
      e.orbProfile === targetOrbColor ||
      e.orbProfile === 'TRANSFORMER' ||
      (targetOrbColor === 'RED' && e.orbProfile === 'KAYLE_SCALING')
  );

  const opposingEnemies = enemies.filter(
    (e) => e.orbProfile === opposingOrbColor
  );

  if (opposingEnemies.length < 3) {
    return null;
  }

  // Only trigger conflict when opposing orbs strictly outnumber matching direct orbs (e.g. 4 opposing, or JG + Botlane opposing)
  const directMatchingEnemies = enemies.filter(
    (e) => e.orbProfile === targetOrbColor
  );
  const jgOpposing = opposingEnemies.some((e) => e.role === 'JUNGLE');
  const botOpposingCount = opposingEnemies.filter(
    (e) => e.role === 'ADC' || e.role === 'SUPPORT'
  ).length;

  const isSevereMismatch =
    opposingEnemies.length >= 4 ||
    (opposingEnemies.length >= 3 &&
      directMatchingEnemies.length <= 1) ||
    (targetOrbColor === 'RED' &&
      opposingEnemies.length >= 3 &&
      jgOpposing &&
      botOpposingCount === 2);

  if (!isSevereMismatch) {
    return null;
  }

  const matchingLanesSet = new Set<LaneId>();
  for (const enemy of matchingEnemies) {
    const lane = ROLE_TO_LANE[enemy.role];
    if (lane) {
      matchingLanesSet.add(lane);
    }
  }
  const matchingLanes = Array.from(matchingLanesSet);

  const targetFormLabel =
    recommendedForm === 'BLUE'
      ? 'Asesino Sombrío (orbes azules)'
      : recommendedForm === 'PURPLE'
        ? 'Kayn Morado / Rhaast Letalidad (orbes rojos)'
        : 'Rhaast (orbes rojos)';
  const wrongColorLabel = opposingOrbColor === 'BLUE' ? 'azules' : 'rojos';
  const rightColorLabel = targetOrbColor === 'BLUE' ? 'azules' : 'rojos';
  const matchingNames =
    matchingEnemies.length > 0 ? joinNames(matchingEnemies) : 'objetivos aislados';
  const lanesText =
    matchingLanes.length > 0 ? matchingLanes.join(' / ') : 'escaramuzas puntuales';

  const message = `Conflicto de Orbes: Tu forma óptima es ${targetFormLabel}, pero ${opposingEnemies.length} rivales sueltan orbes ${wrongColorLabel} (${joinNames(opposingEnemies)}). Enfocá ganks en ${lanesText} (${matchingNames}) para sumar orbes ${rightColorLabel}; si desbloqueás primero la forma opuesta, cada orbe ${rightColorLabel} adicional descontará segundos del temporizador de espera.`;

  return {
    hasConflict: true,
    targetOrbColor,
    matchingLanes,
    opposingCount: opposingEnemies.length,
    message,
  };
}
