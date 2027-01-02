import type {
  ThreatKind,
  WarmupPhase,
  WarmupSessionSummary,
} from '@/engine/warmup/types';

export type WarmupFailureCategory =
  | 'DECISION_TIMING'
  | 'EXECUTION_REACTION'
  | 'MIXED'
  | 'CLEAN';

export interface WarmupReferenceTier {
  id: 'BRONZE_SILVER' | 'GOLD_PLAT' | 'DIAMOND' | 'MASTER_PLUS' | 'PRO_CEILING';
  label: string;
  subtitle: string;
  reactionMsMax: number;
  dodgeRateMin: number;
  survivalSecMin: number;
  smiteErrorHpMax: number;
}

export const WARMUP_TIER_DISCLAIMER =
  'Metas estimadas de referencia basadas en reacción humana y esports: no son datos oficiales ni mediciones de jugadores reales.';

export const WARMUP_REFERENCE_TIERS: readonly WarmupReferenceTier[] = [
  {
    id: 'BRONZE_SILVER',
    label: 'Bronce / Plata',
    subtitle: 'Calentamiento base',
    reactionMsMax: 260,
    dodgeRateMin: 65,
    survivalSecMin: 35,
    smiteErrorHpMax: 180,
  },
  {
    id: 'GOLD_PLAT',
    label: 'Oro / Platino',
    subtitle: 'Ritmo sólido de SoloQ',
    reactionMsMax: 220,
    dodgeRateMin: 75,
    survivalSecMin: 55,
    smiteErrorHpMax: 110,
  },
  {
    id: 'DIAMOND',
    label: 'Diamante',
    subtitle: 'Lectura fluida y spacing',
    reactionMsMax: 190,
    dodgeRateMin: 84,
    survivalSecMin: 80,
    smiteErrorHpMax: 65,
  },
  {
    id: 'MASTER_PLUS',
    label: 'Master / Challenger',
    subtitle: 'Meta alta de SoloQ',
    reactionMsMax: 165,
    dodgeRateMin: 91,
    survivalSecMin: 110,
    smiteErrorHpMax: 35,
  },
  {
    id: 'PRO_CEILING',
    label: 'Techo Pro (Ref. estilo Canyon / Karasmai)',
    subtitle: 'Tope aspiracional de entrenamiento',
    reactionMsMax: 150,
    dodgeRateMin: 95,
    survivalSecMin: 145,
    smiteErrorHpMax: 15,
  },
] as const;

export interface WarmupPreviousBestSnapshot {
  score: number;
  survivalSec: number;
  avgReactionMs: number | null;
  dodgeRate: number;
  avgSmiteErrorAbsHp: number | null;
}

export interface WarmupTierProgress {
  currentTier: WarmupReferenceTier;
  nextTier: WarmupReferenceTier | null;
  reactionGapMs: number | null;
  survivalGapSec: number | null;
  smiteGapHp: number | null;
  dodgeGapPct: number | null;
  progressPercent: number;
}

export interface WarmupCoachFeedback {
  headline: string;
  failureCategory: WarmupFailureCategory;
  failureCategoryLabel: string;
  whatWentWell: string[];
  whatToImprove: string[];
  recommendedPhase: WarmupPhase;
  recommendedPhaseReason: string;
  isNewRecord: boolean;
  scoreDeltaVsRecord: number | null;
  tierProgress: WarmupTierProgress;
  tierDisclaimer: string;
}

const THREAT_LABEL_ES: Readonly<Record<ThreatKind, string>> = {
  LINEAR: 'proyectiles lineales',
  AOE_CIRCLE: 'círculos AoE',
  CONE: 'conos',
};

const PHASE_LABEL_ES: Readonly<Record<WarmupPhase, string>> = {
  PHASE_1: 'Fase 1 (Solo Esquive)',
  PHASE_2: 'Fase 2 (Movilidad Q/E/Flash)',
  PHASE_3: 'Fase 3 (Combate + Smite)',
  PHASE_4: 'Fase 4 (Desafío Récord)',
};

