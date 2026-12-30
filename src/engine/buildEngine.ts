import type {
  BuildAlternative,
  BuildSlotRecommendation,
  EngineContext,
  FirstBackComponentEntry,
  FirstBackPlan,
  FirstBackTier,
  ItemComponentStaticData,
  ItemStaticData,
  KaynForm,
  OrderedBuildPlan,
  ResolvedDraftParticipant,
  RunePageRecommendation,
  RuneStaticData,
} from '@/engine/types';

export const LIFELINE_ITEM_IDS: ReadonlySet<number> = new Set([
  3053, // Sterak's Gage
  3156, // Maw of Malmortius
  2525, // Protoplasm Harness
  6673, // Immortal Shieldbow
]);

export const ARMOR_PEN_ITEM_IDS: ReadonlySet<number> = new Set([
  3071, // Black Cleaver
  6694, // Serylda's Grudge
  3033, // Mortal Reminder
  3036, // Lord Dominik's Regards
  3302, // Terminus
]);

export const HYDRA_ITEM_IDS: ReadonlySet<number> = new Set([
  6698, // Profane Hydra
  3074, // Ravenous Hydra
  3748, // Titanic Hydra
  6631, // Stridebreaker
]);

type ExclusiveGroup = 'LIFELINE' | 'ARMOR_PEN' | 'HYDRA';

function getItemExclusiveGroup(itemId: number): ExclusiveGroup | null {
  if (LIFELINE_ITEM_IDS.has(itemId)) return 'LIFELINE';
  if (ARMOR_PEN_ITEM_IDS.has(itemId)) return 'ARMOR_PEN';
  if (HYDRA_ITEM_IDS.has(itemId)) return 'HYDRA';
  return null;
}

interface CandidateChoice {
  itemId: number;
  reason: string;
}

interface PendingSlot {
  chosen: ItemStaticData;
  reason: string;
  altCandidates: CandidateChoice[];
}

const itemMapCache = new WeakMap<
  readonly ItemStaticData[],
  ReadonlyMap<number, ItemStaticData>
>();

const runeMapCache = new WeakMap<
  readonly RuneStaticData[],
  ReadonlyMap<number, RuneStaticData>
>();

function getItemsByIdMap(
  items: readonly ItemStaticData[]
): ReadonlyMap<number, ItemStaticData> {
  const cached = itemMapCache.get(items);
  if (cached) return cached;
  const built = new Map(items.map((it) => [it.id, it]));
  itemMapCache.set(items, built);
  return built;
}

function getRunesByIdMap(
  runes: readonly RuneStaticData[]
): ReadonlyMap<number, RuneStaticData> {
  const cached = runeMapCache.get(runes);
  if (cached) return cached;
  const built = new Map(runes.map((r) => [r.id, r]));
  runeMapCache.set(runes, built);
  return built;
}

class InventoryPlanner {
  private readonly itemsById: ReadonlyMap<number, ItemStaticData>;
  private readonly selectedIds = new Set<number>();
  private readonly groupOwnerItemId = new Map<ExclusiveGroup, number>();

  constructor(items: readonly ItemStaticData[]) {
    this.itemsById = getItemsByIdMap(items);
  }

  canTake(itemId: number): boolean {
    if (!this.itemsById.has(itemId)) return false;
    if (this.selectedIds.has(itemId)) return false;
    const group = getItemExclusiveGroup(itemId);
    if (group && this.groupOwnerItemId.has(group)) return false;
    return true;
  }

  pickSlot(
    candidates: readonly CandidateChoice[],
    fallbackAlts: readonly CandidateChoice[] = []
  ): PendingSlot {
    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx]!;
      if (this.canTake(candidate.itemId)) {
        const item = this.itemsById.get(candidate.itemId)!;
        this.selectedIds.add(item.id);
        const group = getItemExclusiveGroup(item.id);
        if (group) {
          this.groupOwnerItemId.set(group, item.id);
        }

        const remainingAsAlts = [
          ...candidates.slice(idx + 1),
          ...fallbackAlts,
        ];
        return {
          chosen: item,
          reason: candidate.reason,
          altCandidates: remainingAsAlts,
        };
      }
    }

    // Last-resort deterministic fallback from catalog so build never crashes if Riot rotates many items at once
    for (const item of this.itemsById.values()) {
      if (this.canTake(item.id) && item.totalGold >= 2200) {
        this.selectedIds.add(item.id);
        const group = getItemExclusiveGroup(item.id);
        if (group) {
          this.groupOwnerItemId.set(group, item.id);
        }
        return {
          chosen: item,
          reason: 'Opción disponible de respaldo adaptada al catálogo del parche vigente.',
          altCandidates: [...fallbackAlts],
        };
      }
    }

    throw new Error('Insufficient valid items in patch catalog to complete 7-slot build');
  }

  finalizeSlot(slot: PendingSlot): BuildSlotRecommendation {
    const slotGroup = getItemExclusiveGroup(slot.chosen.id);
    const validAlts: BuildAlternative[] = [];
    const seenAltIds = new Set<number>();

    for (const alt of slot.altCandidates) {
      if (validAlts.length >= 2) break;
      if (seenAltIds.has(alt.itemId)) continue;
      if (this.selectedIds.has(alt.itemId)) continue;
      const item = this.itemsById.get(alt.itemId);
      if (!item) continue;

      const altGroup = getItemExclusiveGroup(item.id);
      if (altGroup) {
        const owner = this.groupOwnerItemId.get(altGroup);
        // Allowed only if no other slot took this group, or if THIS slot itself is the owner being swapped!
        if (owner !== undefined && owner !== slot.chosen.id) {
          continue;
        }
      }
      // Don't offer non-boots as boot alternatives or vice versa
      const isChosenBoots = slot.chosen.tags.includes('Boots');
      const isAltBoots = item.tags.includes('Boots');
      if (isChosenBoots !== isAltBoots) continue;

      // Avoid swapping out of jungle starter class
      const isChosenJungle = slot.chosen.tags.includes('Jungle');
      const isAltJungle = item.tags.includes('Jungle');
      if (isChosenJungle !== isAltJungle) continue;

      seenAltIds.add(item.id);
      validAlts.push({
        itemId: item.id,
        itemName: item.name,
        iconUrl: item.iconUrl,
        totalGold: item.totalGold,
        reason: alt.reason,
      });
    }

    // Suppress unused variable warning while keeping slotGroup clarity
    void slotGroup;

    return {
      itemId: slot.chosen.id,
      itemName: slot.chosen.name,
      iconUrl: slot.chosen.iconUrl,
      totalGold: slot.chosen.totalGold,
      reason: slot.reason,
      alternatives: validAlts,
    };
  }
}

