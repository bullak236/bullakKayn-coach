import type {
  ChampionStaticData,
  DangerZoneAlert,
  EarlyGameTempo,
  EnemyKeyCooldown,
  EngineContext,
  JungleMatchupAnalysis,
  KaynForm,
  LaneGankScore,
  LaneId,
  MacroPlan,
  MapNodeId,
  MapSide,
  PathingPlan,
  PathingStep,
  ResolvedDraftParticipant,
  ScoreZeroToThree,
} from '@/engine/types';

const LANES: readonly LaneId[] = ['TOP', 'MID', 'BOT'] as const;

const championStaticMapCache = new WeakMap<
  readonly ChampionStaticData[],
  ReadonlyMap<number, ChampionStaticData>
>();

function getChampionStaticById(
  champions: readonly ChampionStaticData[]
): ReadonlyMap<number, ChampionStaticData> {
  const cached = championStaticMapCache.get(champions);
  if (cached) return cached;
  const built = new Map(champions.map((c) => [c.championId, c]));
  championStaticMapCache.set(champions, built);
  return built;
}

export function buildMacroAndPathingPlan(
  mapSide: MapSide,
  form: KaynForm,
  enemies: readonly ResolvedDraftParticipant[],
  allies: readonly ResolvedDraftParticipant[],
  context: Pick<EngineContext, 'champions' | 'weights' | 'mapNodes'>
): {
  macroPlan: MacroPlan;
  pathingPlan: PathingPlan;
} {
  const jungleMatchup = evaluateJungleMatchup(enemies);
  const {
    laneScores,
    priorityLane,
    easiestRawGankLane,
    earlyGameTempo,
    orbAlignmentNote,
  } = evaluateLaneMatrix(form, enemies, allies, context.weights.gankMatrix);

  const pathingPlan = constructPathingPlan({
    mapSide,
    form,
    priorityLane,
    orbAlignmentNote,
    jungleMatchup,
    laneScores,
    validNodes: context.mapNodes.nodes,
  });

  const teamfightPlan = buildTeamfightPlan(form, enemies);
  const enemyKeyCooldowns = buildEnemyKeyCooldowns(
    enemies,
    getChampionStaticById(context.champions)
  );

  void easiestRawGankLane;

  return {
    macroPlan: {
      jungleMatchup,
      laneScores,
      priorityLane,
      earlyGameTempo,
      orbAlignmentNote,
      teamfightPlan,
      enemyKeyCooldowns,
    },
    pathingPlan,
  };
}

function buildEnemyKeyCooldowns(
  enemies: readonly ResolvedDraftParticipant[],
  championsById: ReadonlyMap<number, ChampionStaticData>
): EnemyKeyCooldown[] {
  const scored: Array<{ priority: number; entry: EnemyKeyCooldown }> = [];

  for (const enemy of enemies) {
    const staticChamp = championsById.get(enemy.championId);
    if (!staticChamp || !staticChamp.spells || staticChamp.spells.length === 0) {
      continue;
    }

    const override = enemy.tags.keyThreatSpell;
    const targetSlot = override?.slot ?? 'R';
    const spell = staticChamp.spells.find((s) => s.slot === targetSlot);
    if (!spell || spell.cooldowns.length === 0) continue;

    const cooldownRank1 = spell.cooldowns[0] ?? 0;
    const cooldownMaxRank = spell.cooldowns[spell.cooldowns.length - 1] ?? cooldownRank1;
    if (cooldownRank1 <= 0) continue;

    const priority =
      (override ? 10 : 0) +
      (enemy.tags.ccReliability === 'POINT_AND_CLICK' ? 4 : 0) +
      enemy.tags.hardCcScore * 2 +
      enemy.tags.shieldScore;

    const windowNote =
      override?.note ??
      `Definitiva de ${enemy.name} (${spell.name}): respetá su ventana antes de comprometer tu entrada o usá R para esquivarla.`;

    scored.push({
      priority,
      entry: {
        championId: enemy.championId,
        championName: enemy.name,
        championIconUrl: enemy.iconUrl,
        role: enemy.role,
        slot: spell.slot,
        spellName: spell.name,
        spellIconUrl: spell.iconUrl,
        cooldownRank1,
        cooldownMaxRank,
        windowNote,
      },
    });
  }

  return scored
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 4)
    .map((x) => x.entry);
}