function computeTierProgress(summary: WarmupSessionSummary): WarmupTierProgress {
  let currentIdx = 0;
  for (let i = 0; i < WARMUP_REFERENCE_TIERS.length; i++) {
    const tier = WARMUP_REFERENCE_TIERS[i]!;
    const reactionOk =
      summary.avgReactionMs === null || summary.avgReactionMs <= tier.reactionMsMax;
    const dodgeOk = summary.dodgeRate >= tier.dodgeRateMin;
    const survivalOk = summary.survivalSec >= tier.survivalSecMin;
    if (reactionOk && dodgeOk && survivalOk) {
      currentIdx = i;
    }
  }

  const currentTier = WARMUP_REFERENCE_TIERS[currentIdx]!;
  const nextTier =
    currentIdx + 1 < WARMUP_REFERENCE_TIERS.length
      ? WARMUP_REFERENCE_TIERS[currentIdx + 1]!
      : null;

  if (!nextTier) {
    return {
      currentTier,
      nextTier: null,
      reactionGapMs: 0,
      survivalGapSec: 0,
      smiteGapHp: 0,
      dodgeGapPct: 0,
      progressPercent: 100,
    };
  }

  const reactionGapMs =
    summary.avgReactionMs !== null
      ? Math.max(0, Math.round(summary.avgReactionMs - nextTier.reactionMsMax))
      : null;
  const survivalGapSec = Math.max(
    0,
    Math.round((nextTier.survivalSecMin - summary.survivalSec) * 10) / 10
  );
  const smiteGapHp =
    summary.avgSmiteErrorAbsHp !== null
      ? Math.max(0, Math.round(summary.avgSmiteErrorAbsHp - nextTier.smiteErrorHpMax))
      : null;
  const dodgeGapPct = Math.max(
    0,
    Math.round((nextTier.dodgeRateMin - summary.dodgeRate) * 10) / 10
  );

  const checks: number[] = [];
  if (summary.avgReactionMs !== null) {
    const span = Math.max(1, currentTier.reactionMsMax - nextTier.reactionMsMax);
    checks.push(
      Math.min(1, Math.max(0, (currentTier.reactionMsMax - summary.avgReactionMs) / span))
    );
  }
  {
    const span = Math.max(1, nextTier.survivalSecMin - currentTier.survivalSecMin);
    checks.push(
      Math.min(1, Math.max(0, (summary.survivalSec - currentTier.survivalSecMin) / span))
    );
  }
  {
    const span = Math.max(1, nextTier.dodgeRateMin - currentTier.dodgeRateMin);
    checks.push(
      Math.min(1, Math.max(0, (summary.dodgeRate - currentTier.dodgeRateMin) / span))
    );
  }
  const progressPercent = Math.round(
    (checks.reduce((acc, v) => acc + v, 0) / Math.max(1, checks.length)) * 100
  );

  return {
    currentTier,
    nextTier,
    reactionGapMs,
    survivalGapSec,
    smiteGapHp,
    dodgeGapPct,
    progressPercent,
  };
}

function findWorstThreatKind(hitsByKind: Record<ThreatKind, number>): {
  kind: ThreatKind;
  count: number;
} | null {
  let best: ThreatKind | null = null;
  let bestCount = 0;
  for (const kind of ['LINEAR', 'AOE_CIRCLE', 'CONE'] as const) {
    if (hitsByKind[kind] > bestCount) {
      best = kind;
      bestCount = hitsByKind[kind];
    }
  }
  return best ? { kind: best, count: bestCount } : null;
}