interface DraftSignals {
  squishyNames: string;
  frontlineNames: string;
  shieldNames: string;
  healerNames: string;
  armorNames: string;
  ccNames: string;
  apNames: string;
  adNames: string;
  totalShieldScore: number;
  totalHealingScore: number;
  totalArmorScore: number;
  pointAndClickCount: number;
  hardCcHeavyCount: number;
  apThreatCount: number;
  adThreatCount: number;
  needsAntiShield: boolean;
  needsEarlyAntiShield: boolean;
  needsAntiHeal: boolean;
  needsEarlyArmorPen: boolean;
  isAllyFullAd: boolean;
}

function listNamesOrFallback(
  list: readonly ResolvedDraftParticipant[],
  fallback: string
): string {
  return list.length > 0 ? list.map((p) => p.name).join(', ') : fallback;
}

function analyzeDraftSignals(
  enemies: readonly ResolvedDraftParticipant[],
  allies: readonly ResolvedDraftParticipant[],
  thresholds: EngineContext['weights']['buildThresholds']
): DraftSignals {
  const squishies = enemies.filter((e) => e.tags.durability === 'SQUISHY');
  const frontliners = enemies.filter(
    (e) => e.tags.durability === 'BRUISER' || e.tags.durability === 'TANK'
  );
  const shielders = enemies.filter((e) => e.tags.shieldScore >= 2);
  const healers = enemies.filter((e) => e.tags.healingScore >= 2);
  const armorUsers = enemies.filter((e) => e.tags.armorStacking >= 2);
  const ccHeavy = enemies.filter((e) => e.tags.hardCcScore >= 2);
  const pointAndClick = enemies.filter(
    (e) => e.tags.ccReliability === 'POINT_AND_CLICK' && e.tags.hardCcScore >= 2
  );
  const apThreats = enemies.filter(
    (e) => e.tags.damageProfile === 'AP' || e.tags.damageProfile === 'HYBRID'
  );
  const adThreats = enemies.filter((e) => e.tags.damageProfile === 'AD');

  const totalShieldScore = enemies.reduce(
    (sum, e) => sum + e.tags.shieldScore,
    0
  );
  const totalHealingScore = enemies.reduce(
    (sum, e) => sum + e.tags.healingScore,
    0
  );
  const totalArmorScore = enemies.reduce(
    (sum, e) => sum + e.tags.armorStacking,
    0
  );

  const allyAd = allies.filter((a) => a.tags.damageProfile === 'AD');
  const allyAp = allies.filter((a) => a.tags.damageProfile === 'AP');
  const isAllyFullAd =
    allies.length >= 3 && allyAd.length >= 3 && allyAp.length === 0;

  return {
    squishyNames: listNamesOrFallback(squishies, 'la backline rival'),
    frontlineNames: listNamesOrFallback(frontliners, 'la frontline rival'),
    shieldNames: listNamesOrFallback(shielders, 'los escudos rivales'),
    healerNames: listNamesOrFallback(healers, 'el sustain rival'),
    armorNames: listNamesOrFallback(armorUsers, 'la frontline enemiga'),
    ccNames: listNamesOrFallback(
      pointAndClick.length > 0 ? pointAndClick : ccHeavy,
      'el control de masas rival'
    ),
    apNames: listNamesOrFallback(apThreats, 'el daño mágico rival'),
    adNames: listNamesOrFallback(adThreats, 'el daño físico rival'),
    totalShieldScore,
    totalHealingScore,
    totalArmorScore,
    pointAndClickCount: pointAndClick.length,
    hardCcHeavyCount: ccHeavy.length,
    apThreatCount: apThreats.length,
    adThreatCount: adThreats.length,
    needsAntiShield: totalShieldScore >= thresholds.shieldThreshold,
    needsEarlyAntiShield: totalShieldScore >= thresholds.earlyShieldThreshold,
    needsAntiHeal: totalHealingScore >= thresholds.healingThreshold,
    needsEarlyArmorPen: totalArmorScore >= thresholds.armorThreshold,
    isAllyFullAd,
  };
}