function evaluateJungleMatchup(
  enemies: readonly ResolvedDraftParticipant[]
): JungleMatchupAnalysis {
  const enemyJg =
    enemies.find((e) => e.role === 'JUNGLE') ?? enemies[1] ?? enemies[0]!;
  const threatLevel: ScoreZeroToThree = enemyJg.tags.earlyJgThreat ?? 1;
  const canFightEarly1v1 = threatLevel <= 1;
  const canInvadeRaptors = threatLevel === 0;

  let summary: string;
  if (threatLevel === 3) {
    summary = `Peligro alto 1v1 (niveles 1–5) contra ${enemyJg.name}: Kayn base pierde el duelo directo en río e invades. Iniciá sin leash para ocultar ruta, hacé full clear limpio y evitá pelear el primer cangrejo sin prioridad aliada.`;
  } else if (threatLevel === 2) {
    summary = `Desventaja 1v1 temprana contra ${enemyJg.name}: no fuerces peleas aisladas antes de nivel 4/ítems; jugá a contra-gankear o pathear hacia la línea opuesta.`;
  } else if (threatLevel === 0) {
    summary = `Ventaja de tempo temprano frente a ${enemyJg.name}: su nivel 1–3 es débil y no puede castigarte. Podés iniciar agresivo robando sus Picuchillos con Q o presionar doble cangrejo.`;
  } else {
    summary = `Duelo 1v1 parejo niveles 1–4 contra ${enemyJg.name}: priorizá eficiencia de campamentos con Q y peleá cangrejo solo si tus líneas cercanas rotan primero.`;
  }

  return {
    enemyJunglerName: enemyJg.name,
    enemyJunglerId: enemyJg.championId,
    threatLevel,
    canFightEarly1v1,
    canInvadeRaptors,
    summary,
  };
}

