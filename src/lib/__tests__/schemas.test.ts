import { describe, expect, it } from 'vitest';
import {
  ChampionStaticDataSchema,
  ChampionTacticalTagsSchema,
  ChampionTagsOverridesFileSchema,
  DraftInputSchema,
  ItemStaticDataSchema,
  JungleMapNodesFileSchema,
  OrderedBuildPlanSchema,
  PathingPlanSchema,
  RuneStaticDataSchema,
} from '@/lib/schemas';

describe('Zod domain schemas', () => {
  it('validates ChampionStaticData and rejects non-positive numeric championId', () => {
    const validWukong = {
      championId: 62,
      key: 'MonkeyKing',
      name: 'Wukong',
      iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/MonkeyKing.png',
      attackRange: 175,
      orbProfile: 'RED',
      roles: ['JUNGLE', 'TOP'],
      baseStats: {
        hp: 610,
        hpPerLevel: 99,
        armor: 31,
        armorPerLevel: 4.7,
        mr: 28,
      },
      resource: 'Mana',
    };

    expect(ChampionStaticDataSchema.parse(validWukong).championId).toBe(62);
    expect(() =>
      ChampionStaticDataSchema.parse({ ...validWukong, championId: -1 })
    ).toThrow();
  });

  it('enforces tactical score bounds (0..3) and roleWeights (0..1) on ChampionTacticalTags', () => {
    const validTags = {
      orbProfileOverride: 'RED',
      durability: 'BRUISER',
      hpStacking: 2,
      armorStacking: 1,
      hardCcScore: 2,
      ccReliability: 'RELIABLE',
      mobilityScore: 3,
      shieldScore: 1,
      healingScore: 2,
      gankSetupScore: 2,
      earlyJgThreat: 3,
      damageProfile: 'AD',
      roleWeights: { JUNGLE: 0.85, TOP: 0.15 },
    };

    expect(ChampionTacticalTagsSchema.parse(validTags).earlyJgThreat).toBe(3);
    expect(() =>
      ChampionTacticalTagsSchema.parse({ ...validTags, hpStacking: 4 })
    ).toThrow();
    expect(() =>
      ChampionTacticalTagsSchema.parse({
        ...validTags,
        roleWeights: { JUNGLE: 1.5 },
      })
    ).toThrow();
  });

  it('allows partial overrides in ChampionTagsOverridesFileSchema', () => {
    const sampleOverrides = {
      Lillia: {
        orbProfileOverride: 'RED',
        durability: 'BRUISER',
        earlyJgThreat: 2,
        roleWeights: { JUNGLE: 0.95, TOP: 0.05 },
      },
      Kayle: {
        orbProfileOverride: 'KAYLE_SCALING',
      },
    };

    const parsed = ChampionTagsOverridesFileSchema.parse(sampleOverrides);
    expect(parsed.Lillia?.orbProfileOverride).toBe('RED');
    expect(parsed.Kayle?.orbProfileOverride).toBe('KAYLE_SCALING');
  });

  it('validates ItemStaticData and RuneStaticData contracts', () => {
    const hubris = {
      id: 6697,
      name: 'Hubris',
      iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/6697.png',
      totalGold: 2800,
      stats: {
        ad: 55,
        lethality: 18,
        armorPenPercent: 0,
        hp: 0,
        abilityHaste: 10,
        armor: 0,
        mr: 0,
        omnivamp: 0,
        moveSpeed: 0,
      },
      tags: ['Damage', 'ArmorPenetration', 'AbilityHaste'],
      passiveDescription: 'Eminence: Takedowns grant bonus Attack Damage for 90s.',
    };

    const conqueror = {
      id: 8010,
      name: 'Conqueror',
      tree: 'Precision',
      isKeystone: true,
      iconUrl: 'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/Precision/Conqueror/Conqueror.png',
    };

    expect(ItemStaticDataSchema.parse(hubris).stats.lethality).toBe(18);
    expect(RuneStaticDataSchema.parse(conqueror).isKeystone).toBe(true);
  });

  it('requires mapSide and exactly 5 enemies in DraftInput, while keeping allies optional (0..4)', () => {
    const minimalDraft = {
      mapSide: 'BLUE_SIDE',
      enemies: [
        { championId: 516 },
        { championId: 64, role: 'JUNGLE' },
        { championId: 103 },
        { championId: 222 },
        { championId: 117 },
      ],
    };

    expect(DraftInputSchema.parse(minimalDraft).allies).toBeUndefined();

    const withTwoAllies = {
      ...minimalDraft,
      mapSide: 'RED_SIDE',
      allies: [
        { championId: 89, role: 'SUPPORT' },
        { championId: 61, role: 'MID' },
      ],
    };
    expect(DraftInputSchema.parse(withTwoAllies).allies).toHaveLength(2);

    // Rejects fewer than 5 enemies
    expect(() =>
      DraftInputSchema.parse({
        mapSide: 'BLUE_SIDE',
        enemies: [{ championId: 64 }],
      })
    ).toThrow();

    // Rejects more than 4 allies
    expect(() =>
      DraftInputSchema.parse({
        ...minimalDraft,
        allies: [
          { championId: 1 },
          { championId: 2 },
          { championId: 3 },
          { championId: 4 },
          { championId: 5 },
        ],
      })
    ).toThrow();
  });

  it('enforces all 7 sequential slots in OrderedBuildPlan and valid PathingPlan', () => {
    const mkSlot = (itemId: number, itemName: string, totalGold: number, reason: string) => ({
      itemId,
      itemName,
      iconUrl: `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/${itemId}.png`,
      totalGold,
      reason,
      alternatives: [],
    });

    const orderedBuild = {
      starter: mkSlot(1102, 'Gustwalker Hatchling', 450, 'Gustwalker para tempo y entrada a flancos.'),
      firstCore: mkSlot(6697, 'Hubris', 2800, 'Pico temprano de letalidad y snowball.'),
      boots: mkSlot(3158, 'Ionian Boots of Lucidity', 900, 'Aceleración de habilidades y enfriamiento de Smite.'),
      secondCore: {
        ...mkSlot(6695, "Serpent's Fang", 2500, 'Adelantado al 2.º slot por escudos de Lulu + Shen.'),
        alternatives: [
          {
            itemId: 3142,
            itemName: "Youmuu's Ghostblade",
            iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/3142.png',
            totalGold: 2800,
            reason: 'Si priorizás rotación pura sin escudos.',
          },
        ],
      },
      thirdSlot: mkSlot(6694, "Serylda's Grudge", 3000, 'Penetración porcentual en mid-game.'),
      fourthSlot: mkSlot(3814, 'Edge of Night', 3000, 'Escudo de hechizos contra CC de iniciación.'),
      fifthSlot: mkSlot(6696, 'Axiom Arc', 2750, 'Cierre de teamfights con enfriamiento de R.'),
    };

    expect(OrderedBuildPlanSchema.parse(orderedBuild).secondCore.itemId).toBe(6695);

    const pathingPlan = {
      mapSide: 'BLUE_SIDE',
      routeName: 'Full Clear Top-to-Bot hacia Orbes Azules',
      steps: [
        { stepNumber: 1, nodeId: 'BLUE_BLUE', action: 'START', note: 'Inicio sin leash.' },
        { stepNumber: 2, nodeId: 'BLUE_GROMP', action: 'CLEAR', note: 'Smite temprano si hay presión.' },
        { stepNumber: 3, nodeId: 'BOT_SCUTTLE', action: 'SCUTTLE', note: 'Control de visión bot.' },
        { stepNumber: 4, nodeId: 'LANE_BOT', action: 'GANK', note: 'Doble objetivo de orbes azules.' },
      ],
      priorityLane: 'BOT',
      orbAlignmentNote: 'Bot entrega orbes azules dobles alineados con Shadow Assassin.',
      dangerZones: [
        { nodeId: 'TOP_SCUTTLE', reason: 'Lee Sin gana 1v1 nivel 3–4 con prioridad.' },
      ],
    };

    expect(PathingPlanSchema.parse(pathingPlan).steps).toHaveLength(4);
  });

  it('rejects out-of-bounds coordinates (<0 or >1000) or missing nodes in JungleMapNodesFileSchema', () => {
    expect(() =>
      JungleMapNodesFileSchema.parse({
        mapId: 11,
        coordinateSpace: { min: 0, max: 1000 },
        nodes: {
          BLUE_RED: { id: 'BLUE_RED', label: 'Blue Red Buff', x: 1200, y: 500, category: 'CAMP' },
        },
      })
    ).toThrow();
  });
});