const itemComponentMapCache = new WeakMap<
  readonly ItemComponentStaticData[],
  ReadonlyMap<number, ItemComponentStaticData>
>();

function getItemComponentsByIdMap(
  components: readonly ItemComponentStaticData[]
): ReadonlyMap<number, ItemComponentStaticData> {
  const cached = itemComponentMapCache.get(components);
  if (cached) return cached;
  const built = new Map(components.map((c) => [c.id, c]));
  itemComponentMapCache.set(components, built);
  return built;
}

export function buildOrderedPlanAndRunes(
  form: KaynForm,
  enemies: readonly ResolvedDraftParticipant[],
  allies: readonly ResolvedDraftParticipant[],
  context: Pick<EngineContext, 'items' | 'itemComponents' | 'runes' | 'weights'>
): {
  orderedBuild: OrderedBuildPlan;
  runes: RunePageRecommendation;
  firstBackPlan: FirstBackPlan;
} {
  const signals = analyzeDraftSignals(
    enemies,
    allies,
    context.weights.buildThresholds
  );
  const planner = new InventoryPlanner(context.items);

  const orderedBuild =
    form === 'BLUE'
      ? buildBlueSequence(planner, signals, context.weights.buildThresholds)
      : form === 'RED'
        ? buildRedSequence(planner, signals, context.weights.buildThresholds)
        : buildPurpleSequence(planner, signals, context.weights.buildThresholds);

  const runes = selectRunePage(form, signals, context.runes);

  const firstCoreItem = getItemsByIdMap(context.items).get(
    orderedBuild.firstCore.itemId
  )!;
  const firstBackPlan = buildFirstBackPlan(
    firstCoreItem,
    context.itemComponents
  );

  return { orderedBuild, runes, firstBackPlan };
}

export function buildFirstBackPlan(
  firstCore: ItemStaticData,
  itemComponents: readonly ItemComponentStaticData[]
): FirstBackPlan {
  const compById = getItemComponentsByIdMap(itemComponents);

  const directComponents = firstCore.from
    .map((id) => compById.get(id))
    .filter((c): c is ItemComponentStaticData => Boolean(c));

  const longSword = compById.get(1036); // Long Sword (350g)
  const boots = compById.get(1001); // Boots (300g)

  // Pick main epic component (highest gold <= 1350g inside firstCore.from)
  const epicCandidates = [...directComponents]
    .filter((c) => c.totalGold >= 800 && c.totalGold <= 1350)
    .sort((a, b) => b.totalGold - a.totalGold);
  const primaryEpic = epicCandidates[0] ?? directComponents[0] ?? null;

  const secondaryBasic =
    directComponents.find(
      (c) => c.id !== primaryEpic?.id && c.totalGold <= 500
    ) ?? longSword;

  const toEntry = (
    comp: ItemComponentStaticData,
    quantity = 1
  ): FirstBackComponentEntry => ({
    id: comp.id,
    name: comp.name,
    iconUrl: comp.iconUrl,
    totalGold: comp.totalGold,
    quantity,
  });

  // 1. Early Back (~700-850g)
  const earlyComps: FirstBackComponentEntry[] = [];
  if (longSword) {
    earlyComps.push(toEntry(longSword, 2));
  } else if (secondaryBasic) {
    earlyComps.push(toEntry(secondaryBasic, 1));
    if (boots) earlyComps.push(toEntry(boots, 1));
  }
  if (earlyComps.length === 0 && primaryEpic) {
    earlyComps.push(toEntry(primaryEpic, 1));
  }
  const earlyGold = earlyComps.reduce(
    (sum, c) => sum + c.totalGold * c.quantity,
    0
  );

  // 2. Standard Back (~1000-1200g): primary epic component of firstCore
  const standardComps: FirstBackComponentEntry[] = [];
  if (primaryEpic) {
    standardComps.push(toEntry(primaryEpic, 1));
  } else if (longSword) {
    standardComps.push(toEntry(longSword, 2));
    if (boots) standardComps.push(toEntry(boots, 1));
  }
  const standardGold = standardComps.reduce(
    (sum, c) => sum + c.totalGold * c.quantity,
    0
  );

  // 3. Kill Back (~1350-1500g): primary epic + Boots (or extra Long Sword)
  const killComps: FirstBackComponentEntry[] = [];
  if (primaryEpic) {
    killComps.push(toEntry(primaryEpic, 1));
    const bonusComp =
      boots && primaryEpic.totalGold + boots.totalGold <= 1650
        ? boots
        : secondaryBasic && secondaryBasic.id !== primaryEpic.id
          ? secondaryBasic
          : longSword;
    if (bonusComp) {
      killComps.push(toEntry(bonusComp, 1));
    }
  } else if (longSword) {
    killComps.push(toEntry(longSword, 3));
    if (boots) killComps.push(toEntry(boots, 1));
  }
  const killGold = killComps.reduce(
    (sum, c) => sum + c.totalGold * c.quantity,
    0
  );

  const earlyTier: FirstBackTier = {
    tierKey: 'EARLY',
    label: 'Back temprano',
    goldRangeLabel: '~700–850g',
    totalGold: earlyGold,
    components: earlyComps,
    note: `Si volvés sin cangrejo o sin kill, asegurá daño base rumbo a ${firstCore.name}.`,
  };

  const standardTier: FirstBackTier = {
    tierKey: 'STANDARD',
    label: 'Back estándar',
    goldRangeLabel: '~1000–1200g',
    totalGold: standardGold,
    components: standardComps,
    note: primaryEpic
      ? `Pico ideal tras full clear + cangrejo: cerrás ${primaryEpic.name} camino a ${firstCore.name}.`
      : `Asegurá tus componentes directos de ${firstCore.name}.`,
  };

  const killTier: FirstBackTier = {
    tierKey: 'KILL',
    label: 'Back con kill',
    goldRangeLabel: '~1350–1500g',
    totalGold: killGold,
    components: killComps,
    note: `Con kill/asistencia temprana acelerás el tempo sumando movilidad o daño extra hacia ${firstCore.name}.`,
  };

  return {
    firstCoreItemId: firstCore.id,
    firstCoreItemName: firstCore.name,
    tiers: [earlyTier, standardTier, killTier],
  };
}