function evaluateLaneMatrix(
  form: KaynForm,
  enemies: readonly ResolvedDraftParticipant[],
  allies: readonly ResolvedDraftParticipant[],
  w: EngineContext['weights']['gankMatrix']
): {
  laneScores: Record<LaneId, LaneGankScore>;
  priorityLane: LaneId;
  easiestRawGankLane: LaneId;
  earlyGameTempo: EarlyGameTempo;
  orbAlignmentNote: string;
} {
  const targetOrb: 'BLUE' | 'RED' = form === 'BLUE' ? 'BLUE' : 'RED';
  const oppositeOrb: 'BLUE' | 'RED' = targetOrb === 'BLUE' ? 'RED' : 'BLUE';

  const scoresMap = {} as Record<LaneId, LaneGankScore>;
  const rawEaseMap = {} as Record<LaneId, number>;

  for (const lane of LANES) {
    const laneEnemies = enemies.filter((e) =>
      lane === 'BOT'
        ? e.role === 'ADC' || e.role === 'SUPPORT'
        : e.role === lane
    );
    const laneAllies = allies.filter((a) =>
      lane === 'BOT'
        ? a.role === 'ADC' || a.role === 'SUPPORT'
        : a.role === lane
    );

    const avgLowMobility =
      laneEnemies.length > 0
        ? laneEnemies.reduce((sum, e) => sum + (3 - e.tags.mobilityScore), 0) /
          laneEnemies.length
        : 1.5;

    const squishyRatio =
      laneEnemies.length > 0
        ? laneEnemies.filter((e) => e.tags.durability === 'SQUISHY').length /
          laneEnemies.length
        : 0.5;

    const duoTargetBonus = lane === 'BOT' && laneEnemies.length >= 2 ? 0.6 : 0;
    const vulnerabilityUnits = avgLowMobility + squishyRatio * 1.0 + duoTargetBonus;

    const allySetupUnits =
      laneAllies.length > 0
        ? Math.max(...laneAllies.map((a) => a.tags.gankSetupScore))
        : w.defaultNeutralAllySetup;

    const rawGankEase =
      vulnerabilityUnits * w.enemyVulnerability + allySetupUnits * w.allySetup;
    rawEaseMap[lane] = rawGankEase;

    const directOrbMatches = laneEnemies.filter(
      (e) => e.orbProfile === targetOrb
    ).length;
    const flexibleMatches = laneEnemies.filter(
      (e) =>
        e.orbProfile === 'TRANSFORMER' ||
        (targetOrb === 'RED' && e.orbProfile === 'KAYLE_SCALING')
    ).length;
    const allOpposite =
      laneEnemies.length > 0 &&
      laneEnemies.every((e) => e.orbProfile === oppositeOrb);

    let orbTerm = 0;
    if (directOrbMatches >= 2) {
      orbTerm = w.orbAlignmentBonus + 1.2;
    } else if (directOrbMatches === 1) {
      orbTerm = w.orbAlignmentBonus;
    } else if (flexibleMatches >= 1) {
      orbTerm = 1.0;
    } else if (allOpposite) {
      orbTerm = w.orbMismatchPenalty;
    }

    const finalScore = Number(Math.max(0, rawGankEase + orbTerm).toFixed(1));
    const enemyNames = laneEnemies.map((e) => e.name);
    const orbProfiles = laneEnemies.map((e) => e.orbProfile);

    const orbTagText =
      directOrbMatches > 0
        ? `orbes ${targetOrb === 'BLUE' ? 'azules' : 'rojos'} ideales`
        : allOpposite
          ? `orbes opuestos (${oppositeOrb === 'BLUE' ? 'azules' : 'rojos'})`
          : 'orbes mixtos/variables';

    scoresMap[lane] = {
      lane,
      score: finalScore,
      orbProfiles,
      enemyNames,
      allySetupScore: Number(allySetupUnits.toFixed(1)),
      summary: `${enemyNames.join(' + ')}: ${orbTagText}, setup aliado ${allySetupUnits.toFixed(1)}/3.`,
    };
  }

  const sortedByTotal = [...LANES].sort(
    (a, b) => scoresMap[b].score - scoresMap[a].score
  );
  const sortedByRawEase = [...LANES].sort(
    (a, b) => rawEaseMap[b] - rawEaseMap[a]
  );

  const priorityLane = sortedByTotal[0]!;
  const easiestRawGankLane = sortedByRawEase[0]!;
  const topScore = scoresMap[priorityLane].score;

  const earlyGameTempo: EarlyGameTempo =
    topScore >= w.permaGankThreshold
      ? 'PERMA_GANK'
      : topScore <= w.powerFarmThreshold
        ? 'POWER_FARM'
        : 'BALANCED_TEMPO';

  const orbColorWord = targetOrb === 'BLUE' ? 'azules' : 'rojos';
  let orbAlignmentNote: string;

  if (easiestRawGankLane !== priorityLane) {
    orbAlignmentNote = `Atención de Tempo: ${easiestRawGankLane} (${scoresMap[easiestRawGankLane].enemyNames.join('/')}) tiene gank fácil pero entrega orbes opuestos; priorizá ${priorityLane} (${scoresMap[priorityLane].enemyNames.join(' + ')}) para cargar orbes ${orbColorWord} de tu forma óptima.`;
  } else {
    const priorityMatchesOrb = scoresMap[priorityLane].orbProfiles.some(
      (o) =>
        o === targetOrb ||
        o === 'TRANSFORMER' ||
        (targetOrb === 'RED' && o === 'KAYLE_SCALING')
    );
    if (priorityMatchesOrb) {
      orbAlignmentNote = `Alineación perfecta en ${priorityLane}: gankear a ${scoresMap[priorityLane].enemyNames.join(' + ')} combina la mayor vulnerabilidad del mapa con orbes ${orbColorWord} directos.`;
    } else {
      orbAlignmentNote = `Todas las líneas fáciles entregan orbes opuestos: usá ${priorityLane} solo por oro/ventaja y buscá escaramuzas puntuales donde salgan orbes ${orbColorWord} cerca del minuto 8–10.`;
    }
  }

  return {
    laneScores: scoresMap,
    priorityLane,
    easiestRawGankLane,
    earlyGameTempo,
    orbAlignmentNote,
  };
}

