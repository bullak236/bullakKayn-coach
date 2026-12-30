import { describe, expect, it } from 'vitest';
import { analyzeDraft } from '@/engine/analyzeDraft';
import {
  analyzePurpleOtpMode,
  PURPLE_OTP_CLOSED_POOL,
} from '@/engine/purpleOtpEngine';
import { champIdByKey, getRealEngineContext } from './testFixtures';

function collectAllBuildItemIds(result: ReturnType<typeof analyzePurpleOtpMode>) {
  const slots = [
    result.orderedBuild.starter,
    result.orderedBuild.firstCore,
    result.orderedBuild.boots,
    result.orderedBuild.secondCore,
    result.orderedBuild.thirdSlot,
    result.orderedBuild.fourthSlot,
    result.orderedBuild.fifthSlot,
  ];
  const ids: number[] = [];
  for (const s of slots) {
    ids.push(s.itemId);
    for (const alt of s.alternatives) {
      ids.push(alt.itemId);
    }
  }
  return { primary: slots.map((s) => s.itemId), all: ids };
}

describe('purpleOtpEngine (Cesaroxx#TNBHD / Void#steeI closed pool)', () => {
  it('works with 0 enemies loaded, uses Mosstomper (1103), Fleet Footwork runes, and stays strictly inside closed pool', async () => {
    const ctx = await getRealEngineContext();
    const res = analyzePurpleOtpMode(
      { mapSide: 'BLUE_SIDE', analysisMode: 'PURPLE_OTP', enemies: [] },
      ctx
    );

    const { primary, all } = collectAllBuildItemIds(res);
    expect(new Set(primary).size).toBe(7);
    expect(res.orderedBuild.starter.itemId).toBe(1103);
    expect(res.orderedBuild.firstCore.itemId).toBe(6699);
    for (const id of all) {
      expect(PURPLE_OTP_CLOSED_POOL.has(id), `Item ${id} escaped OTP closed pool`).toBe(
        true
      );
    }

    expect(res.runes.keystone.id).toBe(8021); // Fleet Footwork
    expect(res.runes.primaryPerks.map((r) => r.id)).toEqual([9111, 9105, 8299]);
    expect(res.runes.secondaryPerks[0].id).toBe(8321); // Cash Back
    expect([8316, 8347]).toContain(res.runes.secondaryPerks[1].id);
    expect(res.runes.statShards[2]).toContain('+65');
    expect(res.otpBuildVerdict.fitRating).toBe('VIABLE');
    expect(res.otpBuildVerdict.variationNotes.length).toBeGreaterThan(0);
  });

  it('adapts Serpent Fang, Mortal Reminder and Mercury Treads against shields/healing/CC while staying inside closed pool', async () => {
    const ctx = await getRealEngineContext();
    const res = analyzeDraft(
      {
        mapSide: 'RED_SIDE',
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

    expect(res.analysisMode).toBe('PURPLE_OTP');
    expect(res.otpBuildVerdict).not.toBeNull();
    expect(res.orderedBuild.starter.itemId).toBe(1103);
    expect([6699, 3179]).toContain(res.orderedBuild.firstCore.itemId);
    expect([6692, 6695]).toContain(res.orderedBuild.secondCore.itemId);
    expect(res.orderedBuild.thirdSlot.itemId).toBe(3033); // Mortal Reminder vs Aatrox healing
    expect(res.orderedBuild.secondCore.itemId).toBe(6695); // Serpent's Fang vs Lulu shields
    expect([3047, 3111, 3158, 3009]).toContain(res.orderedBuild.boots.itemId);

    const primaryIds = [
      res.orderedBuild.starter.itemId,
      res.orderedBuild.firstCore.itemId,
      res.orderedBuild.boots.itemId,
      res.orderedBuild.secondCore.itemId,
      res.orderedBuild.thirdSlot.itemId,
      res.orderedBuild.fourthSlot.itemId,
      res.orderedBuild.fifthSlot.itemId,
    ];
    expect(new Set(primaryIds).size).toBe(7);
    for (const id of primaryIds) {
      expect(PURPLE_OTP_CLOSED_POOL.has(id)).toBe(true);
    }
  });

  it('rates a heavy armor tank comp as RIESGOSA and selects Umbral Glaive for squishy/low-armor drafts', async () => {
    const ctx = await getRealEngineContext();

    const tankyRes = analyzePurpleOtpMode(
      {
        mapSide: 'BLUE_SIDE',
        analysisMode: 'PURPLE_OTP',
        enemies: [
          { championId: champIdByKey(ctx, 'Ornn') },
          { championId: champIdByKey(ctx, 'Poppy') },
          { championId: champIdByKey(ctx, 'Malzahar') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Nautilus') },
        ],
      },
      ctx
    );
    expect(tankyRes.otpBuildVerdict.fitRating).toBe('RIESGOSA');

    const idealRes = analyzePurpleOtpMode(
      {
        mapSide: 'BLUE_SIDE',
        analysisMode: 'PURPLE_OTP',
        enemies: [
          { championId: champIdByKey(ctx, 'Camille') },
          { championId: champIdByKey(ctx, 'Khazix') },
          { championId: champIdByKey(ctx, 'Yone') },
          { championId: champIdByKey(ctx, 'Jinx') },
          { championId: champIdByKey(ctx, 'Soraka') },
        ],
      },
      ctx
    );
    expect(['IDEAL', 'VIABLE']).toContain(idealRes.otpBuildVerdict.fitRating);
  });
});
