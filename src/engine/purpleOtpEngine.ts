import { buildFirstBackPlan } from '@/engine/buildEngine';
import { buildClearGuidePlan } from '@/engine/clearGuideEngine';
import { buildMacroAndPathingPlan } from '@/engine/macroCoach';
import { evaluatePatchGuardian } from '@/engine/patchGuardian';
import { buildRunePlaybookSummary } from '@/engine/runePlaybookEngine';
import {
  ALL_ROLES,
  resolveAllyParticipants,
  resolveEnemyRoles,
  resolvePartialRoles,
} from '@/engine/roleResolver';
import { buildSkillOrderPlan } from '@/engine/skillOrderEngine';
import type {
  BuildAlternative,
  BuildSlotRecommendation,
  DraftAnalysisResult,
  DraftInput,
  EngineContext,
  FormRecommendation,
  ItemStaticData,
  MacroPlan,
  MapSide,
  OrderedBuildPlan,
  OtpBuildFitRating,
  OtpBuildVerdict,
  PathingPlan,
  ResolvedDraftParticipant,
  RunePageRecommendation,
  RuneStaticData,
} from '@/engine/types';

/**
 * Closed item pool strictly matching Cesaroxx#TNBHD & Void#steeI (LAN High-Elo Purple Kayn OTPs).
 * No item outside this pool may ever be selected or suggested as an alternative in PURPLE_OTP mode.
 */
export const PURPLE_OTP_CLOSED_POOL: ReadonlySet<number> = new Set([
  1103, // Mosstomper Seedling (Huevo Verde)
  6699, // Voltaic Cyclosword
  3179, // Umbral Glaive
  3047, // Plated Steelcaps
  3111, // Mercury's Treads
  3158, // Ionian Boots of Lucidity
  3009, // Boots of Swiftness
  6692, // Eclipse
  6695, // Serpent's Fang
  3036, // Lord Dominik's Regards
  3033, // Mortal Reminder
  6333, // Death's Dance
  3065, // Spirit Visage
  3814, // Edge of Night
]);

function requirePoolItem(
  itemsById: ReadonlyMap<number, ItemStaticData>,
  id: number
): ItemStaticData {
  if (!PURPLE_OTP_CLOSED_POOL.has(id)) {
    throw new Error(`Item ${id} is outside PURPLE_OTP_CLOSED_POOL`);
  }
  const found = itemsById.get(id);
  if (!found) {
    throw new Error(`Required PURPLE_OTP item ${id} missing from patch catalog`);
  }
  return found;
}

function makeSlot(
  itemsById: ReadonlyMap<number, ItemStaticData>,
  chosenId: number,
  reason: string,
  altSpecs: ReadonlyArray<{ itemId: number; reason: string }>,
  alreadyPicked: Set<number>
): BuildSlotRecommendation {
  const chosen = requirePoolItem(itemsById, chosenId);
  alreadyPicked.add(chosen.id);
  const alternatives: BuildAlternative[] = [];
  for (const spec of altSpecs) {
    if (alternatives.length >= 2) break;
    if (spec.itemId === chosen.id || !PURPLE_OTP_CLOSED_POOL.has(spec.itemId)) continue;
    const altItem = itemsById.get(spec.itemId);
    if (!altItem) continue;
    alternatives.push({
      itemId: altItem.id,
      itemName: altItem.name,
      iconUrl: altItem.iconUrl,
      totalGold: altItem.totalGold,
      reason: spec.reason,
    });
  }
  return {
    itemId: chosen.id,
    itemName: chosen.name,
    iconUrl: chosen.iconUrl,
    totalGold: chosen.totalGold,
    reason,
    alternatives,
  };
}