function buildBlueSequence(
  planner: InventoryPlanner,
  s: DraftSignals,
  thresholds: EngineContext['weights']['buildThresholds']
): OrderedBuildPlan {
  const starter = planner.pickSlot([
    {
      itemId: 1102,
      reason: `Mascota Azul (Gustwalker) para acelerar entradas desde muros y arbustos sobre ${s.squishyNames}.`,
    },
    {
      itemId: 1101,
      reason: 'Mascota Roja (Scorchclaw) si priorizás daño quemadura y slow extra en ganks tempranos.',
    },
  ]);

  const firstCore = planner.pickSlot(
    [
      {
        itemId: 6697,
        reason: `Hubris en 1.er slot para capitalizar bajas tempranas sobre ${s.squishyNames} con +AD escalable y 18 Letalidad.`,
      },
      {
        itemId: 3142,
        reason: 'Filo Fantasmal de Youmuu si necesitás máxima velocidad fuera de combate para rotar antes que el rival.',
      },
      {
        itemId: 6699,
        reason: 'Cicloespada Voltaica para asegurar el golpe de W con el slow del 99% tras deslizarse con Q/E.',
      },
    ]
  );

  const useMercs =
    s.pointAndClickCount >= thresholds.pointAndClickCcThreshold &&
    s.apThreatCount >= thresholds.apShareThreshold;

  const boots = planner.pickSlot(
    useMercs
      ? [
          {
            itemId: 3111,
            reason: `Botas de Mercurio obligatorias frente al CC asegurado (${s.ccNames}) y amenaza mágica (${s.apNames}).`,
          },
          {
            itemId: 3158,
            reason: 'Botas Jonias de la Lucidez si confiás en esquivar el CC con R y priorizás enfriamiento de E/Smite.',
          },
        ]
      : [
          {
            itemId: 3158,
            reason: 'Botas Jonias de la Lucidez para reducir el enfriamiento de E (Pasos de Sombra) y evolucionar Smite antes.',
          },
          {
            itemId: 3009,
            reason: 'Botas de Rapidez para atravesar muros a máxima velocidad ignorando ralentizaciones.',
          },
          {
            itemId: 3111,
            reason: `Botas de Mercurio si el CC de ${s.ccNames} te impide salir tras ejecutar.`,
          },
        ]
  );

  const secondCore = planner.pickSlot(
    s.needsEarlyAntiShield
      ? [
          {
            itemId: 6695,
            reason: `Colmillo de Serpiente adelantado al 2.º ítem: corta 50% de los escudos de ${s.shieldNames} en área con W por solo 2500g.`,
          },
          {
            itemId: 3142,
            reason: 'Youmuu si los portadores de escudos rivales quedaron muy atrás en oro.',
          },
          {
            itemId: 2520,
            reason: 'Bastionbreaker (18 Letalidad + Haste) para maximizar burst puro y presión de objetivos.',
          },
        ]
      : [
          {
            itemId: 3142,
            reason: `Youmuu en 2.º slot para dominar el mapa en tu pico de forma Azul y cazar a ${s.squishyNames} en rotación.`,
          },
          {
            itemId: 2520,
            reason: 'Bastionbreaker para 18 Letalidad + 15 Haste y daño verdadero adicional en escaramuzas.',
          },
          {
            itemId: 6699,
            reason: 'Cicloespada Voltaica para burst instantáneo en emboscadas.',
          },
        ]
  );

  // Armor Penetration slot (thirdSlot)
  const thirdSlot = planner.pickSlot(
    s.needsAntiHeal
      ? [
          {
            itemId: 3033,
            reason: `Recordatorio Mortal en 3.er ítem: 30% penetración de armadura + Heridas Graves contra ${s.healerNames} en un único slot.`,
          },
          {
            itemId: 6694,
            reason: 'Rencor de Serylda si tus aliados ya aplican Heridas Graves de forma constante.',
          },
        ]
      : [
          {
            itemId: 6694,
            reason: `Rencor de Serylda en 3.er ítem: 35% penetración de armadura y slow para atravesar la armadura por nivel y a ${s.armorNames}.`,
          },
          {
            itemId: 3033,
            reason: 'Recordatorio Mortal si el rival suma robo de vida inesperado en mid-game.',
          },
        ]
  );

  // Late situational pool for 4th & 5th slots
  const latePriority: CandidateChoice[] = [];
  if (s.needsAntiShield) {
    latePriority.push({
      itemId: 6695,
      reason: `Colmillo de Serpiente para quebrar los escudos de ${s.shieldNames} en peleas grupales.`,
    });
  }
  if (
    s.pointAndClickCount >= 1 ||
    s.hardCcHeavyCount >= thresholds.pointAndClickCcThreshold
  ) {
    latePriority.push({
      itemId: 3814,
      reason: `Filo de la Noche para absorber la primera habilidad de bloqueo (${s.ccNames}) al entrar por muro.`,
    });
  }
  latePriority.push(
    {
      itemId: 2520,
      reason: 'Bastionbreaker suma 18 Letalidad, 15 Haste y daño verdadero en habilidades y estructuras.',
    },
    {
      itemId: 3142,
      reason: 'Youmuu para acelerar flanqueos laterales antes de objetivos neutrales.',
    },
    {
      itemId: 6696,
      reason: 'Arco Axiomático para reembolsar enfriamiento de R tras cada asesinato en peleas 5v5.',
    },
    {
      itemId: 6698,
      reason: 'Hidra Profana para limpieza instantánea y activa de burst en área tras Q.',
    },
    {
      itemId: 3026,
      reason: `Ángel Guardián como seguro final en late-game frente a ${s.adNames}.`,
    }
  );

  const fourthSlot = planner.pickSlot(latePriority);
  const fifthSlot = planner.pickSlot(latePriority);

  return {
    starter: planner.finalizeSlot(starter),
    firstCore: planner.finalizeSlot(firstCore),
    boots: planner.finalizeSlot(boots),
    secondCore: planner.finalizeSlot(secondCore),
    thirdSlot: planner.finalizeSlot(thirdSlot),
    fourthSlot: planner.finalizeSlot(fourthSlot),
    fifthSlot: planner.finalizeSlot(fifthSlot),
  };
}

