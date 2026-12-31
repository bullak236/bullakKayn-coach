import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { syncPatchData } from '@/lib/patchSync';

function buildCompleteMockPayloads(version = '16.23.1') {
  // Generate 100 valid Meraki champions so MerakiChampionsMapSchema (>=100) passes
  const merakiChampions: Record<string, unknown> = {
    MonkeyKing: {
      id: 62,
      key: 'MonkeyKing',
      name: 'Wukong',
      attackType: 'MELEE',
      positions: ['JUNGLE', 'TOP'],
      roles: ['FIGHTER', 'DIVER'],
      resource: 'MANA',
    },
    Fiddlesticks: {
      id: 9,
      key: 'Fiddlesticks',
      name: 'Fiddlesticks',
      attackType: 'RANGED',
      positions: ['JUNGLE'],
      roles: ['MAGE'],
      resource: 'MANA',
    },
    Lillia: {
      id: 876,
      key: 'Lillia',
      name: 'Lillia',
      attackType: 'MELEE',
      positions: ['JUNGLE'],
      roles: ['SKIRMISHER'],
      resource: 'MANA',
    },
    Urgot: {
      id: 6,
      key: 'Urgot',
      name: 'Urgot',
      attackType: 'RANGED',
      positions: ['TOP'],
      roles: ['JUGGERNAUT'],
      resource: 'MANA',
    },
    Kayle: {
      id: 10,
      key: 'Kayle',
      name: 'Kayle',
      attackType: 'MELEE',
      positions: ['TOP'],
      roles: ['FIGHTER'],
      resource: 'MANA',
    },
  };

  for (let i = 1; i <= 100; i++) {
    const fillerKey = `ChampFiller${i}`;
    merakiChampions[fillerKey] = {
      id: 1000 + i,
      key: fillerKey,
      name: `Champ Filler ${i}`,
      attackType: 'MELEE',
      positions: ['TOP'],
      roles: ['FIGHTER'],
      resource: 'MANA',
    };
  }

  // Generate >=50 Meraki items so MerakiItemsMapSchema passes
  const merakiItems: Record<string, unknown> = {
    '6697': {
      id: 6697,
      name: 'Hubris',
      removed: false,
      simpleDescription: 'Takedowns grant bonus AD',
      passives: [
        {
          name: 'Eminence',
          effects: 'Scoring a takedown grants {{as|15 (+ 2 per statue) bonus AD}} for 90s.',
        },
      ],
    },
  };
  for (let i = 1; i <= 55; i++) {
    const itemId = String(4000 + i);
    merakiItems[itemId] = {
      id: 4000 + i,
      name: `Filler Item ${i}`,
      removed: false,
      passives: [],
    };
  }

  const ddragonChampions = {
    version,
    data: {
      MonkeyKing: {
        id: 'MonkeyKing',
        key: '62',
        name: 'Wukong',
        partype: 'Mana',
        tags: ['Fighter', 'Tank'],
        image: { full: 'MonkeyKing.png' },
        stats: {
          hp: 610,
          hpperlevel: 99,
          armor: 31,
          armorperlevel: 4.7,
          spellblock: 28,
          attackrange: 175,
        },
      },
      Fiddlesticks: {
        id: 'Fiddlesticks',
        key: '9',
        name: 'Fiddlesticks',
        partype: 'Mana',
        tags: ['Mage', 'Support'],
        image: { full: 'Fiddlesticks.png' },
        stats: {
          hp: 650,
          hpperlevel: 106,
          armor: 34,
          armorperlevel: 4.7,
          spellblock: 30,
          attackrange: 480,
        },
      },
      Lillia: {
        id: 'Lillia',
        key: '876',
        name: 'Lillia',
        partype: 'Mana',
        tags: ['Fighter', 'Mage'],
        image: { full: 'Lillia.png' },
        stats: {
          hp: 605,
          hpperlevel: 105,
          armor: 22,
          armorperlevel: 4.5,
          spellblock: 32,
          attackrange: 325,
        },
      },
      Urgot: {
        id: 'Urgot',
        key: '6',
        name: 'Urgot',
        partype: 'Mana',
        tags: ['Fighter', 'Tank'],
        image: { full: 'Urgot.png' },
        stats: {
          hp: 655,
          hpperlevel: 102,
          armor: 36,
          armorperlevel: 5,
          spellblock: 32,
          attackrange: 350,
        },
      },
      Kayle: {
        id: 'Kayle',
        key: '10',
        name: 'Kayle',
        partype: 'Mana',
        tags: ['Fighter', 'Mage'],
        image: { full: 'Kayle.png' },
        stats: {
          hp: 670,
          hpperlevel: 92,
          armor: 26,
          armorperlevel: 4.2,
          spellblock: 22,
          attackrange: 175,
        },
      },
      Zaahen: {
        id: 'Zaahen',
        key: '904',
        name: 'Zaahen',
        partype: 'Mana',
        tags: ['Fighter'],
        image: { full: 'Zaahen.png' },
        stats: {
          hp: 640,
          hpperlevel: 100,
          armor: 35,
          armorperlevel: 4.5,
          spellblock: 32,
          attackrange: 175,
        },
      },
      Kayn: {
        id: 'Kayn',
        key: '141',
        name: 'Kayn',
        partype: 'Mana',
        tags: ['Fighter', 'Assassin'],
        image: { full: 'Kayn.png' },
        stats: {
          hp: 650,
          hpperlevel: 109,
          armor: 38,
          armorperlevel: 4.5,
          spellblock: 32,
          attackrange: 175,
        },
        spells: [
          { id: 'KaynQ', name: 'Reaping Slash', cooldown: [7, 6.5, 6, 5.5, 5], image: { full: 'KaynQ.png' } },
          { id: 'KaynW', name: "Blade's Reach", cooldown: [13, 12, 11, 10, 9], image: { full: 'KaynW.png' } },
          { id: 'KaynE', name: 'Shadow Step', cooldown: [21, 19, 17, 15, 13], image: { full: 'KaynE.png' } },
          { id: 'KaynR', name: 'Umbral Trespass', cooldown: [120, 100, 80], image: { full: 'KaynR.png' } },
        ],
      },
    },
  };

  const ddragonItems = {
    version,
    data: {
      '1102': {
        name: 'Gustwalker Hatchling',
        description: '<mainText>Jungle companion.</mainText>',
        image: { full: '1102.png' },
        gold: { base: 450, purchasable: true, total: 450, sell: 0 },
        tags: ['Jungle'],
        maps: { '11': true },
        stats: {},
      },
      '1106': {
        name: 'Gustwalker Hatchling',
        description: '<mainText>Duplicate jungle pet id.</mainText>',
        image: { full: '1106.png' },
        gold: { base: 450, purchasable: true, total: 450, sell: 0 },
        tags: ['Jungle'],
        maps: { '11': true },
        stats: {},
      },
      '3158': {
        name: 'Ionian Boots of Lucidity',
        description:
          '<mainText><stats><attention>10</attention> Ability Haste<br><attention>45</attention> Move Speed</stats></mainText>',
        image: { full: '3158.png' },
        gold: { base: 300, purchasable: true, total: 900, sell: 630 },
        tags: ['Boots', 'AbilityHaste'],
        maps: { '11': true },
        stats: { FlatMovementSpeedMod: 45 },
      },
      '1001': {
        name: 'Boots',
        description: '<mainText>Move speed.</mainText>',
        image: { full: '1001.png' },
        gold: { base: 300, purchasable: true, total: 300, sell: 210 },
        tags: ['Boots'],
        into: ['3158'],
        maps: { '11': true },
        stats: { FlatMovementSpeedMod: 25 },
      },
      '1036': {
        name: 'Long Sword',
        description: '<mainText>AD.</mainText>',
        image: { full: '1036.png' },
        gold: { base: 350, purchasable: true, total: 350, sell: 245 },
        tags: ['Damage'],
        into: ['3134'],
        maps: { '11': true },
        stats: { FlatPhysicalDamageMod: 10 },
      },
      '3134': {
        name: 'Serrated Dirk',
        description: '<mainText>AD + Lethality.</mainText>',
        image: { full: '3134.png' },
        gold: { base: 300, purchasable: true, total: 1000, sell: 700 },
        tags: ['Damage'],
        from: ['1036', '1036'],
        into: ['6697'],
        maps: { '11': true },
        stats: { FlatPhysicalDamageMod: 20 },
      },
      '6697': {
        name: 'Hubris',
        description:
          '<mainText><stats><attention>55</attention> Attack Damage<br><attention>18</attention> Lethality<br><attention>10</attention> Ability Haste</stats><br><br><passive>Eminence</passive><br>Bonus AD on takedown.</mainText>',
        image: { full: '6697.png' },
        gold: { base: 750, purchasable: true, total: 2800, sell: 1960 },
        tags: ['Damage', 'ArmorPenetration', 'AbilityHaste'],
        from: ['3134'],
        maps: { '11': true },
        stats: { FlatPhysicalDamageMod: 55 },
      },
      '3053': {
        name: "Sterak's Gage",
        description:
          '<mainText><stats><attention>400</attention> Health<br><attention>20%</attention> Tenacity</stats><br><br><passive>The Claws that Catch</passive><br>Gain bonus AD equal to 45% base AD.</mainText>',
        image: { full: '3053.png' },
        gold: { base: 1050, purchasable: true, total: 3200, sell: 2240 },
        tags: ['Health', 'Damage', 'Tenacity'],
        maps: { '11': true },
        stats: { FlatHPPoolMod: 400 },
      },
      '3089': {
        name: "Rabadon's Deathcap",
        description: '<mainText><stats><attention>130</attention> Ability Power</stats></mainText>',
        image: { full: '3089.png' },
        gold: { base: 1100, purchasable: true, total: 3500, sell: 2450 },
        tags: ['SpellDamage'],
        maps: { '11': true },
        stats: {},
      },
      '667666': {
        name: 'The Collector (Arena Clone)',
        description: '<mainText><stats><attention>50</attention> Attack Damage</stats></mainText>',
        image: { full: '6676.png' },
        gold: { base: 500, purchasable: true, total: 3000, sell: 2100 },
        tags: ['Damage', 'CriticalStrike'],
        maps: { '11': true },
        stats: { FlatPhysicalDamageMod: 50 },
      },
      '2008': {
        name: '',
        description: '',
        image: { full: '2008.png' },
        gold: { base: 0, purchasable: false, total: 0, sell: 0 },
        tags: [],
        maps: { '11': true },
        stats: {},
      },
    },
  };

  const ddragonRunes = [
    {
      id: 8000,
      key: 'Precision',
      name: 'Precision',
      icon: 'perk-images/Styles/7201_Precision.png',
      slots: [
        {
          runes: [
            {
              id: 8010,
              key: 'Conqueror',
              name: 'Conqueror',
              icon: 'perk-images/Styles/Precision/Conqueror/Conqueror.png',
            },
          ],
        },
        {
          runes: [
            {
              id: 9111,
              key: 'Triumph',
              name: 'Triumph',
              icon: 'perk-images/Styles/Precision/Triumph.png',
            },
          ],
        },
      ],
    },
  ];

  const cdragonSummary = [
    { id: -1, name: 'None', alias: 'None', roles: [] },
    { id: 62, name: 'Wukong', alias: 'MonkeyKing', roles: ['fighter', 'tank'] },
    { id: 9, name: 'Fiddlesticks', alias: 'Fiddlesticks', roles: ['mage', 'support'] },
    { id: 876, name: 'Lillia', alias: 'Lillia', roles: ['fighter', 'mage'] },
    { id: 6, name: 'Urgot', alias: 'Urgot', roles: ['fighter', 'tank'] },
    { id: 10, name: 'Kayle', alias: 'Kayle', roles: ['fighter', 'mage'] },
    { id: 904, name: 'Zaahen', alias: 'Zaahen', roles: ['fighter'] },
  ];

  const cdragonPerks = [
    {
      id: 8010,
      name: 'Conqueror',
      iconPath: '/lol-game-data/assets/v1/perk-images/Styles/Precision/Conqueror/Conqueror.png',
    },
    {
      id: 9111,
      name: 'Triumph',
      iconPath: '/lol-game-data/assets/v1/perk-images/Styles/Precision/Triumph.png',
    },
  ];

  return {
    merakiChampions,
    merakiItems,
    ddragonChampions,
    ddragonItems,
    ddragonRunes,
    cdragonSummary,
    cdragonPerks,
  };
}