function resolvePartialEnemiesForOtp(
  input: DraftInput,
  context: EngineContext
): ResolvedDraftParticipant[] {
  if (input.enemies.length === 0) return [];
  if (input.enemies.length === 5) {
    return resolveEnemyRoles(
      input.enemies as [
        typeof input.enemies[number],
        typeof input.enemies[number],
        typeof input.enemies[number],
        typeof input.enemies[number],
        typeof input.enemies[number],
      ],
      context
    );
  }

  const champById = new Map(context.champions.map((c) => [c.championId, c]));
  const locks: Record<number, ResolvedDraftParticipant['role']> = {};
  const candidates = [];
  for (const slot of input.enemies) {
    const champ = champById.get(slot.championId);
    if (!champ) continue;
    candidates.push({
      championId: champ.championId,
      key: champ.key,
      roles: champ.roles,
      attackRange: champ.attackRange,
    });
    if (slot.role) locks[champ.championId] = slot.role;
  }

  const assigned = resolvePartialRoles(
    candidates,
    context.championTags,
    locks,
    ALL_ROLES
  );

  const resolved: ResolvedDraftParticipant[] = [];
  for (const role of ALL_ROLES) {
    const hit = assigned[role];
    if (!hit) continue;
    const champ = champById.get(hit.championId)!;
    const tags = context.championTags[champ.key] ?? {
      durability: 'BRUISER' as const,
      hpStacking: 1 as const,
      armorStacking: 1 as const,
      hardCcScore: 1 as const,
      ccReliability: 'SKILLSHOT' as const,
      mobilityScore: 1 as const,
      shieldScore: 0 as const,
      healingScore: 0 as const,
      gankSetupScore: 1 as const,
      earlyJgThreat: 1 as const,
      damageProfile: 'AD' as const,
      roleWeights: {},
    };
    resolved.push({
      championId: champ.championId,
      key: champ.key,
      name: champ.name,
      iconUrl: champ.iconUrl,
      attackRange: champ.attackRange,
      role,
      roleLockedByUser: hit.roleLockedByUser,
      orbProfile: tags.orbProfileOverride ?? champ.orbProfile,
      tags,
    });
  }
  return resolved;
}

