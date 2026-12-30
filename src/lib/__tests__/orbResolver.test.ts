import { describe, expect, it } from 'vitest';
import {
  extractItemStatsFromDDragon,
  resolveOrbProfile,
  stripMarkupToPlainText,
} from '@/lib/orbResolver';

describe('resolveOrbProfile', () => {
  it.each([
    { key: 'Lillia', attackRange: 325, expected: 'RED' },
    { key: 'Rakan', attackRange: 300, expected: 'RED' },
    { key: 'Nilah', attackRange: 225, expected: 'RED' },
    { key: 'Urgot', attackRange: 350, expected: 'BLUE' },
    { key: 'Thresh', attackRange: 450, expected: 'BLUE' },
    { key: 'Jayce', attackRange: 125, expected: 'TRANSFORMER' },
    { key: 'Nidalee', attackRange: 525, expected: 'TRANSFORMER' },
    { key: 'Elise', attackRange: 550, expected: 'TRANSFORMER' },
    { key: 'Gnar', attackRange: 175, expected: 'TRANSFORMER' },
    { key: 'Kayle', attackRange: 175, expected: 'KAYLE_SCALING' },
    { key: 'Darius', attackRange: 175, expected: 'RED' },
    { key: 'Jinx', attackRange: 525, expected: 'BLUE' },
  ] as const)(
    'resolves $key (attackRange=$attackRange) to $expected',
    ({ key, attackRange, expected }) => {
      expect(resolveOrbProfile({ key, attackRange })).toBe(expected);
    }
  );

  it('respects explicit override when passed', () => {
    expect(
      resolveOrbProfile({
        key: 'CustomChamp',
        attackRange: 500,
        override: 'TRANSFORMER',
      })
    ).toBe('TRANSFORMER');
  });
});

describe('extractItemStatsFromDDragon and markup cleaning', () => {
  it('parses lethality, armorPenPercent, and abilityHaste from DDragon <stats> markup accurately', () => {
    const hubrisDescription =
      '<mainText><stats><attention>55</attention> Attack Damage<br><attention>18</attention> Lethality<br><attention>10</attention> Ability Haste</stats><br><br><passive>Eminence</passive><br>Gain bonus AD.</mainText>';

    const hubrisStats = extractItemStatsFromDDragon(hubrisDescription, {
      FlatPhysicalDamageMod: 55,
    });
    expect(hubrisStats).toEqual({
      ad: 55,
      lethality: 18,
      armorPenPercent: 0,
      hp: 0,
      abilityHaste: 10,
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
    });

    const seryldaDescription =
      '<mainText><stats><attention>45</attention> Attack Damage<br><attention>35%</attention> Armor Penetration<br><attention>15</attention> Ability Haste</stats><br><br><passive>Bitter Cold</passive><br>Damaging Abilities <status>Slow</status> enemies below 50% Health by 30% for 1 second.</mainText>';

    const seryldaStats = extractItemStatsFromDDragon(seryldaDescription, {
      FlatPhysicalDamageMod: 45,
    });
    expect(seryldaStats.ad).toBe(45);
    expect(seryldaStats.armorPenPercent).toBe(35);
    expect(seryldaStats.abilityHaste).toBe(15);
  });

  it('strips DDragon HTML and Meraki Wiki templates cleanly from passive descriptions', () => {
    const rawHtml =
      '<mainText><stats><attention>45</attention> Attack Damage</stats><br><br><passive>Bitter Cold</passive><br>Damaging Abilities <status>Slow</status> enemies below 50% Health by 30% for 1 second.</mainText>';
    const cleaned = stripMarkupToPlainText(rawHtml);
    expect(cleaned).toContain('Bitter Cold');
    expect(cleaned).toContain('Slow enemies below 50% Health by 30% for 1 second.');
    expect(cleaned).not.toContain('<');

    const nestedWiki =
      'Your next [[champion ability|ability]] deals {{as|{{rd|30|15}} bonus [[true damage]]}}.';
    const cleanedWiki = stripMarkupToPlainText(nestedWiki);
    expect(cleanedWiki).toBe(
      'Your next ability deals 30/15 bonus true damage.'
    );
    expect(cleanedWiki).not.toMatch(/[\[\]{}]/);
  });
});