function constructPathingPlan(params: {
  mapSide: MapSide;
  form: KaynForm;
  priorityLane: LaneId;
  orbAlignmentNote: string;
  jungleMatchup: JungleMatchupAnalysis;
  laneScores: Record<LaneId, LaneGankScore>;
  validNodes: EngineContext['mapNodes']['nodes'];
}): PathingPlan {
  const {
    mapSide,
    priorityLane,
    orbAlignmentNote,
    jungleMatchup,
    laneScores,
    validNodes,
  } = params;

  const targetNames = laneScores[priorityLane].enemyNames.join(' + ');
  const targetLaneNode: MapNodeId =
    priorityLane === 'TOP'
      ? 'LANE_TOP'
      : priorityLane === 'MID'
        ? 'LANE_MID'
        : 'LANE_BOT';

  const dangerZones: DangerZoneAlert[] = [];
  let routeName: string;
  let rawSteps: Array<{
    nodeId: MapNodeId;
    action: PathingStep['action'];
    note: string;
  }>;

  // Archetype 4: Aggressive Enemy Raptors Invade (when enemy jungler has earlyJgThreat === 0)
  if (jungleMatchup.canInvadeRaptors) {
    routeName = `Invade Picuchillos Enemigos -> Presión ${priorityLane}`;
    const scuttleNode: MapNodeId =
      priorityLane === 'TOP' ? 'TOP_SCUTTLE' : 'BOT_SCUTTLE';

    if (mapSide === 'BLUE_SIDE') {
      rawSteps = [
        {
          nodeId: 'RED_RAPTORS',
          action: 'INVADE',
          note: `Start sin leash con Q en Picuchillos enemigos castigando el nivel 1 débil de ${jungleMatchup.enemyJunglerName}.`,
        },
        {
          nodeId: 'RED_RED',
          action: 'INVADE',
          note: `Robar Buff Rojo rival con Smite si tenés confirmación de que ${jungleMatchup.enemyJunglerName} abrió en su Azul.`,
        },
        {
          nodeId: 'BLUE_BLUE',
          action: 'CLEAR',
          note: 'Asegurar tu propio Buff Azul al cruzar río.',
        },
        {
          nodeId: 'BLUE_GROMP',
          action: 'CLEAR',
          note: 'Limpiar Gromp manteniendo ventaja de experiencia.',
        },
        {
          nodeId: 'BLUE_WOLVES',
          action: 'CLEAR',
          note: 'Bajar limpiando Lobos con doble Q.',
        },
        {
          nodeId: 'BLUE_RAPTORS',
          action: 'CLEAR',
          note: 'Limpiar tus Picuchillos antes de salir a río.',
        },
        {
          nodeId: scuttleNode,
          action: 'SCUTTLE',
          note: 'Controlar cangrejo con ventaja de tempo.',
        },
        {
          nodeId: targetLaneNode,
          action: 'GANK',
          note: `Entrar con E por muro sobre ${targetNames} para cosechar orbes.`,
        },
      ];
    } else {
      rawSteps = [
        {
          nodeId: 'BLUE_RAPTORS',
          action: 'INVADE',
          note: `Start agresivo con Q en Picuchillos rivales explotando el early pasivo de ${jungleMatchup.enemyJunglerName}.`,
        },
        {
          nodeId: 'BLUE_RED',
          action: 'INVADE',
          note: `Disputar/robar Buff Rojo si ${jungleMatchup.enemyJunglerName} inició en su cuadrante superior.`,
        },
        {
          nodeId: 'RED_BLUE',
          action: 'CLEAR',
          note: 'Replegar con E hacia tu Buff Azul.',
        },
        {
          nodeId: 'RED_GROMP',
          action: 'CLEAR',
          note: 'Asegurar Gromp para sostener maná y vida.',
        },
        {
          nodeId: 'RED_WOLVES',
          action: 'CLEAR',
          note: 'Subir limpiando Lobos.',
        },
        {
          nodeId: 'RED_RAPTORS',
          action: 'CLEAR',
          note: 'Limpiar tus Picuchillos en transición.',
        },
        {
          nodeId: scuttleNode,
          action: 'SCUTTLE',
          note: 'Tomar cangrejo sin oposición 1v1.',
        },
        {
          nodeId: targetLaneNode,
          action: 'GANK',
          note: `Buscar gank por muro en ${priorityLane} (${targetNames}).`,
        },
      ];
    }
  } else if (priorityLane === 'MID') {
    // Archetype 3: Raptors Start -> Level 3 Mid Tempo Transition -> Full Clear
    routeName = 'Start Picuchillos -> Transición Nivel 3 Mid';
    if (mapSide === 'BLUE_SIDE') {
      rawSteps = [
        {
          nodeId: 'BLUE_RAPTORS',
          action: 'START',
          note: 'Abrir en Picuchillos sin leash (limpieza en 2 Qs sin revelar ruta).',
        },
        {
          nodeId: 'BLUE_KRUGS',
          action: 'CLEAR',
          note: 'Cruzar muro con E hacia Krugs.',
        },
        {
          nodeId: 'BLUE_RED',
          action: 'CLEAR',
          note: 'Tomar Buff Rojo alcanzando nivel 3 con rojo activo.',
        },
        {
          nodeId: 'LANE_MID',
          action: 'GANK',
          note: `Ventana de gank nivel 3 por muro lateral sobre ${targetNames} para raspar primeros orbes.`,
        },
        {
          nodeId: 'BLUE_WOLVES',
          action: 'CLEAR',
          note: 'Continuar limpieza hacia tu cuadrante superior.',
        },
        {
          nodeId: 'BLUE_BLUE',
          action: 'CLEAR',
          note: 'Asegurar Buff Azul.',
        },
        {
          nodeId: 'BLUE_GROMP',
          action: 'CLEAR',
          note: 'Cerrar Gromp para nivel 4.',
        },
        {
          nodeId: 'TOP_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Tomar Cangrejo Superior antes de resetear.'
            : `Tomar solo con visión; no pelear 1v1 a ${jungleMatchup.enemyJunglerName}.`,
        },
      ];
      if (!jungleMatchup.canFightEarly1v1) {
        dangerZones.push({
          nodeId: 'TOP_SCUTTLE',
          reason: `${jungleMatchup.enemyJunglerName} gana el 1v1 en río si coinciden en Cangrejo Superior.`,
        });
      }
    } else {
      rawSteps = [
        {
          nodeId: 'RED_RAPTORS',
          action: 'START',
          note: 'Abrir en Picuchillos sin leash con Q.',
        },
        {
          nodeId: 'RED_KRUGS',
          action: 'CLEAR',
          note: 'Cruzar muro hacia Krugs superiores.',
        },
        {
          nodeId: 'RED_RED',
          action: 'CLEAR',
          note: 'Completar Buff Rojo para nivel 3.',
        },
        {
          nodeId: 'LANE_MID',
          action: 'GANK',
          note: `Presionar Mid (${targetNames}) en transición entre cuadrantes.`,
        },
        {
          nodeId: 'RED_WOLVES',
          action: 'CLEAR',
          note: 'Bajar hacia Lobos.',
        },
        {
          nodeId: 'RED_BLUE',
          action: 'CLEAR',
          note: 'Asegurar Buff Azul.',
        },
        {
          nodeId: 'RED_GROMP',
          action: 'CLEAR',
          note: 'Cerrar Gromp en nivel 4.',
        },
        {
          nodeId: 'BOT_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Asegurar Cangrejo Inferior.'
            : `Evitar duelo aislado en río contra ${jungleMatchup.enemyJunglerName}.`,
        },
      ];
      if (!jungleMatchup.canFightEarly1v1) {
        dangerZones.push({
          nodeId: 'BOT_SCUTTLE',
          reason: `${jungleMatchup.enemyJunglerName} tiene ventaja 1v1 temprana en Cangrejo Inferior.`,
        });
      }
    }
  } else if (priorityLane === 'TOP') {
    // Archetype 2: Full Clear Bot-to-Top ending on TOP_SCUTTLE -> LANE_TOP
    routeName = 'Full Clear Bot-to-Top hacia Orbes en Top';
    if (mapSide === 'BLUE_SIDE') {
      rawSteps = [
        {
          nodeId: 'BLUE_RAPTORS',
          action: 'START',
          note: 'Inicio sin leash en Picuchillos para no delatar que patheás hacia Top.',
        },
        {
          nodeId: 'BLUE_KRUGS',
          action: 'CLEAR',
          note: 'Saltar muro con E hacia Krugs.',
        },
        {
          nodeId: 'BLUE_RED',
          action: 'CLEAR',
          note: 'Limpiar Buff Rojo.',
        },
        {
          nodeId: 'BLUE_WOLVES',
          action: 'CLEAR',
          note: 'Subir a Lobos camino a Top.',
        },
        {
          nodeId: 'BLUE_BLUE',
          action: 'CLEAR',
          note: 'Limpiar Buff Azul arrastrándolo hacia Gromp.',
        },
        {
          nodeId: 'BLUE_GROMP',
          action: 'CLEAR',
          note: 'Cerrar nivel 4 (~3:15) pegado a Top.',
        },
        {
          nodeId: 'TOP_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Asegurar Cangrejo Superior.'
            : `Revisar posición de ${jungleMatchup.enemyJunglerName}; ceder cangrejo si no hay prioridad.`,
        },
        {
          nodeId: 'LANE_TOP',
          action: 'GANK',
          note: `Entrar por tri-bush o muro largo con E sobre ${targetNames}.`,
        },
      ];
    } else {
      rawSteps = [
        {
          nodeId: 'RED_BLUE',
          action: 'START',
          note: 'Inicio sin leash en Buff Azul inferior para pathear limpio hacia Top.',
        },
        {
          nodeId: 'RED_GROMP',
          action: 'CLEAR',
          note: 'Limpiar Gromp nivel 2 con E.',
        },
        {
          nodeId: 'RED_WOLVES',
          action: 'CLEAR',
          note: 'Subir limpiando Lobos.',
        },
        {
          nodeId: 'RED_RAPTORS',
          action: 'CLEAR',
          note: 'Barrer Picuchillos con doble Q.',
        },
        {
          nodeId: 'RED_RED',
          action: 'CLEAR',
          note: 'Tomar Buff Rojo.',
        },
        {
          nodeId: 'RED_KRUGS',
          action: 'CLEAR',
          note: 'Cerrar nivel 4 en Krugs al lado de Top.',
        },
        {
          nodeId: 'TOP_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Controlar Cangrejo Superior.'
            : `No pelear 1v1 en río contra ${jungleMatchup.enemyJunglerName} sin tu Top.`,
        },
        {
          nodeId: 'LANE_TOP',
          action: 'GANK',
          note: `Gank nivel 4 por detrás del muro sobre ${targetNames}.`,
        },
      ];
    }

    if (!jungleMatchup.canFightEarly1v1) {
      dangerZones.push({
        nodeId: 'TOP_SCUTTLE',
        reason: `Peligro 1v1 niveles 3–4 contra ${jungleMatchup.enemyJunglerName}; evitá pelear este cangrejo a ciegas.`,
      });
    }
  } else {
    // Archetype 1: Full Clear Top-to-Bot ending on BOT_SCUTTLE -> LANE_BOT
    routeName = 'Full Clear Top-to-Bot hacia Orbes en Bot';
    if (mapSide === 'BLUE_SIDE') {
      rawSteps = [
        {
          nodeId: 'BLUE_BLUE',
          action: 'START',
          note: 'Inicio sin leash en Buff Azul superior para bajar directo hacia Bot sin revelar posición.',
        },
        {
          nodeId: 'BLUE_GROMP',
          action: 'CLEAR',
          note: 'Cruzar a Gromp nivel 2.',
        },
        {
          nodeId: 'BLUE_WOLVES',
          action: 'CLEAR',
          note: 'Limpiar Lobos arrastrando hacia mitad de mapa.',
        },
        {
          nodeId: 'BLUE_RAPTORS',
          action: 'CLEAR',
          note: 'Barrer Picuchillos en 2 Qs.',
        },
        {
          nodeId: 'BLUE_RED',
          action: 'CLEAR',
          note: 'Asegurar Buff Rojo antes de bajar.',
        },
        {
          nodeId: 'BLUE_KRUGS',
          action: 'CLEAR',
          note: 'Cerrar nivel 4 completo (~3:15) al lado de Bot.',
        },
        {
          nodeId: 'BOT_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Tomar Cangrejo Inferior antes o después del gank.'
            : `Precaución en río: no pelees 1v1 contra ${jungleMatchup.enemyJunglerName} sin prioridad de Bot/Mid.`,
        },
        {
          nodeId: 'LANE_BOT',
          action: 'GANK',
          note: `Flanquear con E atravesando el muro grueso hacia ${targetNames} para doble cosecha de orbes.`,
        },
      ];
    } else {
      rawSteps = [
        {
          nodeId: 'RED_RED',
          action: 'START',
          note: 'Inicio sin leash en Buff Rojo superior para pathear de Top hacia Bot.',
        },
        {
          nodeId: 'RED_KRUGS',
          action: 'CLEAR',
          note: 'Saltar muro hacia Krugs nivel 2.',
        },
        {
          nodeId: 'RED_RAPTORS',
          action: 'CLEAR',
          note: 'Limpiar Picuchillos bajando hacia tu cuadrante azul.',
        },
        {
          nodeId: 'RED_WOLVES',
          action: 'CLEAR',
          note: 'Limpiar Lobos en ruta.',
        },
        {
          nodeId: 'RED_BLUE',
          action: 'CLEAR',
          note: 'Tomar Buff Azul.',
        },
        {
          nodeId: 'RED_GROMP',
          action: 'CLEAR',
          note: 'Cerrar nivel 4 en Gromp pegado a Bot.',
        },
        {
          nodeId: 'BOT_SCUTTLE',
          action: 'SCUTTLE',
          note: jungleMatchup.canFightEarly1v1
            ? 'Asegurar Cangrejo Inferior.'
            : `Respetar el 1v1 de ${jungleMatchup.enemyJunglerName} si coincide en río inferior.`,
        },
        {
          nodeId: 'LANE_BOT',
          action: 'GANK',
          note: `Entrar por muro de tri-bush con E sobre ${targetNames}.`,
        },
      ];
    }

    if (!jungleMatchup.canFightEarly1v1) {
      dangerZones.push({
        nodeId: 'BOT_SCUTTLE',
        reason: `Peligro 1v1 niveles 3–4: ${jungleMatchup.enemyJunglerName} gana el duelo temprano en río si ambos pathean hacia Bot.`,
      });
    }
  }

  const steps: PathingStep[] = rawSteps.map((s, idx) => {
    if (!validNodes[s.nodeId]) {
      throw new Error(`Invalid MapNodeId "${s.nodeId}" generated in PathingPlan`);
    }
    return {
      stepNumber: idx + 1,
      nodeId: s.nodeId,
      action: s.action,
      note: s.note,
    };
  });

  return {
    mapSide,
    routeName,
    steps,
    priorityLane,
    orbAlignmentNote,
    dangerZones,
  };
}