function buildOtpDefaultPathing(mapSide: MapSide): {
  macroPlan: MacroPlan;
  pathingPlan: PathingPlan;
} {
  const isBlue = mapSide === 'BLUE_SIDE';
  const pathingPlan: PathingPlan = {
    mapSide,
    routeName: isBlue
      ? 'Full Clear Top → Bot (Base OTP Morado)'
      : 'Full Clear Top → Bot (Lado Rojo · Base OTP)',
    steps: isBlue
      ? [
          { stepNumber: 1, nodeId: 'BLUE_BLUE', action: 'START', note: 'Abrí sin leash con Q pegada al muro.' },
          { stepNumber: 2, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Subí E al cerrar Blue y cruzá hacia Gromp.' },
          { stepNumber: 3, nodeId: 'BLUE_WOLVES', action: 'CLEAR', note: 'Arrastrá lobos al centro antes de la segunda Q.' },
          { stepNumber: 4, nodeId: 'BLUE_RAPTORS', action: 'CLEAR', note: 'Q al centro + segunda Q contra el muro.' },
          { stepNumber: 5, nodeId: 'BLUE_RED', action: 'CLEAR', note: 'Curate con E si bajás de vida.' },
          { stepNumber: 6, nodeId: 'BLUE_KRUGS', action: 'CLEAR', note: 'Cerrá nivel 4 antes del Cangrejo.' },
          { stepNumber: 7, nodeId: 'BOT_SCUTTLE', action: 'SCUTTLE', note: 'Cargá rivals en bot si hay ventana, sino reset.' },
        ]
      : [
          { stepNumber: 1, nodeId: 'RED_RAPTORS', action: 'START', note: 'Inicio rápido sin leash para nivel 4 limpio.' },
          { stepNumber: 2, nodeId: 'RED_KRUGS', action: 'CLEAR', note: 'Cruzá con E desde el muro hacia Krugs.' },
          { stepNumber: 3, nodeId: 'RED_RED', action: 'CLEAR', note: 'Cancelá dash de Q pegado a la pared.' },
          { stepNumber: 4, nodeId: 'RED_WOLVES', action: 'CLEAR', note: 'Arrastrá hacia el lado azul.' },
          { stepNumber: 5, nodeId: 'RED_BLUE', action: 'CLEAR', note: 'Sostené HP con Sobre la Marcha y E.' },
          { stepNumber: 6, nodeId: 'RED_GROMP', action: 'CLEAR', note: 'Cerrá full clear para buscar el pico de Voltaica/Guja.' },
          { stepNumber: 7, nodeId: 'TOP_SCUTTLE', action: 'SCUTTLE', note: 'Tomá cangrejo o reseteá con oro para Espada Larga / Botas.' },
        ],
    priorityLane: isBlue ? 'BOT' : 'TOP',
    orbAlignmentNote:
      'Cargá los 5 rivales para que el motor ajuste línea prioritaria y alertas 1v1 en río.',
    dangerZones: [],
  };

  const macroPlan: MacroPlan = {
    jungleMatchup: {
      enemyJunglerName: 'Rival sin cargar',
      enemyJunglerId: 0,
      threatLevel: 1,
      canFightEarly1v1: false,
      canInvadeRaptors: true,
      summary:
        'Modo OTP Morado base: priorizá full clear con Huevo Verde (1103) y llegá al primer ítem de Letalidad antes de forzar peleas largas.',
    },
    laneScores: {
      TOP: {
        lane: 'TOP',
        score: 50,
        orbProfiles: [],
        enemyNames: [],
        allySetupScore: 1,
        summary: 'Cargá los rivales para evaluar prioridad real de Top.',
      },
      MID: {
        lane: 'MID',
        score: 50,
        orbProfiles: [],
        enemyNames: [],
        allySetupScore: 1,
        summary: 'Cargá los rivales para evaluar prioridad real de Mid.',
      },
      BOT: {
        lane: 'BOT',
        score: 55,
        orbProfiles: [],
        enemyNames: [],
        allySetupScore: 1,
        summary: 'Cargá los rivales para evaluar prioridad real de Bot.',
      },
    },
    priorityLane: pathingPlan.priorityLane,
    earlyGameTempo: 'BALANCED_TEMPO',
    orbAlignmentNote: pathingPlan.orbAlignmentNote,
    teamfightPlan: [
      'Con Huevo Verde (1103) y Sobre la Marcha entrás por flanco con E → básico energizado → W → Q.',
      'No te comas CC inicial: usá Eclipse/Colmillo + Última Batalla y R para resetear vida en el medio del fight.',
      'Cargá los 5 rivales para ajustar botas, anti-escudos, anti-curación y cooldowns clave.',
    ],
    enemyKeyCooldowns: [],
  };

  return { macroPlan, pathingPlan };
}

function evaluateOtpVerdict(
  enemies: readonly ResolvedDraftParticipant[],
  chosenFirstCoreId: number,
  chosenSecondCoreId: number,
  chosenPenId: number,
  chosenBootsId: number,
  useCosmicInsight: boolean
): OtpBuildVerdict {
  if (enemies.length === 0) {
    return {
      fitRating: 'VIABLE',
      headline: 'Plantilla base OTP Morado (Cesaroxx#TNBHD / Void#steeI)',
      whyItWorks: [
        'Huevo Verde (1103) + Sobre la Marcha garantizan sustain constante y reposicionamiento en early.',
        'Cicloespada Voltaica (6699) sincroniza su carga de Energizado con Sobre la Marcha para asegurar el lento antes de tirar W.',
        'Reembolso (8321) acelera tus recalls a partir del primer legendario completo.',
      ],
      watchOuts: [
        'Todavía no cargaste rivales: se muestra la configuración base del OTP.',
        'Evitá comprometer R demasiado tarde contra burst ejecutor o CC encadenado.',
      ],
      variationNotes: [
        'Si el draft rival trae muchos escudos, adelantá Colmillo de la Serpiente (6695) en lugar de Eclipse (6692).',
        'Si hay curación fuerte, cambiá Lord Dominik (3036) por Recordatorio Mortal (3033).',
        'Las botas se ajustan al draft entre Tabis (3047), Mercurio (3111), Jonias (3158) y Rapidez (3009).',
      ],
    };
  }

  const tanks = enemies.filter((e) => e.tags.durability === 'TANK');
  const armorStackers = enemies.filter((e) => e.tags.armorStacking >= 2);
  const squishies = enemies.filter((e) => e.tags.durability === 'SQUISHY');
  const heavyCc = enemies.filter((e) => e.tags.hardCcScore >= 2);
  const pointAndClick = enemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  );
  const shielders = enemies.filter((e) => e.tags.shieldScore >= 2);
  const healers = enemies.filter((e) => e.tags.healingScore >= 2);

  let fitRating: OtpBuildFitRating = 'VIABLE';
  let headline = 'Draft viable para Kayn Morado OTP (Voltaica / Eclipse)';

  if (tanks.length >= 2 && (armorStackers.length >= 2 || pointAndClick.length >= 1)) {
    fitRating = 'RIESGOSA';
    headline = 'Build OTP arriesgada: exceso de armadura o CC point-and-click';
  } else if (tanks.length <= 1 && squishies.length >= 2 && pointAndClick.length === 0) {
    fitRating = 'IDEAL';
    headline = 'Draft ideal para Kayn Morado OTP (burst + sustain)';
  }

  const whyItWorks: string[] = [];
  if (chosenFirstCoreId === 3179) {
    whyItWorks.push(
      'Guja Sombría (3179) adelanta tu primer pico de AD/Letalidad y domina visión contra rivales blandos.'
    );
  } else {
    whyItWorks.push(
      'Cicloespada Voltaica (6699) comparte Energizado con Sobre la Marcha para asegurar W tras salir de muro.'
    );
  }
  if (chosenSecondCoreId === 6695 && shielders.length > 0) {
    whyItWorks.push(
      `Colmillo de la Serpiente (6695) recorta los escudos de ${shielders.map((e) => e.name).join(', ')}.`
    );
  } else {
    whyItWorks.push(
      'Eclipse (6692) suma escudo corto y daño %HP ideal para intercambios de entrada y salida.'
    );
  }
  if (chosenPenId === 3033 && healers.length > 0) {
    whyItWorks.push(
      `Recordatorio Mortal (3033) aplica Heridas Graves y penetración contra ${healers.map((e) => e.name).join(', ')}.`
    );
  } else {
    whyItWorks.push(
      'Recuerdos de Lord Dominik (3036) aporta penetración porcentual y crítico (stat único extra para Aprendiz de Todo).'
    );
  }

  const watchOuts: string[] = [];
  if (tanks.length >= 2) {
    watchOuts.push(
      `Hay ${tanks.length} tanques (${tanks.map((e) => e.name).join(', ')}): en modo AUTO probablemente rinda más Rhaast Bruiser con Cuchilla Oscura.`
    );
  }
  if (pointAndClick.length > 0) {
    watchOuts.push(
      `CC point-and-click presente (${pointAndClick.map((e) => e.name).join(', ')}): respetá rango hasta tener Filo de la Noche (3814) o Mercurio (3111).`
    );
  }
  if (heavyCc.length >= 3 && watchOuts.length < 2) {
    watchOuts.push(
      'Mucho CC en área: no dependas solo de aguantar la R con Última Batalla.'
    );
  }
  if (watchOuts.length === 0) {
    watchOuts.push(
      'Si te atrasás antes del primer legendario, evitá peleas forzadas sin ventaja numérica: Reembolso recién devuelve oro al cerrar el ítem.'
    );
  }

  const bootsLabelMap: Record<number, string> = {
    3047: 'Tabis/Blindadas (3047)',
    3111: 'Botas de Mercurio (3111)',
    3158: 'Botas Jonias (3158)',
    3009: 'Botas de Rapidez (3009)',
  };

  const variationNotes: string[] = [
    `Botas sugeridas: ${bootsLabelMap[chosenBootsId] ?? 'Adaptables'}.`,
    useCosmicInsight
      ? 'Runa secundaria variante: Perspicacia Cósmica (8347) para más Flash/Smite e ítems activos.'
      : 'Runa secundaria variante: Aprendiz de Todo (8316) buscando stats distintos por ítem (ver tabla dinámica abajo).',
  ];

  if (enemies.length < 5) {
    variationNotes.push(
      `Draft parcial (${enemies.length}/5 rivales): sumá los restantes para refinar bots, alertas 1v1 y veredicto final.`
    );
  }

  return {
    fitRating,
    headline,
    whyItWorks,
    watchOuts,
    variationNotes,
  };
}

