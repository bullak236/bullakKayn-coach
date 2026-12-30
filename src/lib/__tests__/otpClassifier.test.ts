import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ItemStaticData, RuneStaticData } from '@/engine/types';
import {
  KaynOtpListFileSchema,
  OtpMetaStatsSchema,
} from '@/lib/schemas';
import {
  aggregateOtpMatches,
  classifyKaynMatchParticipant,
  type RawMatchV5ForOtp,
} from '@/lib/otpClassifier';

function makeItem(
  id: number,
  name: string,
  overrides: Partial<ItemStaticData['stats']> = {},
  totalGold = 3000,
  tags: string[] = ['Damage']
): ItemStaticData {
  return {
    id,
    name,
    iconUrl: `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/${id}.png`,
    totalGold,
    tags,
    passiveDescription: '',
    from: [],
    stats: {
      ad: 0,
      lethality: 0,
      armorPenPercent: 0,
      hp: 0,
      abilityHaste: 0,
      armor: 0,
      mr: 0,
      omnivamp: 0,
      moveSpeed: 0,
      critChance: 0,
      tenacity: 0,
      baseHealthRegen: 0,
      attackSpeed: 0,
      lifeSteal: 0,
      moveSpeedPercent: 0,
      healShieldPower: 0,
      ...overrides,
    },
  };
}

const ITEMS_FIXTURE: ItemStaticData[] = [
  makeItem(1102, 'Gustwalker Hatchling', {}, 450, ['Jungle']),
  makeItem(3158, 'Ionian Boots of Lucidity', { abilityHaste: 10, moveSpeed: 45 }, 900, ['Boots']),
  makeItem(3047, 'Plated Steelcaps', { armor: 25, moveSpeed: 45 }, 1200, ['Boots']),
  makeItem(6697, 'Hubris', { ad: 60, lethality: 18, abilityHaste: 15 }, 3000),
  makeItem(3814, 'Edge of Night', { ad: 50, lethality: 15, hp: 250 }, 3000),
  makeItem(6695, "Serpent's Fang", { ad: 55, lethality: 15 }, 2500),
  makeItem(6694, "Serylda's Grudge", { ad: 45, armorPenPercent: 35, abilityHaste: 15 }, 3000),
  makeItem(2517, 'Endless Hunger', { ad: 60, omnivamp: 10, abilityHaste: 20 }, 3100),
  makeItem(6692, 'Eclipse', { ad: 60, abilityHaste: 15 }, 2900),
  makeItem(3071, 'Black Cleaver', { ad: 40, hp: 400, abilityHaste: 20 }, 3000),
  makeItem(3053, "Sterak's Gage", { hp: 400 }, 3200),
  makeItem(3065, 'Spirit Visage', { hp: 400, mr: 50, abilityHaste: 10 }, 2700, ['SpellBlock', 'Health']),
];

const RUNES_FIXTURE: RuneStaticData[] = [
  {
    id: 8128,
    name: 'Dark Harvest',
    tree: 'Domination',
    isKeystone: true,
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/Domination/DarkHarvest/DarkHarvest.png',
  },
  {
    id: 8010,
    name: 'Conqueror',
    tree: 'Precision',
    isKeystone: true,
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/Precision/Conqueror/Conqueror.png',
  },
  {
    id: 8369,
    name: 'First Strike',
    tree: 'Inspiration',
    isKeystone: true,
    iconUrl: 'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/Inspiration/FirstStrike/FirstStrike.png',
  },
];