export function buildWarmupCoachFeedback(
  summary: WarmupSessionSummary,
  previousBest: WarmupPreviousBestSnapshot | null
): WarmupCoachFeedback {
  const isNewRecord = !previousBest || summary.score > previousBest.score;
  const scoreDeltaVsRecord = previousBest ? summary.score - previousBest.score : null;
  const tierProgress = computeTierProgress(summary);

  const earlySmiteRushes = summary.smiteAttempts.filter(
    (a) => a.outcome === 'EARLY_LEFT_ALIVE'
  ).length;
  const lateThiefLosses = summary.smiteAttempts.filter(
    (a) => a.outcome === 'LATE_STOLEN_BY_THIEF'
  ).length;
  const exactSmites = summary.smiteAttempts.filter(
    (a) => a.outcome === 'EXACT_KILL'
  ).length;
  const beatenThieves = summary.smiteAttempts.filter(
    (a) => a.outcome === 'PREEMPTIVE_BEAT_THIEF'
  ).length;

  const hasDecisionIssue =
    earlySmiteRushes > 0 || lateThiefLosses > 0 || summary.hitsDuringWCast >= 2;
  const totalHits =
    summary.hitsByKind.LINEAR +
    summary.hitsByKind.AOE_CIRCLE +
    summary.hitsByKind.CONE;
  const nonCastHits = Math.max(0, totalHits - summary.hitsDuringWCast);
  const hasExecutionIssue =
    (summary.avgReactionMs !== null && summary.avgReactionMs >= 230) ||
    summary.dodgeRate < 70 ||
    nonCastHits >= 3;

  let failureCategory: WarmupFailureCategory;
  let failureCategoryLabel: string;
  if (hasDecisionIssue && hasExecutionIssue) {
    failureCategory = 'MIXED';
    failureCategoryLabel = 'Mixto: ejecución/reacción y decisión';
  } else if (hasDecisionIssue) {
    failureCategory = 'DECISION_TIMING';
    failureCategoryLabel = 'Fallo de decisión y timing';
  } else if (hasExecutionIssue) {
    failureCategory = 'EXECUTION_REACTION';
    failureCategoryLabel = 'Fallo de reacción y ejecución';
  } else {
    failureCategory = 'CLEAN';
    failureCategoryLabel = 'Tanda limpia';
  }

  const well: string[] = [];
  if (summary.avgReactionMs !== null && summary.avgReactionMs <= 195) {
    well.push(
      `Reacción mediana muy fina (${summary.avgReactionMs} ms) leyendo amenazas.`
    );
  }
  if (summary.dodgeRate >= 82) {
    well.push(
      `Esquivaste el ${summary.dodgeRate}% de los ataques${
        summary.nearMisses > 0 ? ` con ${summary.nearMisses} esquives al límite` : ''
      }.`
    );
  }
  if (summary.wqCombos >= 2) {
    well.push(
      `Metiste ${summary.wqCombos} combos W→Q limpios mientras mantenías movilidad.`
    );
  }
  if (exactSmites + beatenThieves > 0) {
    well.push(
      `Aseguraste ${exactSmites + beatenThieves} Smite Race${
        beatenThieves > 0 ? ` (${beatenThieves} anticipando al ladrón)` : ''
      }.`
    );
  }
  if (summary.qClutchDodges > 0) {
    well.push(
      `Metiste ${summary.qClutchDodges} ${
        summary.qClutchDodges === 1 ? 'escape clutch' : 'escapes clutch'
      } con Q.`
    );
  }
  if (well.length === 0) {
    well.push(
      `Completaste ${summary.survivalSec} s en ${PHASE_LABEL_ES[summary.phase]} sumando ${summary.score} puntos para tu base.`
    );
  }

  const improve: string[] = [];
  if (earlySmiteRushes > 0) {
    improve.push(
      `Decisión: tiraste Smite temprano por apuro (${earlySmiteRushes}x) dejando al objetivo vivo sin amenaza real de robo.`
    );
  }
  if (lateThiefLosses > 0) {
    improve.push(
      `Decisión: esperaste de más ante el ladrón simulado (${lateThiefLosses}x) y te robaron el objetivo.`
    );
  }
  if (summary.hitsDuringWCast >= 2) {
    improve.push(
      `Decisión: ${summary.hitsDuringWCast} golpes entraron durante el casteo de W — te conviene esquivar primero y tirar W después.`
    );
  }
  if (summary.avgReactionMs !== null && summary.avgReactionMs >= 230) {
    improve.push(
      `Reacción/ejecución: tu mediana cerró en ${summary.avgReactionMs} ms; acortá los clicks alrededor de Kayn para girar antes.`
    );
  }
  const worstKind = findWorstThreatKind(summary.hitsByKind);
  if (worstKind && worstKind.count >= 2 && nonCastHits >= 2) {
    improve.push(
      `Ejecución: los ${THREAT_LABEL_ES[worstKind.kind]} te pegaron ${worstKind.count} veces en esta tanda.`
    );
  }
  if (improve.length === 0) {
    improve.push(
      tierProgress.nextTier
        ? `Buen nivel general: estás a ${tierProgress.reactionGapMs ?? 0} ms de reacción y ${tierProgress.survivalGapSec ?? 0} s del tier ${tierProgress.nextTier.label}.`
        : 'Ya estás en el techo de referencia: mantené consistencia en Fase 4 con dificultad adaptativa.'
    );
  }

  let recommendedPhase: WarmupPhase = summary.phase;
  let recommendedPhaseReason =
    'Seguí en esta fase para consolidar tu marca antes de subir de ritmo.';

  if (failureCategory === 'EXECUTION_REACTION') {
    recommendedPhase = summary.avgReactionMs !== null && summary.avgReactionMs >= 245 ? 'PHASE_1' : 'PHASE_2';
    recommendedPhaseReason =
      recommendedPhase === 'PHASE_1'
        ? 'Te conviene pulir reflejos y clicks cortos sin distraerte con combos.'
        : 'Practicar Q, E y Flash en Jaulas te va a destrabar el margen de reacción.';
  } else if (failureCategory === 'DECISION_TIMING') {
    recommendedPhase = 'PHASE_3';
    recommendedPhaseReason =
      'Practicá esperar el tick de Smite (o anticipar al ladrón) y elegir mejor cuándo frenar para tirar W.';
  } else if (failureCategory === 'CLEAN' && summary.phase !== 'PHASE_4') {
    recommendedPhase = 'PHASE_4';
    recommendedPhaseReason =
      'Ya venís fino acá: probá Fase 4 para empujar tu récord con dificultad escalable.';
  }

  const headline = isNewRecord
    ? `Nuevo récord en ${PHASE_LABEL_ES[summary.phase]}: ${summary.score} pts (${failureCategoryLabel}).`
    : `${PHASE_LABEL_ES[summary.phase]} cerrada en ${summary.survivalSec} s · ${failureCategoryLabel}.`;

  return {
    headline,
    failureCategory,
    failureCategoryLabel,
    whatWentWell: well.slice(0, 3),
    whatToImprove: improve.slice(0, 3),
    recommendedPhase,
    recommendedPhaseReason,
    isNewRecord,
    scoreDeltaVsRecord,
    tierProgress,
    tierDisclaimer: WARMUP_TIER_DISCLAIMER,
  };
}