function buildOtpRunes(
  runes: readonly RuneStaticData[],
  useCosmicInsight: boolean
): RunePageRecommendation {
  const byId = new Map(runes.map((r) => [r.id, r]));
  const req = (id: number): RuneStaticData => {
    const found = byId.get(id);
    if (!found) {
      throw new Error(`Required PURPLE_OTP rune ${id} missing from patch catalog`);
    }
    return found;
  };

  return {
    primaryTree: 'Precision',
    keystone: req(8021), // Fleet Footwork
    primaryPerks: [req(9111), req(9105), req(8299)], // Triumph, Legend: Haste, Last Stand
    secondaryTree: 'Inspiration',
    secondaryPerks: [
      req(8321), // Cash Back
      useCosmicInsight ? req(8347) : req(8316), // Cosmic Insight or Jack of All Trades
    ],
    statShards: [
      'Fuerza Adaptable (+9)',
      'Fuerza Adaptable (+9)',
      'Vida Base (+65)',
    ],
    note: useCosmicInsight
      ? 'Configuración OTP Morado (Cesaroxx/Void): Sobre la Marcha para sustain y kiteo con Voltaica, Reembolso para acelerar los legendarios y Perspicacia Cósmica para reducir enfriamiento de hechizos e ítems (no acelera la mascota).'
      : 'Configuración OTP Morado (Cesaroxx/Void): Sobre la Marcha + Última Batalla con Reembolso y Aprendiz de Todo (los stacks reales dependen de las compras de tu build; revisá la tabla compra por compra).',
  };
}