describe('syncPatchData', () => {
  let tempCacheDir: string;

  beforeEach(async () => {
    tempCacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-patch-sync-'));
  });

  afterEach(async () => {
    await fs.rm(tempCacheDir, { recursive: true, force: true });
  });

  it('normalizes DDragon + CDragon + Meraki payloads, resolves tricky championIds/orbs, filters items, and caches to disk', async () => {
    const mock = buildCompleteMockPayloads('16.23.1');
    let dataFetchCount = 0;

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/versions.json')) {
        return new Response(JSON.stringify(['16.23.1', '16.22.1']), { status: 200 });
      }
      dataFetchCount++;
      if (url.endsWith('/championFull.json')) {
        return new Response(JSON.stringify(mock.ddragonChampions), { status: 200 });
      }
      if (url.endsWith('/item.json')) {
        return new Response(JSON.stringify(mock.ddragonItems), { status: 200 });
      }
      if (url.endsWith('/runesReforged.json')) {
        return new Response(JSON.stringify(mock.ddragonRunes), { status: 200 });
      }
      if (url.endsWith('/champion-summary.json')) {
        return new Response(JSON.stringify(mock.cdragonSummary), { status: 200 });
      }
      if (url.endsWith('/perks.json')) {
        return new Response(JSON.stringify(mock.cdragonPerks), { status: 200 });
      }
      if (url.includes('merakianalytics') && url.endsWith('/champions.json')) {
        return new Response(JSON.stringify(mock.merakiChampions), { status: 200 });
      }
      if (url.includes('merakianalytics') && url.endsWith('/items.json')) {
        return new Response(JSON.stringify(mock.merakiItems), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    const result = await syncPatchData({
      cacheRootDir: tempCacheDir,
      fetchImpl: fakeFetch,
    });

    expect(result.meta.patchVersion).toBe('16.23.1');
    expect(result.meta.dataFreshness).toBe('SYNCED');
    expect(result.meta.minimapUrl).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/map/map11.png'
    );

    const wukong = result.champions.find((c) => c.key === 'MonkeyKing');
    const fiddle = result.champions.find((c) => c.key === 'Fiddlesticks');
    const lillia = result.champions.find((c) => c.key === 'Lillia');
    const urgot = result.champions.find((c) => c.key === 'Urgot');
    const kayle = result.champions.find((c) => c.key === 'Kayle');
    const zaahen = result.champions.find((c) => c.key === 'Zaahen');

    expect(wukong?.championId).toBe(62);
    expect(wukong?.name).toBe('Wukong');
    expect(fiddle?.championId).toBe(9);
    expect(lillia?.orbProfile).toBe('RED');
    expect(urgot?.orbProfile).toBe('BLUE');
    expect(kayle?.orbProfile).toBe('KAYLE_SCALING');
    expect(zaahen?.championId).toBe(904);

    // Filtered items: keeps 1102, 3053, 3158, 6697; excludes 1106 (dup pet), 3089 (AP), 667666 (Arena 6-digit)
    const itemIds = result.items.map((i) => i.id);
    expect(itemIds).toEqual([1102, 3053, 3158, 6697]);
    const hubris = result.items.find((i) => i.id === 6697);
    expect(hubris?.stats.ad).toBe(55);
    expect(hubris?.stats.lethality).toBe(18);
    expect(hubris?.from).toEqual([3134]);
    expect(hubris?.passiveDescription).toContain('15 (+ 2 per statue) bonus AD');

    // Kayn spells & item components extracted from championFull.json / item.json
    expect(result.kaynSpells).toHaveLength(4);
    expect(result.kaynSpells[0]?.slot).toBe('Q');
    expect(result.kaynSpells[0]?.cooldowns).toEqual([7, 6.5, 6, 5.5, 5]);
    expect(result.itemComponents.map((c) => c.id)).toEqual(
      expect.arrayContaining([1001, 1036, 3134])
    );

    // Runes
    expect(result.runes).toHaveLength(2);
    expect(result.runes.find((r) => r.id === 8010)?.isKeystone).toBe(true);
    expect(result.runes.find((r) => r.id === 9111)?.isKeystone).toBe(false);

    // Second call on same version uses disk cache without re-downloading data endpoints
    const fetchCountAfterFirstSync = dataFetchCount;
    const cachedResult = await syncPatchData({
      cacheRootDir: tempCacheDir,
      fetchImpl: fakeFetch,
    });
    expect(dataFetchCount).toBe(fetchCountAfterFirstSync);
    expect(cachedResult.champions).toHaveLength(result.champions.length);
  });

  it('degrades gracefully to PARTIAL_MERAKI_FALLBACK using last-valid-meraki when Meraki fails on a new patch', async () => {
    const mockPatch1 = buildCompleteMockPayloads('16.23.1');
    const mockPatch2 = buildCompleteMockPayloads('16.24.1');

    let currentVersion = '16.23.1';
    let merakiDown = false;

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      const activeMock = currentVersion === '16.23.1' ? mockPatch1 : mockPatch2;

      if (url.endsWith('/api/versions.json')) {
        return new Response(JSON.stringify([currentVersion]), { status: 200 });
      }
      if (url.includes('merakianalytics')) {
        if (merakiDown) {
          return new Response('Gateway Timeout', { status: 504 });
        }
        if (url.endsWith('/champions.json')) {
          return new Response(JSON.stringify(activeMock.merakiChampions), { status: 200 });
        }
        return new Response(JSON.stringify(activeMock.merakiItems), { status: 200 });
      }
      if (url.endsWith('/championFull.json')) {
        return new Response(JSON.stringify(activeMock.ddragonChampions), { status: 200 });
      }
      if (url.endsWith('/item.json')) {
        return new Response(JSON.stringify(activeMock.ddragonItems), { status: 200 });
      }
      if (url.endsWith('/runesReforged.json')) {
        return new Response(JSON.stringify(activeMock.ddragonRunes), { status: 200 });
      }
      if (url.endsWith('/champion-summary.json')) {
        return new Response(JSON.stringify(activeMock.cdragonSummary), { status: 200 });
      }
      if (url.endsWith('/perks.json')) {
        return new Response(JSON.stringify(activeMock.cdragonPerks), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    // Sync 16.23.1 cleanly -> populates last-valid-meraki
    const first = await syncPatchData({
      cacheRootDir: tempCacheDir,
      fetchImpl: fakeFetch,
    });
    expect(first.meta.dataFreshness).toBe('SYNCED');

    // New patch 16.24.1 arrives while Meraki CDN returns 504
    currentVersion = '16.24.1';
    merakiDown = true;

    const second = await syncPatchData({
      cacheRootDir: tempCacheDir,
      fetchImpl: fakeFetch,
    });

    expect(second.meta.patchVersion).toBe('16.24.1');
    expect(second.meta.dataFreshness).toBe('PARTIAL_MERAKI_FALLBACK');
    expect(second.meta.minimapUrl).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/map/map11.png'
    );
    // Still preserves Meraki roles/passives from last-valid-meraki snapshot!
    const wukong = second.champions.find((c) => c.key === 'MonkeyKing');
    expect(wukong?.roles).toEqual(['JUNGLE', 'TOP']);
    const hubris = second.items.find((i) => i.id === 6697);
    expect(hubris?.passiveDescription).toContain('15 (+ 2 per statue) bonus AD');
  });

  it('uses official Data Dragon es_AR names for items and runes while keeping en_US stats and canonical rune trees', async () => {
    const mock = buildCompleteMockPayloads('16.24.1');
    const esArItems = {
      type: 'item',
      version: '16.24.1',
      data: {
        '6697': { ...mock.ddragonItems.data['6697'], name: 'Arrogancia' },
      },
    };
    const esArRunes = mock.ddragonRunes.map((tree) => ({
      ...tree,
      name: 'Dominación',
      slots: tree.slots.map((slot, idx) => ({
        runes: slot.runes.map((r) => ({
          ...r,
          name: idx === 0 ? 'Cosecha Oscura' : r.name,
        })),
      })),
    }));

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/versions.json')) {
        return new Response(JSON.stringify(['16.24.1']), { status: 200 });
      }
      if (url.includes('/data/es_AR/item.json')) {
        return new Response(JSON.stringify(esArItems), { status: 200 });
      }
      if (url.includes('/data/es_AR/runesReforged.json')) {
        return new Response(JSON.stringify(esArRunes), { status: 200 });
      }
      if (url.endsWith('/championFull.json')) {
        return new Response(JSON.stringify(mock.ddragonChampions), { status: 200 });
      }
      if (url.endsWith('/item.json')) {
        return new Response(JSON.stringify(mock.ddragonItems), { status: 200 });
      }
      if (url.endsWith('/runesReforged.json')) {
        return new Response(JSON.stringify(mock.ddragonRunes), { status: 200 });
      }
      if (url.endsWith('/champion-summary.json')) {
        return new Response(JSON.stringify(mock.cdragonSummary), { status: 200 });
      }
      if (url.endsWith('/perks.json')) {
        return new Response(JSON.stringify(mock.cdragonPerks), { status: 200 });
      }
      if (url.includes('merakianalytics')) {
        if (url.endsWith('/champions.json')) {
          return new Response(JSON.stringify(mock.merakiChampions), { status: 200 });
        }
        return new Response(JSON.stringify(mock.merakiItems), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    const synced = await syncPatchData({
      cacheRootDir: tempCacheDir,
      fetchImpl: fakeFetch,
    });
    const hubris = synced.items.find((i) => i.id === 6697);
    expect(hubris?.name).toBe('Arrogancia');
    expect(hubris?.stats.lethality).toBeGreaterThan(0);
    const keystone = synced.runes.find((r) => r.isKeystone);
    expect(keystone?.name).toBe('Cosecha Oscura');
    expect(keystone?.tree).toBe('Precision');
  });
});
