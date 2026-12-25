import type {
  ClearCampArchetype,
  ClearGuidePlan,
  ClearStepExecution,
  KaynClearGuidesFile,
  MacroPlan,
  MapNodeId,
  PathingPlan,
  SkillOrderPlan,
  SmiteUsage,
  SpellSlot,
} from '@/engine/types';

export function formatSecondsToTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getCampArchetype(nodeId: MapNodeId): ClearCampArchetype {
  if (nodeId.endsWith('_RAPTORS')) return 'RAPTORS';
  if (nodeId.endsWith('_RED')) return 'RED';
  if (nodeId.endsWith('_KRUGS')) return 'KRUGS';
  if (nodeId.endsWith('_WOLVES')) return 'WOLVES';
  if (nodeId.endsWith('_BLUE')) return 'BLUE';
  if (nodeId.endsWith('_GROMP')) return 'GROMP';
  if (nodeId.endsWith('_SCUTTLE')) return 'SCUTTLE';
  return 'LANE_GANK';
}

function isJungleCamp(archetype: ClearCampArchetype): boolean {
  return (
    archetype === 'RAPTORS' ||
    archetype === 'RED' ||
    archetype === 'KRUGS' ||
    archetype === 'WOLVES' ||
    archetype === 'BLUE' ||
    archetype === 'GROMP'
  );
}