export function analyzePurpleOtpMode(
  input: DraftInput,
  context: EngineContext
): DraftAnalysisResult & { otpBuildVerdict: OtpBuildVerdict } {
  const startMs = performance.now();

  const resolvedEnemies = resolvePartialEnemiesForOtp(input, context);
  const resolvedAllies = resolveAllyParticipants(input.allies, context);
  const itemsById = new Map(context.items.map((it) => [it.id, it]));

  const shieldScore = resolvedEnemies.reduce((sum, e) => sum + e.tags.shieldScore, 0);
  const healingScore = resolvedEnemies.reduce((sum, e) => sum + e.tags.healingScore, 0);
  const armorStackers = resolvedEnemies.filter((e) => e.tags.armorStacking >= 2).length;
  const squishies = resolvedEnemies.filter((e) => e.tags.durability === 'SQUISHY').length;
  const adThreats = resolvedEnemies.filter((e) => e.tags.damageProfile === 'AD').length;
  const apThreats = resolvedEnemies.filter(
    (e) => e.tags.damageProfile === 'AP' || e.tags.damageProfile === 'HYBRID'
  ).length;
  const hardCcCount = resolvedEnemies.filter((e) => e.tags.hardCcScore >= 2).length;
  const pointAndClickCount = resolvedEnemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  ).length;
  const highMobilityCount = resolvedEnemies.filter((e) => e.tags.mobilityScore >= 2).length;

  const useUmbralFirst =
    resolvedEnemies.length === 5 && squishies >= 3 && armorStackers <= 1;
  const firstCoreId = useUmbralFirst ? 3179 : 6699;

  const needsAntiShield = shieldScore >= context.weights.buildThresholds.shieldThreshold;
  const secondCoreId = needsAntiShield ? 6695 : 6692;

  const needsAntiHeal = healingScore >= context.weights.buildThresholds.healingThreshold;
  const thirdPenId = needsAntiHeal ? 3033 : 3036;

  // Boots strictly inside [3047, 3111, 3158, 3009]
  let bootsId = 3158; // Ionian default when no extreme threat
  if (hardCcCount >= 2 || apThreats >= 3) {
    bootsId = 3111; // Mercury's Treads
  } else if (adThreats >= 3) {
    bootsId = 3047; // Plated Steelcaps
  } else if (highMobilityCount >= 3) {
    bootsId = 3009; // Boots of Swiftness
  }

  // Defensive slots 4 & 5 strictly from {6333, 3065, 3814, pending(6692/6695)}
  const pendingSecondCoreId = secondCoreId === 6695 ? 6692 : 6695;
  const tailPriority: Array<{ itemId: number; reason: string }> = [];

  if (pointAndClickCount >= 1) {
    tailPriority.push({
      itemId: 3814,
      reason: 'Filo de la Noche: escudo de hechizo para bloquear el primer CC clave al entrar.',
    });
  }
  if (apThreats >= 2) {
    tailPriority.push({
      itemId: 3065,
      reason: 'Apariencia Espiritual: MR, vida y regeneración que potencian curaciones de Rhaast y Eclipse.',
    });
  }
  tailPriority.push(
    {
      itemId: 6333,
      reason: 'Danza de la Muerte: armadura, AD y mitigación diferida para aguantar burst antes de lanzar R.',
    },
    {
      itemId: 3065,
      reason: 'Apariencia Espiritual: multiplica la curación de pasiva/R y aporta resistencia mágica.',
    },
    {
      itemId: 3814,
      reason: 'Filo de la Noche: letalidad y escudo de hechizo para entradas limpias por flanco.',
    },
    {
      itemId: pendingSecondCoreId,
      reason:
        pendingSecondCoreId === 6692
          ? 'Eclipse: daño %HP y escudo en trades cortos si ya cerraste Colmillo temprano.'
          : 'Colmillo de la Serpiente: alternativa anti-escudos dentro del pool del OTP.',
    }
  );

  const picked = new Set<number>();
  const starter = makeSlot(
    itemsById,
    1103,
    'Huevo Verde (Mosstomper): mascota fija del OTP Morado para escudo/tenacidad y sustain al iniciar.',
    [],
    picked
  );

  const firstCore = makeSlot(
    itemsById,
    firstCoreId,
    firstCoreId === 6699
      ? 'Cicloespada Voltaica: core del OTP Morado; comparte Energizado con Sobre la Marcha para slow garantizado.'
      : 'Guja Sombría: primer pico más barato (AD/Letalidad/Haste) y control total de visión contra squishies.',
    [
      {
        itemId: firstCoreId === 6699 ? 3179 : 6699,
        reason:
          firstCoreId === 6699
            ? 'Variante más barata para snowballear visión temprana.'
            : 'Variante estándar con burst Energizado sincronizado con Sobre la Marcha.',
      },
    ],
    picked
  );

  const boots = makeSlot(
    itemsById,
    bootsId,
    bootsId === 3111
      ? 'Botas de Mercurio: MR y tenacidad (stat único extra para Aprendiz de Todo) frente a CC/AP.'
      : bootsId === 3047
        ? 'Botas Blindadas (Tabis): reduce daño de ataques básicos ante composición cargada de AD.'
        : bootsId === 3009
          ? 'Botas de Rapidez: movilidad extra contra kiteo y ralentizaciones.'
          : 'Botas Jonias: aceleración de habilidades e invocadores barata para mantener tempo.',
    [
      { itemId: 3047, reason: 'Si escalan los carries AD rivales.' },
      { itemId: 3111, reason: 'Si el CC o daño AP se vuelve el problema principal.' },
      { itemId: 3158, reason: 'Opción económica de tempo y haste.' },
      { itemId: 3009, reason: 'Si te frenan mucho con slows.' },
    ].filter((a) => a.itemId !== bootsId),
    picked
  );

  const secondCore = makeSlot(
    itemsById,
    secondCoreId,
    secondCoreId === 6695
      ? 'Colmillo de la Serpiente: priorizado en 2.º slot por la densidad de escudos rivales.'
      : 'Eclipse: core de 2.º slot para daño porcentual, haste y escudo en duelos cortos.',
    [
      {
        itemId: pendingSecondCoreId,
        reason:
          pendingSecondCoreId === 6695
            ? 'Adelantalo si un support/mago rival empieza a escalar escudos.'
            : 'Estándar cuando no necesitás anti-escudos urgente.',
      },
    ],
    picked
  );

  const thirdSlot = makeSlot(
    itemsById,
    thirdPenId,
    thirdPenId === 3033
      ? 'Recordatorio Mortal: 30% penetración + Heridas Graves + crítico contra curación rival.'
      : 'Recuerdos de Lord Dominik: 35% penetración + crítico para no perder daño en mid-game.',
    [
      {
        itemId: thirdPenId === 3033 ? 3036 : 3033,
        reason:
          thirdPenId === 3033
            ? 'Si no precisás Heridas Graves, LDR pega más penetración.'
            : 'Cambiá a Mortal si se dispara la curación rival.',
      },
    ],
    picked
  );

  const uniqueTail = tailPriority.filter((entry) => !picked.has(entry.itemId));
  const fourthChoice = uniqueTail[0] ?? { itemId: 6333, reason: 'Danza de la Muerte defensiva.' };
  const fourthSlot = makeSlot(
    itemsById,
    fourthChoice.itemId,
    fourthChoice.reason,
    uniqueTail.slice(1, 3),
    picked
  );

  const remainingTail = tailPriority.filter((entry) => !picked.has(entry.itemId));
  const fifthChoice = remainingTail[0] ?? { itemId: 3065, reason: 'Apariencia Espiritual defensiva.' };
  const fifthSlot = makeSlot(
    itemsById,
    fifthChoice.itemId,
    fifthChoice.reason,
    remainingTail.slice(1, 3),
    picked
  );

  const orderedBuild: OrderedBuildPlan = {
    starter,
    firstCore,
    boots,
    secondCore,
    thirdSlot,
    fourthSlot,
    fifthSlot,
  };

  // Prefer Jack of All Trades normally, switch to Cosmic Insight when heavy flash/smite tempo or no LDR crit focus
  const useCosmicInsight = pointAndClickCount >= 2;
  const runes = buildOtpRunes(context.runes, useCosmicInsight);
  const firstBackPlan = buildFirstBackPlan(firstCoreItem(itemsById, firstCore.itemId), context.itemComponents);

  const formRecommendation: FormRecommendation = {
    recommendedForm: 'PURPLE',
    confidencePercent: 100,
    scores: { BLUE: 0, PURPLE: 100, RED: 0 },
    ranking: [
      { form: 'PURPLE', score: 100 },
      { form: 'RED', score: 0 },
      { form: 'BLUE', score: 0 },
    ],
    topReasons: [
      'Modo dedicado Kayn Morado OTP (Cesaroxx#TNBHD / Void#steeI) activo.',
      'Pool cerrado: Huevo Verde (1103) + Voltaica/Guja + Eclipse/Colmillo + LDR/Mortal + defensivos.',
      'Runas fijas de sustain y ritmo: Sobre la Marcha + Reembolso + Aprendiz de Todo o Perspicacia Cósmica.',
    ],
    ruleBreakdown: [
      {
        target: 'PURPLE',
        delta: 100,
        reason: 'Selección manual de modo Build Kayn Morado (OTP).',
      },
    ],
    orbConflictAlert: null,
  };

  const { macroPlan, pathingPlan } =
    resolvedEnemies.length === 5
      ? buildMacroAndPathingPlan(
          input.mapSide,
          'PURPLE',
          resolvedEnemies,
          resolvedAllies,
          context
        )
      : buildOtpDefaultPathing(input.mapSide);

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

  const otpBuildVerdict = evaluateOtpVerdict(
    resolvedEnemies,
    firstCoreId,
    secondCoreId,
    thirdPenId,
    bootsId,
    useCosmicInsight
  );

  const runePlaybook = context.runePlaybooks
    ? buildRunePlaybookSummary(runes, context.runePlaybooks, context.patchVersion, {
        orderedBuild,
        itemsById,
      })
    : null;
  const patchGuardian = context.runePlaybooks
    ? evaluatePatchGuardian({
        currentPatch: context.patchVersion,
        playbooks: context.runePlaybooks,
        clearGuideSeason: context.clearGuides.seasonLabel,
        clearGuideVerifiedPatch: context.patchVersion,
        benchmarksVerifiedPatch: context.benchmarksVerifiedPatch ?? context.patchVersion,
      })
    : null;

  const computeTimeMs = Number((performance.now() - startMs).toFixed(3));

  return {
    patchVersion: context.patchVersion,
    mapSide: input.mapSide,
    analysisMode: 'PURPLE_OTP',
    resolvedEnemies,
    resolvedAllies,
    formRecommendation,
    runes,
    runePlaybook,
    patchGuardian,
    skillOrder,
    orderedBuild,
    firstBackPlan,
    macroPlan,
    pathingPlan,
    clearGuide,
    otpBuildVerdict,
    computeTimeMs,
  };
}

function firstCoreItem(
  itemsById: ReadonlyMap<number, ItemStaticData>,
  id: number
): ItemStaticData {
  return itemsById.get(id)!;
}
