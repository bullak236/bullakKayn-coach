import { describe, expect, it } from 'vitest';
import { buildOrderedPlanAndRunes } from '@/engine/buildEngine';
import { evaluatePatchGuardian } from '@/engine/patchGuardian';
import { analyzePurpleOtpMode } from '@/engine/purpleOtpEngine';
import {
  buildJackOfAllTradesTimeline,
  buildRunePlaybookSummary,
  interpolatePlaybookText,
} from '@/engine/runePlaybookEngine';
import { loadRunePlaybooks } from '@/lib/runePlaybooks';
import { champIdByKey, getRealEngineContext } from './testFixtures';

describe('runePlaybookEngine & patchGuardian', () => {
  it('interpolates {{key}} placeholders and forbids hardcoded numeric values inside playbook text templates', async () => {
    const file = await loadRunePlaybooks();

    for (const entry of file.entries) {
      const fields = [
        entry.whyThisRune,
        entry.howItActivates,
        entry.howToExploit,
        entry.commonMistakes,
      ];
      for (const text of fields) {
        const strippedPlaceholders = text.replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '');
        expect(
          strippedPlaceholders,
          `Hardcoded digit found in playbook ${entry.id}: "${text}"`
        ).not.toMatch(/\d/);
      }

      const rendered = interpolatePlaybookText(entry.howItActivates, entry.numbers);
      expect(rendered).not.toMatch(/\{\{[^}]+\}\}/);
    }
  });

  it('guarantees playbook coverage for EVERY rune, keystone and shard recommended across AUTO and PURPLE_OTP', async () => {
    const [ctx, playbooks] = await Promise.all([
      getRealEngineContext(),
      loadRunePlaybooks(),
    ]);

    const drafts = [
      // BLUE
      {
        mapSide: 'BLUE_SIDE' as const,
        enemies: ['Darius', 'LeeSin', 'Orianna', 'Jinx', 'Lulu'],
      },
      // RED (with Resolve secondary: heavy CC + AP)
      {
        mapSide: 'BLUE_SIDE' as const,
        enemies: ['Ornn', 'Amumu', 'Malzahar', 'Kaisa', 'Nautilus'],
      },
      // RED (without Resolve)
      {
        mapSide: 'BLUE_SIDE' as const,
        enemies: ['Darius', 'JarvanIV', 'Yasuo', 'Jinx', 'Braum'],
      },
      // PURPLE
      {
        mapSide: 'RED_SIDE' as const,
        enemies: ['Sett', 'Viego', 'Yone', 'Ezreal', 'Karma'],
      },
    ];

    for (const form of ['BLUE', 'RED', 'PURPLE'] as const) {
      for (const d of drafts) {
        const enemies = d.enemies.map((k, idx) => ({
          championId: champIdByKey(ctx, k),
          key: k,
          name: k,
          iconUrl: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/Kayn.png',
          attackRange: 175,
          role: (['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const)[idx]!,
          roleLockedByUser: false,
          orbProfile: 'RED' as const,
          tags: ctx.championTags[k]!,
        }));
        const { runes } = buildOrderedPlanAndRunes(form, enemies, [], ctx);
        const summary = buildRunePlaybookSummary(runes, playbooks, ctx.patchVersion, []);
        expect(summary.missingIds).toEqual([]);
        expect(summary.entries.length).toBeGreaterThanOrEqual(7);
      }
    }

    const otp = analyzePurpleOtpMode(
      { mapSide: 'BLUE_SIDE', analysisMode: 'PURPLE_OTP', enemies: [] },
      ctx
    );
    const otpSummary = buildRunePlaybookSummary(
      otp.runes,
      playbooks,
      ctx.patchVersion,
      []
    );
    expect(otpSummary.missingIds).toEqual([]);
    // 8021, 8321, 8316 have verifiedPatch 26.x vs current 16.24.1 -> marked unverified if mismatch
    const fleet = otpSummary.entries.find((e) => e.id === '8021');
    expect(fleet?.isUnverifiedForPatch).toBe(true);
  });

  it('computes dynamic Jack of All Trades timeline purchase-by-purchase, skips shards/duplicates, respects Magical Footwear, and never promises 10 if build falls short', async () => {
    const ctx = await getRealEngineContext();
    const itemsById = new Map(ctx.items.map((i) => [i.id, i]));

    const otp = analyzePurpleOtpMode(
      {
        mapSide: 'BLUE_SIDE',
        analysisMode: 'PURPLE_OTP',
        enemies: [
          { championId: champIdByKey(ctx, 'Aatrox') },
          { championId: champIdByKey(ctx, 'Viego') },
          { championId: champIdByKey(ctx, 'Syndra') },
          { championId: champIdByKey(ctx, 'Kaisa') },
          { championId: champIdByKey(ctx, 'Lulu') },
        ],
      },
      ctx
    );

    const timeline = buildJackOfAllTradesTimeline(otp.orderedBuild, otp.runes, itemsById);
    expect(timeline.steps.length).toBeGreaterThanOrEqual(6);
    expect(timeline.maxUniqueStats).toBeGreaterThanOrEqual(5);
    expect(timeline.reached5AtSlot).not.toBeNull();
    // If maxUniqueStats < 10, reached10AtSlot MUST be null (never over-promise!)
    if (timeline.maxUniqueStats < 10) {
      expect(timeline.reached10AtSlot).toBeNull();
      expect(timeline.honestyNote).toContain('no llega');
    } else {
      expect(timeline.reached10AtSlot).not.toBeNull();
    }

    // With Magical Footwear equipped, boots slot is deferred in purchase timeline
    const runesWithMagicalBoots = {
      ...otp.runes,
      secondaryPerks: [
        ctx.runes.find((r) => r.id === 8304)!,
        ctx.runes.find((r) => r.id === 8316)!,
      ] as [typeof otp.runes.secondaryPerks[0], typeof otp.runes.secondaryPerks[1]],
    };
    const delayed = buildJackOfAllTradesTimeline(
      otp.orderedBuild,
      runesWithMagicalBoots,
      itemsById
    );
    expect(delayed.magicalFootwearDeferred).toBe(true);
    const bootsIdx = delayed.steps.findIndex((s) => s.slotKey === 'boots');
    const secondCoreIdx = delayed.steps.findIndex((s) => s.slotKey === 'secondCore');
    expect(bootsIdx).toBeGreaterThan(secondCoreIdx);
  });

  it('flags outdated playbooks, clear guides and benchmarks in Patch Guardian', async () => {
    const playbooks = await loadRunePlaybooks();
    const report = evaluatePatchGuardian({
      currentPatch: '27.1.1',
      playbooks,
      clearGuideSeason: 'Temporada 26',
      clearGuideVerifiedPatch: '16.24.1',
      benchmarksVerifiedPatch: '16.24.1',
    });

    expect(report.needsReview).toBe(true);
    expect(report.unverifiedPlaybooks.length).toBe(playbooks.entries.length);
    expect(report.timersNeedReview).toBe(true);
    expect(report.benchmarksNeedReview).toBe(true);
  });
});