export function buildClearGuidePlan(
  pathingPlan: PathingPlan,
  skillOrder: SkillOrderPlan,
  macroPlan: MacroPlan,
  clearGuides: KaynClearGuidesFile
): ClearGuidePlan {
  const { timers, camps } = clearGuides;
  const q2Bonus =
    skillOrder.level3Choice === 'Q2_FAST_CLEAR' ? timers.q2ClearBonusSec : 0;
  const canContestScuttle = macroPlan.jungleMatchup.canFightEarly1v1;

  // Identify indices of actual jungle camps (1..6) for level-up and Smite scheduling
  const jungleCampStepIndices: number[] = [];
  pathingPlan.steps.forEach((step, idx) => {
    if (isJungleCamp(getCampArchetype(step.nodeId))) {
      jungleCampStepIndices.push(idx);
    }
  });

  // Smite 1: on camp 1 if Buff/Invade, else on camp 2 (when opening Raptors)
  const firstStepArchetype = pathingPlan.steps[0]
    ? getCampArchetype(pathingPlan.steps[0].nodeId)
    : 'BLUE';
  const smite1StepIdx =
    firstStepArchetype === 'RAPTORS' && jungleCampStepIndices[1] !== undefined
      ? jungleCampStepIndices[1]
      : (jungleCampStepIndices[0] ?? -1);

  // Smite 2: hold for Scuttle if 1v1 is contestable; otherwise spend on camp 6 (or 5) to speed tempo
  const scuttleStepIdx = pathingPlan.steps.findIndex(
    (s) => s.action === 'SCUTTLE'
  );
  const smite2CampStepIdx = !canContestScuttle
    ? (jungleCampStepIndices[5] ??
      jungleCampStepIndices[4] ??
      jungleCampStepIndices[jungleCampStepIndices.length - 1] ??
      -1)
    : -1;

  let cursorSec = timers.buffAndMinorSpawnSec;
  let campsCleared = 0;
  let currentLevel = 1;
  let sixthCampFinishSec: number | null = null;
  let firstCampFinishSec = timers.buffAndMinorSpawnSec + 14;

  // Distribute Q2 bonus across camps 4, 5, 6 (saving total q2ClearBonusSec = 5s)
  const bonusAtCamp = (campNumber: number): number => {
    if (q2Bonus <= 0) return 0;
    if (campNumber === 4) return Math.floor(q2Bonus / 3) + (q2Bonus % 3 >= 1 ? 1 : 0);
    if (campNumber === 5) return Math.floor(q2Bonus / 3) + (q2Bonus % 3 >= 2 ? 1 : 0);
    if (campNumber === 6) return Math.floor(q2Bonus / 3);
    return 0;
  };

  const steps: ClearStepExecution[] = pathingPlan.steps.map((step, idx) => {
    const archetype = getCampArchetype(step.nodeId);
    const guide = camps[archetype];
    const isCamp = isJungleCamp(archetype);

    if (idx > 0) {
      cursorSec += guide.travelSec;
    }

    // Respect Season 26 spawn timers (Gromp/Krugs spawn at 1:07; Scuttle at 2:55)
    if (archetype === 'GROMP' || archetype === 'KRUGS') {
      cursorSec = Math.max(cursorSec, timers.grompAndKrugsSpawnSec);
    } else if (archetype === 'SCUTTLE') {
      cursorSec = Math.max(cursorSec, timers.scuttleSpawnSec);
    }

    const startSec = cursorSec;
    let durationSec = guide.baseDurationSec;

    let skillUpHere: SpellSlot | null = null;
    if (isCamp) {
      campsCleared++;
      durationSec = Math.max(8, durationSec - bonusAtCamp(campsCleared));
      if (idx === smite1StepIdx || idx === smite2CampStepIdx) {
        // Smite shaves ~2s off buffed/final camp clear time
        durationSec = Math.max(8, durationSec - 2);
      }

      if (campsCleared === 1) {
        currentLevel = 2;
        skillUpHere = skillOrder.levels[1] ?? 'E';
        firstCampFinishSec = startSec + durationSec;
      } else if (campsCleared === 3) {
        currentLevel = 3;
        skillUpHere = skillOrder.levels[2] ?? 'Q';
      } else if (campsCleared === 6) {
        currentLevel = 4;
        skillUpHere = skillOrder.levels[3] ?? 'W';
      }
    }

    const finishSec = startSec + durationSec;
    if (isCamp && campsCleared === 6) {
      sixthCampFinishSec = finishSec;
    }
    cursorSec = finishSec;

    let smiteUsage: SmiteUsage = 'NONE';
    if (idx === smite1StepIdx) {
      smiteUsage = 'USE_SMITE_1';
    } else if (idx === smite2CampStepIdx) {
      smiteUsage = 'USE_SMITE_2';
    } else if (idx === scuttleStepIdx && canContestScuttle) {
      smiteUsage = 'HOLD_FOR_SCUTTLE';
    }

    const actionOverride = guide.actionNotes?.[step.action];
    const kitingTip = actionOverride ?? guide.kitingTip;

    return {
      stepNumber: step.stepNumber,
      nodeId: step.nodeId,
      targetStartTime: formatSecondsToTimer(startSec),
      targetFinishTime: formatSecondsToTimer(finishSec),
      levelAfterCamp: currentLevel,
      skillUpHere,
      smiteUsage,
      abilitiesToUse: guide.abilitiesToUse,
      kitingTip,
    };
  });

  const estimatedClearSec =
    sixthCampFinishSec ??
    Math.min(timers.scuttleSpawnSec - 5, firstCampFinishSec + 85);

  const firstRespawnBase =
    firstStepArchetype === 'RED' || firstStepArchetype === 'BLUE'
      ? timers.buffAndMinorSpawnSec + timers.buffRespawnSec
      : timers.buffAndMinorSpawnSec + timers.minorRespawnSec;
  const firstRespawnWindow =
    firstStepArchetype === 'RED' || firstStepArchetype === 'BLUE'
      ? `~${formatSecondsToTimer(firstRespawnBase)} (2.º camp ~${formatSecondsToTimer(timers.grompAndKrugsSpawnSec + timers.minorRespawnSec)})`
      : `~${formatSecondsToTimer(firstRespawnBase)}–${formatSecondsToTimer(firstRespawnBase + 5)}`;

  const summaryLines: [string, string] = [
    skillOrder.level3Choice === 'Q2_FAST_CLEAR'
      ? `Empezá con Q en ${formatSecondsToTimer(timers.buffAndMinorSpawnSec)} y subí Q2 en nivel 3 para cerrar los 6 campamentos en ~${formatSecondsToTimer(estimatedClearSec)} (antes del Cangrejo de ${formatSecondsToTimer(timers.scuttleSpawnSec)}).`
      : `Empezá con Q en ${formatSecondsToTimer(timers.buffAndMinorSpawnSec)} y subí W en nivel 3 para habilitar el gank/invade temprano con slow de 90%.`,
    canContestScuttle
      ? `Guardá el 2.º Smite para asegurar el Cangrejo de ${formatSecondsToTimer(timers.scuttleSpawnSec)} y planificá tu 2.º clear con el primer respawn (${firstRespawnWindow}).`
      : `Gastá el 2.º Smite en el cierre del clear para acelerar tempo y evitar 1v1 contra ${macroPlan.jungleMatchup.enemyJunglerName} en el Cangrejo de ${formatSecondsToTimer(timers.scuttleSpawnSec)}.`,
  ];

  return {
    summary: {
      seasonLabel: clearGuides.seasonLabel,
      campSpawnTime: formatSecondsToTimer(timers.buffAndMinorSpawnSec),
      grompKrugsSpawnTime: formatSecondsToTimer(timers.grompAndKrugsSpawnSec),
      scuttleSpawnTime: formatSecondsToTimer(timers.scuttleSpawnSec),
      firstCampRespawnWindow: firstRespawnWindow,
      estimatedClearTime: formatSecondsToTimer(estimatedClearSec),
      summaryLines,
    },
    steps,
  };
}