function buildTeamfightPlan(
  form: KaynForm,
  enemies: readonly ResolvedDraftParticipant[]
): [string, string, string] {
  const squishies = enemies.filter((e) => e.tags.durability === 'SQUISHY');
  const frontliners = enemies.filter(
    (e) => e.tags.durability === 'TANK' || e.tags.durability === 'BRUISER'
  );
  const pointAndClick = enemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  );
  const reliableCc = enemies.filter((e) => e.tags.hardCcScore >= 2);

  const primaryTargets =
    squishies.length > 0
      ? squishies.map((e) => e.name).join(', ')
      : enemies.slice(0, 2).map((e) => e.name).join(', ');
  const highestHpTargets =
    frontliners.length > 0
      ? frontliners.map((e) => e.name).join(', ')
      : enemies[0]!.name;
  const ccThreats =
    pointAndClick.length > 0
      ? `el CC point-and-click de ${pointAndClick.map((e) => e.name).join(', ')}`
      : reliableCc.length > 0
        ? `las iniciaciones de ${reliableCc.map((e) => e.name).join(', ')}`
        : 'el foco inicial enemigo';

  if (form === 'BLUE') {
    return [
      `Nunca inicies de frente: rodeá con E por muros laterales buscando ángulo directo de W + Q sobre ${primaryTargets}.`,
      `Guardá la R para esquivar daño crítico/CC tras tu primer combo y reiniciar los 3s de daño mágico adicional de la pasiva.`,
      `Esperá a que se gaste ${ccThreats} (o entrá con Filo de la Noche activo) antes de comprometer tu Q hacia adentro.`,
    ];
  }

  if (form === 'PURPLE') {
    return [
      `Jugá segunda entrada explosiva: buscá impactar W en línea sobre ${primaryTargets} aprovechando el slow de Cicloespada/Serylda.`,
      `Si bajás del 35% de vida, lanzá R sobre ${highestHpTargets} para curarte de golpe con el alto escalado de AD adicional.`,
      `Respetá ${ccThreats}: llevás menos resistencias que Rhaast tanque, así que esquivá el primer bloqueo con R o entrando en segundo tiempo.`,
    ];
  }

  // RED (Rhaast Bruiser)
  return [
    `Peleá de frente a atrás aplicando Cuchilla Oscura y derribo de W sobre ${highestHpTargets} mientras protegés o acompañás a tu equipo.`,
    `Retené la R hasta bajar al 25–35% de vida y usala siempre sobre el objetivo con más vida máxima (${highestHpTargets}) para reiniciar tu barra entera.`,
    `Atento a ${ccThreats}: no te quedes sin Q ni en medio del CC enemigo con la R disponible sin haber tocado antes a un campeón.`,
  ];
}