function buildRedSequence(
  planner: InventoryPlanner,
  s: DraftSignals,
  thresholds: EngineContext['weights']['buildThresholds']
): OrderedBuildPlan {
  const starter = planner.pickSlot([
    {
      itemId: 1103,
      reason: `Mascota Verde (Mosstomper) por el escudo extra en peleas prolongadas frente a ${s.frontlineNames}.`,
    },
    {
      itemId: 1102,
      reason: 'Mascota Azul (Gustwalker) si necesitás reposicionamiento rápido contra comps de rango.',
    },
  ]);

  const rushCleaverFirst = s.isAllyFullAd && s.needsEarlyArmorPen;

  const firstCore = planner.pickSlot(
    rushCleaverFirst
      ? [
          {
            itemId: 3071,
            reason: `Cuchilla Oscura adelantada a 1.er ítem por equipo aliado Full AD: reduce 30% de armadura en ${s.armorNames} para todo tu equipo.`,
          },
          {
            itemId: 6692,
            reason: 'Eclipse si priorizás ganar duelos aislados 1v1 antes de agruparte.',
          },
        ]
      : [
          {
            itemId: 6692,
            reason: `Eclipse en 1.er slot: 60 AD, daño por % de vida máxima y escudo constante para duelar a ${s.frontlineNames} incluso antes de transformar.`,
          },
          {
            itemId: 2517,
            reason: 'Endless Hunger (65 AD + Omnivamp + Haste por AD) para escalado agresivo de curación en Rhaast.',
          },
          {
            itemId: 3161,
            reason: 'Lanza de Shojin si preferís 450 de vida temprana y rotación rápida de Q/W.',
          },
        ]
  );

  const useMercs =
    (s.hardCcHeavyCount >= 2 && s.apThreatCount >= 1) ||
    s.apThreatCount >= thresholds.apShareThreshold + 1 ||
    s.pointAndClickCount >= thresholds.pointAndClickCcThreshold;
  const useSteelcaps =
    !useMercs && s.adThreatCount >= thresholds.adBurstThreshold;

  const boots = planner.pickSlot(
    useMercs
      ? [
          {
            itemId: 3111,
            reason: `Botas de Mercurio indispensables para no morir bajo CC de ${s.ccNames} antes de activar la R de Rhaast.`,
          },
          {
            itemId: 3047,
            reason: `Punteras de Acero Revestidas si las amenazas físicas (${s.adNames}) se fedean temprano.`,
          },
        ]
      : useSteelcaps
        ? [
            {
              itemId: 3047,
              reason: `Punteras de Acero Revestidas contra el alto volumen de daño físico rival (${s.adNames}).`,
            },
            {
              itemId: 3111,
              reason: `Botas de Mercurio si el CC de ${s.ccNames} interrumpe tus rotaciones de Q.`,
            },
          ]
        : [
            {
              itemId: 3158,
              reason: 'Botas Jonias de la Lucidez para ciclar más Q y W por pelea.',
            },
            {
              itemId: 3111,
              reason: 'Botas de Mercurio para tenacidad segura en teamfights.',
            },
          ]
  );

  const secondCore = planner.pickSlot([
    {
      itemId: 3071,
      reason: `Cuchilla Oscura en 2.º ítem: 400 HP, 20 Haste y 30% de reducción de armadura en área contra ${s.armorNames}.`,
    },
    {
      itemId: 3161,
      reason: 'Lanza de Shojin en 2.º slot (tras Cuchilla Oscura inicial) para amplificar un 12% el daño de Q/W con +25 Haste básico.',
    },
    {
      itemId: 2517,
      reason: 'Endless Hunger para disparar la curación por daño físico de Rhaast.',
    },
  ]);

  const bruiserTailQueue: CandidateChoice[] = [];

  if (s.needsAntiHeal) {
    bruiserTailQueue.push({
      itemId: 6609,
      reason: `Sierraespada Quimiopunk en 3.er slot: aplica Heridas Graves en área con Q/W contra la curación extrema de ${s.healerNames}, sumando 450 HP y 15 Haste.`,
    });
  }

  // Sterak's Gage locks LIFELINE when teamfights feature heavy CC or mixed burst
  if (s.hardCcHeavyCount >= 2 || s.adThreatCount >= 2) {
    bruiserTailQueue.push({
      itemId: 3053,
      reason: `Calibrador de Sterak (Lifeline): escudo masivo y 20% Tenacidad para absorber el foco de ${s.ccNames} y asegurar tu R.`,
    });
  }

  // High AP response: if Sterak already took LIFELINE, planner automatically skips Maw (3156) and takes Spirit Visage (3065)!
  if (s.apThreatCount >= thresholds.apShareThreshold) {
    bruiserTailQueue.push(
      {
        itemId: 3156,
        reason: `Fauces de Malmortius (Lifeline) contra el burst mágico de ${s.apNames} cuando no armás Sterak.`,
      },
      {
        itemId: 3065,
        reason: `Rostro Espiritual frente al daño mágico de ${s.apNames}: +50 RM y +25% a toda la curación y escudos de Rhaast respetando el Lifeline de Sterak.`,
      }
    );
  }

  if (s.adThreatCount >= thresholds.adBurstThreshold - 1) {
    bruiserTailQueue.push({
      itemId: 6333,
      reason: `Baile de la Muerte contra ${s.adNames}: difiere 30% del daño recibido dándote margen para curarte con R o asistencias.`,
    });
  }

  bruiserTailQueue.push(
    {
      itemId: 3161,
      reason: 'Lanza de Shojin para 450 HP, 25 Haste básico y +12% de daño sostenido en Q y W.',
    },
    {
      itemId: 2517,
      reason: 'Endless Hunger (65 AD + Omnivamp) para maximizar el escalado de AD en la pasiva Darkin.',
    },
    {
      itemId: 6610,
      reason: 'Cielo Desgarrado para curación explosiva por objetivo en peleas largas.',
    },
    {
      itemId: 3065,
      reason: 'Rostro Espiritual para amplificar un 25% las curaciones de Rhaast y el escudo de Eclipse/Sterak.',
    },
    {
      itemId: 2525,
      reason: 'Protoplasm Harness como alternativa defensiva Lifeline de 600 HP y 20 Haste.',
    },
    {
      itemId: 6665,
      reason: "Jak'Sho, el Proteico como cierre mixto de resistencias en peleas 5v5 muy largas.",
    }
  );

  const thirdSlot = planner.pickSlot(bruiserTailQueue);
  const fourthSlot = planner.pickSlot(bruiserTailQueue);
  const fifthSlot = planner.pickSlot(bruiserTailQueue);

  return {
    starter: planner.finalizeSlot(starter),
    firstCore: planner.finalizeSlot(firstCore),
    boots: planner.finalizeSlot(boots),
    secondCore: planner.finalizeSlot(secondCore),
    thirdSlot: planner.finalizeSlot(thirdSlot),
    fourthSlot: planner.finalizeSlot(fourthSlot),
    fifthSlot: planner.finalizeSlot(fifthSlot),
  };
}

