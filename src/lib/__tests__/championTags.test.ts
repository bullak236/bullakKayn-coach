import { describe, expect, it } from 'vitest';
import type { ChampionStaticData } from '@/engine/types';
import {
  buildChampionTagsCatalog,
  loadChampionTagsCatalog,
  loadChampionTagsOverrides,
} from '@/lib/championTags';
import { loadPatchFixtureBundle } from '@/test-fixtures/patchFixtureLoader';

describe('champion-tags-overrides and tactical catalog builder', () => {
  it('loads data/champion-tags-overrides.json with all 10 orbProfile edge cases and 40+ curated champions', async () => {
    const overrides = await loadChampionTagsOverrides();

    // 10 orbProfile edge cases
    expect(overrides.Lillia?.orbProfileOverride).toBe('RED');
    expect(overrides.Rakan?.orbProfileOverride).toBe('RED');
    expect(overrides.Nilah?.orbProfileOverride).toBe('RED');
    expect(overrides.Urgot?.orbProfileOverride).toBe('BLUE');
    expect(overrides.Thresh?.orbProfileOverride).toBe('BLUE');
    expect(overrides.Jayce?.orbProfileOverride).toBe('TRANSFORMER');
    expect(overrides.Nidalee?.orbProfileOverride).toBe('TRANSFORMER');
    expect(overrides.Elise?.orbProfileOverride).toBe('TRANSFORMER');
    expect(overrides.Gnar?.orbProfileOverride).toBe('TRANSFORMER');
    expect(overrides.Kayle?.orbProfileOverride).toBe('KAYLE_SCALING');

    // Curated SoloQ & flex picks tactical verification
    const requiredCuratedKeys = [
      'LeeSin',
      'Briar',
      'Lillia',
      'Viego',
      'Graves',
      'Amumu',
      'Khazix',
      'JarvanIV',
      'Nocturne',
      'Pantheon',
      'Poppy',
      'Gragas',
      'MonkeyKing',
      'Darius',
      'Mordekaiser',
      'Sett',
      'Aatrox',
      'DrMundo',
      'Ornn',
      'Camille',
      'Lulu',
      'Leona',
      'Nautilus',
      'Thresh',
      'Soraka',
      'Karma',
      'Malzahar',
      'Orianna',
      'Lux',
      'Syndra',
      'Yone',
      'Ahri',
      'Lissandra',
      'Jinx',
      'Ezreal',
      'Smolder',
      'Caitlyn',
      'Kaisa',
      'Swain',
      'Seraphine',
    ];

    for (const key of requiredCuratedKeys) {
      expect(overrides[key], `Missing curated override for ${key}`).toBeDefined();
      expect(
        Object.keys(overrides[key]?.roleWeights ?? {}).length,
        `Missing roleWeights for ${key}`
      ).toBeGreaterThan(0);
    }

    // Tactical accuracy spot checks
    expect(overrides.Malzahar?.ccReliability).toBe('POINT_AND_CLICK');
    expect(overrides.Lissandra?.ccReliability).toBe('POINT_AND_CLICK');
    expect(overrides.Pantheon?.ccReliability).toBe('POINT_AND_CLICK');
    expect(overrides.Lulu?.shieldScore).toBe(3);
    expect(overrides.Soraka?.healingScore).toBe(3);
  });

  it('infers baseline tags for uncurated champions and overlays overrides without losing manual fields', async () => {
    const sampleChampions: ChampionStaticData[] = [
      {
        championId: 62,
        key: 'MonkeyKing',
        name: 'Wukong',
        iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/MonkeyKing.png',
        attackRange: 175,
        orbProfile: 'RED',
        roles: ['JUNGLE', 'TOP'],
        baseStats: { hp: 610, hpPerLevel: 99, armor: 31, armorPerLevel: 4.7, mr: 28 },
        resource: 'Mana',
        spells: [],
      },
      {
        championId: 904,
        key: 'Zaahen',
        name: 'Zaahen',
        iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/Zaahen.png',
        attackRange: 175,
        orbProfile: 'RED',
        roles: ['TOP', 'JUNGLE'],
        baseStats: { hp: 645, hpPerLevel: 104, armor: 36, armorPerLevel: 4.6, mr: 32 },
        resource: 'Mana',
        spells: [],
      },
    ];

    const overrides = await loadChampionTagsOverrides();
    const catalog = buildChampionTagsCatalog(sampleChampions, overrides);

    expect(catalog.MonkeyKing?.durability).toBe('BRUISER');
    expect(catalog.MonkeyKing?.roleWeights.JUNGLE).toBeGreaterThan(0.4);
    expect(catalog.MonkeyKing?.roleWeights.TOP).toBeGreaterThan(0.2);

    // Uncurated brand-new champion gets valid inferred defaults
    expect(catalog.Zaahen).toBeDefined();
    expect(catalog.Zaahen?.durability).toBe('BRUISER');
    expect(catalog.Zaahen?.earlyJgThreat).not.toBeNull();
  });

  it('validates generated data/champion-tags.json and normalized patch snapshot against live contracts', async () => {
    const [catalog, patchBundle] = await Promise.all([
      loadChampionTagsCatalog(),
      loadPatchFixtureBundle(),
    ]);

    expect(Object.keys(catalog).length).toBe(patchBundle.champions.length);

    const byKey = new Map(patchBundle.champions.map((c) => [c.key, c]));
    expect(byKey.get('MonkeyKing')?.championId).toBe(62);
    expect(byKey.get('Fiddlesticks')?.championId).toBe(9);
    expect(byKey.get('Lillia')?.orbProfile).toBe('RED');
    expect(byKey.get('Rakan')?.orbProfile).toBe('RED');
    expect(byKey.get('Nilah')?.orbProfile).toBe('RED');
    expect(byKey.get('Urgot')?.orbProfile).toBe('BLUE');
    expect(byKey.get('Thresh')?.orbProfile).toBe('BLUE');
    expect(byKey.get('Jayce')?.orbProfile).toBe('TRANSFORMER');
    expect(byKey.get('Nidalee')?.orbProfile).toBe('TRANSFORMER');
    expect(byKey.get('Elise')?.orbProfile).toBe('TRANSFORMER');
    expect(byKey.get('Gnar')?.orbProfile).toBe('TRANSFORMER');
    expect(byKey.get('Kayle')?.orbProfile).toBe('KAYLE_SCALING');
  });
});