describe('otpClassifier & Kayn OTP roster schema', () => {
  const itemsById = new Map(ITEMS_FIXTURE.map((i) => [i.id, i]));
  const runesById = new Map(RUNES_FIXTURE.map((r) => [r.id, r]));

  it('validates curated data/kayn-otps.json with 15-20 players across americas, europe, and asia', async () => {
    const raw = JSON.parse(
      await fs.readFile(path.resolve('data/kayn-otps.json'), 'utf-8')
    );
    const parsed = KaynOtpListFileSchema.parse(raw);
    expect(parsed.players.length).toBeGreaterThanOrEqual(15);
    expect(parsed.players.length).toBeLessThanOrEqual(20);
    const regions = new Set(parsed.players.map((p) => p.region));
    expect(regions.has('americas')).toBe(true);
    expect(regions.has('europe')).toBe(true);
    expect(regions.has('asia')).toBe(true);
  });

  it('classifies championTransform and itemization accurately into UNTRANSFORMED, BLUE, RED, and PURPLE', () => {
    // 1. championTransform === 0 -> UNTRANSFORMED
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 0,
          win: false,
          item0: 6697,
          item1: 3814,
        },
        1500,
        itemsById
      )
    ).toBe('UNTRANSFORMED');

    // 2. Remake / early FF < 900s -> UNTRANSFORMED even if transformed
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 2,
          win: true,
          item0: 6697,
        },
        840,
        itemsById
      )
    ).toBe('UNTRANSFORMED');

    // 3. championTransform === 2 -> BLUE
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 2,
          win: true,
          item0: 6697,
          item1: 3814,
          item2: 6694,
        },
        1650,
        itemsById
      )
    ).toBe('BLUE');

    // 4. championTransform === 1 with Bruiser items -> RED
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 1,
          win: true,
          item0: 6692, // Eclipse
          item1: 3071, // Black Cleaver
          item2: 3053, // Sterak's Gage
          item3: 3065, // Spirit Visage
          item4: 3047,
        },
        1800,
        itemsById
      )
    ).toBe('RED');

    // 5. championTransform === 1 with >= 2 Lethality items -> PURPLE
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 1,
          win: true,
          item0: 6697, // Hubris (lethality 18)
          item1: 3814, // Edge of Night (lethality 15)
          item2: 6694, // Serylda's Grudge
          item3: 3158,
        },
        1720,
        itemsById
      )
    ).toBe('PURPLE');

    // 6. championTransform === 1 with 1 Lethality + Endless Hunger and NO pure tank items -> PURPLE
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 1,
          win: true,
          item0: 6697, // Hubris (lethality 18)
          item1: 2517, // Endless Hunger
          item2: 3071, // Black Cleaver
        },
        1720,
        itemsById
      )
    ).toBe('PURPLE');

    // 7. championTransform === 1 with 1 Lethality + Endless Hunger + Spirit Visage (pure tank) -> RED
    expect(
      classifyKaynMatchParticipant(
        {
          championId: 141,
          championTransform: 1,
          win: false,
          item0: 6697,
          item1: 2517,
          item2: 3065, // Pure tank item disqualifies single-lethality combo
        },
        1900,
        itemsById
      )
    ).toBe('RED');
  });

  it('aggregates winrate, pickShare, top 5 core items, and top 2 keystones per form from match-v5 fixtures', () => {
    const makeMatch = (
      matchId: string,
      duration: number,
      transform: number,
      win: boolean,
      items: number[],
      keystoneId: number
    ): RawMatchV5ForOtp => ({
      metadata: { matchId },
      info: {
        gameDuration: duration,
        gameVersion: '16.23.601.1234',
        queueId: 420,
        participants: [
          {
            puuid: 'otp-puuid-1',
            championId: 141,
            championTransform: transform,
            win,
            item0: items[0] ?? 0,
            item1: items[1] ?? 0,
            item2: items[2] ?? 0,
            item3: items[3] ?? 0,
            item4: items[4] ?? 0,
            item5: items[5] ?? 0,
            perks: {
              styles: [{ selections: [{ perk: keystoneId }] }],
            },
          },
        ],
      },
    });

    const matches: RawMatchV5ForOtp[] = [
      // Remake (<900s) -> discarded
      makeMatch('KR_1', 620, 0, false, [1102], 8128),
      // 3 BLUE matches (2 wins, 1 loss)
      makeMatch('KR_2', 1600, 2, true, [1102, 3158, 6697, 6695, 6694], 8128),
      makeMatch('KR_3', 1750, 2, true, [3158, 6697, 3814, 6694], 8128),
      makeMatch('EUW_1', 1520, 2, false, [3158, 6697, 3814], 8369),
      // Duplicate matchId -> ignored
      makeMatch('EUW_1', 1520, 2, false, [3158, 6697, 3814], 8369),
      // 2 RED matches (1 win, 1 loss)
      makeMatch('NA_1', 1900, 1, true, [3047, 6692, 3071, 3053, 3065], 8010),
      makeMatch('NA_2', 2010, 1, false, [3047, 6692, 3071, 3065], 8010),
      // 1 PURPLE match (1 win)
      makeMatch('EUW_2', 1680, 1, true, [3158, 6697, 3814, 2517], 8010),
    ];

    const stats = aggregateOtpMatches({
      matches,
      itemsById,
      runesById,
      patchVersion: '16.23.1',
      scannedOtpsCount: 3,
    });

    const validated = OtpMetaStatsSchema.parse(stats);
    expect(validated.totalAnalyzedMatches).toBe(6);
    expect(validated.discardedUntransformedCount).toBe(1);
    expect(validated.patchPrefix).toBe('16.23.');

    // BLUE: 3/6 = 50% pickShare, 2/3 = 66.7% winrate
    expect(validated.forms.BLUE.games).toBe(3);
    expect(validated.forms.BLUE.wins).toBe(2);
    expect(validated.forms.BLUE.pickShare).toBe(50);
    expect(validated.forms.BLUE.winrate).toBe(66.7);
    // Boots (3158) and jungle pet (1102) excluded from topItems; Hubris (6697) bought in all 3 BLUE games
    expect(validated.forms.BLUE.topItems[0]?.itemId).toBe(6697);
    expect(validated.forms.BLUE.topItems[0]?.games).toBe(3);
    expect(validated.forms.BLUE.topKeystones).toHaveLength(2);
    expect(validated.forms.BLUE.topKeystones[0]?.runeId).toBe(8128);

    // RED: 2/6 = 33.3% pickShare, 1/2 = 50% winrate
    expect(validated.forms.RED.games).toBe(2);
    expect(validated.forms.RED.pickShare).toBe(33.3);
    expect(validated.forms.RED.winrate).toBe(50);

    // PURPLE: 1/6 = 16.7% pickShare, 1/1 = 100% winrate
    expect(validated.forms.PURPLE.games).toBe(1);
    expect(validated.forms.PURPLE.pickShare).toBe(16.7);
    expect(validated.forms.PURPLE.winrate).toBe(100);
  });
});