function buildPurpleSequence(
  planner: InventoryPlanner,
  s: DraftSignals,
  thresholds: EngineContext['weights']['buildThresholds']
): OrderedBuildPlan {
  const starter = planner.pickSlot([
    {
      itemId: 1102,
      reason: 'Mascota Azul (Gustwalker) para acelerar reposicionamiento de Kayn Morado entre muros.',
    },
    {
      itemId: 1101,
      reason: 'Mascota Roja (Scorchclaw) para daño adicional y slow al iniciar escaramuzas.',
    },
  ]);

  const firstCore = planner.pickSlot([
    {
      itemId: 6699,
      reason: `Cicloespada Voltaica en 1.er ítem: 55 AD + Letalidad y slow del 99% cargado con Q/E para clavar la W de Rhaast sobre ${s.squishyNames}.`,
    },
    {
      itemId: 6697,
      reason: 'Hubris si conseguís ventaja temprana y buscás escalar AD infinito en escaramuzas.',
    },
    {
      itemId: 6692,
      reason: 'Eclipse para intercambios cortos con escudo frente a peleadores cuerpo a cuerpo.',
    },
  ]);

  const useMercs =
    s.pointAndClickCount >= thresholds.pointAndClickCcThreshold ||
    (s.hardCcHeavyCount >= 2 && s.apThreatCount >= thresholds.apShareThreshold);

  const boots = planner.pickSlot(
    useMercs
      ? [
          {
            itemId: 3111,
            reason: `Botas de Mercurio para evitar quedar bloqueado por ${s.ccNames} llevando una build ofensiva.`,
          },
          {
            itemId: 3158,
            reason: 'Botas Jonias de la Lucidez para mayor frecuencia de Q/E.',
          },
        ]
      : [
          {
            itemId: 3158,
            reason: 'Botas Jonias de la Lucidez para spamear Q + E y acelerar la transformación y el Smite.',
          },
          {
            itemId: 3111,
            reason: `Botas de Mercurio si ${s.ccNames} te fuerzan a jugar más defensivo.`,
          },
        ]
  );

  const secondCore = planner.pickSlot(
    s.needsEarlyAntiShield
      ? [
          {
            itemId: 6695,
            reason: `Colmillo de Serpiente adelantado al 2.º ítem: anula los escudos pesados de ${s.shieldNames} en cada Q/W de Rhaast Morado.`,
          },
          {
            itemId: 2517,
            reason: 'Endless Hunger si preferís priorizar 65 AD, Omnivamp y Haste antes de cortar escudos.',
          },
        ]
      : [
          {
            itemId: 2517,
            reason: 'Endless Hunger en 2.º slot: sus 65 AD + Haste por Bonus AD + Omnivamp disparan el daño porcentual y curación de Rhaast.',
          },
          {
            itemId: 6697,
            reason: 'Hubris para snowball puro de AD y Letalidad.',
          },
        ]
  );

  // Ensure Endless Hunger enters 3rd if Serpent's Fang took 2nd, otherwise Armor Pen enters 3rd
  const purpleTailQueue: CandidateChoice[] = [
    {
      itemId: 2517,
      reason: 'Endless Hunger (65 AD + Omnivamp + Haste escalable): núcleo ofensivo ideal para curarte media barra por Q en Kayn Morado.',
    },
  ];

  if (s.needsAntiHeal) {
    purpleTailQueue.push({
      itemId: 3033,
      reason: `Recordatorio Mortal: 30% penetración de armadura + Heridas Graves contra ${s.healerNames}.`,
    });
  } else {
    purpleTailQueue.push({
      itemId: 6694,
      reason: `Rencor de Serylda: 35% penetración de armadura y slow para derretir tanto a ${s.frontlineNames} como a ${s.squishyNames}.`,
    });
  }

  if (s.needsAntiShield) {
    purpleTailQueue.push({
      itemId: 6695,
      reason: `Colmillo de Serpiente para reducir los escudos de ${s.shieldNames}.`,
    });
  }

  if (s.pointAndClickCount >= 1) {
    purpleTailQueue.push({
      itemId: 3814,
      reason: `Filo de la Noche para entrar inmune al primer CC de ${s.ccNames}.`,
    });
  }

  if (s.apThreatCount >= thresholds.apShareThreshold) {
    purpleTailQueue.push({
      itemId: 3156,
      reason: `Fauces de Malmortius (Lifeline): 60 AD + RM y escudo mágico con Omnivamp frente a ${s.apNames}.`,
    });
  }

  purpleTailQueue.push(
    {
      itemId: 6333,
      reason: `Baile de la Muerte: 60 AD y mitigación diferida para sobrevivir el burst de ${s.adNames} antes de lanzar R.`,
    },
    {
      itemId: 2520,
      reason: 'Bastionbreaker para 55 AD, 18 Letalidad y 15 Haste en cierres rápidos de partida.',
    },
    {
      itemId: 3053,
      reason: 'Calibrador de Sterak (Lifeline) si necesitás un colchón defensivo en peleas 5v5 cerradas.',
    }
  );

  const thirdSlot = planner.pickSlot(purpleTailQueue);
  const fourthSlot = planner.pickSlot(purpleTailQueue);
  const fifthSlot = planner.pickSlot(purpleTailQueue);

  return {
    starter: planner.finalizeSlot(starter),
    firstCore: planner.finalizeSlot(firstCore),
    boots: planner.finalizeSlot(boots),
    secondCore: planner.finalizeSlot(secondCore),
    thirdSlot: planner.finalizeSlot(thirdSlot),
    fourthSlot: planner.finalizeSlot(fourthSlot),
    fifthSlot: planner.finalizeSlot(fifthSlot),
  };
}

function requireRune(
  runesById: ReadonlyMap<number, RuneStaticData>,
  preferredIds: readonly number[],
  treeFallback: string,
  isKeystone: boolean
): RuneStaticData {
  for (const id of preferredIds) {
    const found = runesById.get(id);
    if (found && found.isKeystone === isKeystone) {
      return found;
    }
  }
  const fallback = Array.from(runesById.values()).find(
    (r) => r.tree === treeFallback && r.isKeystone === isKeystone
  );
  if (!fallback) {
    throw new Error(
      `Missing ${isKeystone ? 'keystone' : 'perk'} in normalized runes for tree ${treeFallback}`
    );
  }
  return fallback;
}

function selectRunePage(
  form: KaynForm,
  signals: DraftSignals,
  runes: readonly RuneStaticData[]
): RunePageRecommendation {
  const runesById = getRunesByIdMap(runes);

  if (form === 'BLUE') {
    return {
      primaryTree: 'Domination',
      keystone: requireRune(runesById, [8128, 8112], 'Domination', true), // Dark Harvest
      primaryPerks: [
        requireRune(runesById, [8143], 'Domination', false), // Sudden Impact
        requireRune(runesById, [8140, 8137], 'Domination', false), // Grisly Mementos
        requireRune(runesById, [8135, 8105], 'Domination', false), // Treasure Hunter
      ],
      secondaryTree: 'Inspiration',
      secondaryPerks: [
        requireRune(runesById, [8304], 'Inspiration', false), // Magical Footwear
        requireRune(runesById, [8347], 'Inspiration', false), // Cosmic Insight
      ],
      statShards: [
        'Fuerza Adaptable (+9)',
        'Fuerza Adaptable (+9)',
        'Vida por Nivel (+10-180)',
      ],
      note: `Cosecha Oscura + Cazador de Tesoros aceleran tu primer pico de Letalidad y ejecuciones sobre ${signals.squishyNames}, mientras Calzado Mágico ahorra 300g y Perspicacia Cósmica reduce el enfriamiento de Flash, Smite e ítems activos (no acelera la evolución de la mascota).`,
    };
  }

  if (form === 'PURPLE') {
    return {
      primaryTree: 'Precision',
      keystone: requireRune(runesById, [8010], 'Precision', true), // Conqueror
      primaryPerks: [
        requireRune(runesById, [9111], 'Precision', false), // Triumph
        requireRune(runesById, [9105], 'Precision', false), // Legend: Haste
        requireRune(runesById, [8299, 8014], 'Precision', false), // Last Stand
      ],
      secondaryTree: 'Domination',
      secondaryPerks: [
        requireRune(runesById, [8143], 'Domination', false), // Sudden Impact
        requireRune(runesById, [8135, 8106], 'Domination', false), // Treasure Hunter
      ],
      statShards: [
        'Fuerza Adaptable (+9)',
        'Fuerza Adaptable (+9)',
        signals.hardCcHeavyCount >= 2
          ? 'Tenacidad y Resistencia a Ralentizaciones (+10%)'
          : 'Vida por Nivel (+10-180)',
      ],
      note: 'Conquistador sostiene los duelos cuerpo a cuerpo de Rhaast, combinado con Impacto Repentino y Cazador de Tesoros para potenciar el pico híbrido de Letalidad.',
    };
  }

  // RED (Rhaast Bruiser)
  const useResolveSecondary = signals.hardCcHeavyCount >= 3 || signals.apThreatCount >= 3;
  return {
    primaryTree: 'Precision',
    keystone: requireRune(runesById, [8010], 'Precision', true), // Conqueror
    primaryPerks: [
      requireRune(runesById, [9111], 'Precision', false), // Triumph
      requireRune(runesById, [9105], 'Precision', false), // Legend: Haste
      requireRune(runesById, [8299], 'Precision', false), // Last Stand
    ],
    secondaryTree: useResolveSecondary ? 'Resolve' : 'Inspiration',
    secondaryPerks: useResolveSecondary
      ? [
          requireRune(runesById, [8429, 8473], 'Resolve', false), // Conditioning
          requireRune(runesById, [8453, 8451], 'Resolve', false), // Revitalize
        ]
      : [
          requireRune(runesById, [8304], 'Inspiration', false), // Magical Footwear
          requireRune(runesById, [8347], 'Inspiration', false), // Cosmic Insight
        ],
    statShards: [
      'Fuerza Adaptable (+9)',
      'Fuerza Adaptable (+9)',
      signals.hardCcHeavyCount >= 2
        ? 'Tenacidad y Resistencia a Ralentizaciones (+10%)'
        : 'Vida por Nivel (+10-180)',
    ],
    note: useResolveSecondary
      ? `Conquistador + Último Esfuerzo con Valor secundario (Acondicionamiento + Revitalizar) maximizan resistencias y curaciones de Rhaast frente a ${signals.frontlineNames}, liberándote para comprar Botas de Mercurio temprano.`
      : `Conquistador + Leyenda: Aceleración dominan peleas largas contra ${signals.frontlineNames}, con Inspiración secundaria para ahorrar 300g en botas y tener Flash/Smite e ítems activos más seguido (no acelera la evolución de la mascota).`,
  };
}
