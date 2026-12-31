import { NextResponse } from 'next/server';
import { compareAgainstOtps } from '@/engine/otpComparisonEngine';
import type { KaynForm, MapSide } from '@/engine/types';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import {
  readCachedOtpTimelines,
  syncOtpTimelines,
} from '@/lib/otpTimelineSync';
import { syncPatchData } from '@/lib/patchSync';
import { listPersonalMatches } from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawStyle = (url.searchParams.get('style') ?? 'ALL').toUpperCase();
  const style: KaynForm | 'ALL' =
    rawStyle === 'BLUE' || rawStyle === 'RED' || rawStyle === 'PURPLE'
      ? rawStyle
      : 'ALL';
  const rawSide = (url.searchParams.get('mapSide') ?? 'ALL').toUpperCase();
  const mapSide: MapSide | 'ALL' =
    rawSide === 'BLUE_SIDE' || rawSide === 'RED_SIDE' ? rawSide : 'ALL';
  const patchFilter = url.searchParams.get('patch')?.trim() || null;
  const rawJg = url.searchParams.get('enemyJunglerId');
  const enemyJunglerId =
    rawJg && Number.isInteger(Number(rawJg)) && Number(rawJg) > 0
      ? Number(rawJg)
      : null;

  const [patch, myMatches] = await Promise.all([
    syncPatchData().catch(() => null),
    listPersonalMatches(),
  ]);
  const patchVersion = patch?.meta.patchVersion ?? 'unknown';
  const cached = await readCachedOtpTimelines(patchVersion);
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );

  const soloqMatches = myMatches.filter((m) => m.queueBucket === 'SOLOQ');
  const comparison = compareAgainstOtps({
    myMatches: soloqMatches,
    otpMatches: cached?.matches ?? [],
    completedItemIds,
    filters: { style, enemyJunglerId, patch: patchFilter, mapSide },
  });

  return NextResponse.json({
    synced: cached !== null,
    syncedAt: cached?.syncedAt ?? null,
    patchVersion,
    totalCachedOtpMatches: cached?.matches.length ?? 0,
    hasRiotApiKey: Boolean(getRuntimeSecret('RIOT_API_KEY')),
    comparison,
  });
}

export async function POST() {
  const apiKey = getRuntimeSecret('RIOT_API_KEY');
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Falta RIOT_API_KEY en Conexiones.' },
      { status: 400 }
    );
  }
  const patch = await syncPatchData();
  const itemsById = new Map(patch.items.map((i) => [i.id, i]));
  const result = await syncOtpTimelines({
    apiKey,
    patchVersion: patch.meta.patchVersion,
    itemsById,
  });

  return NextResponse.json({
    synced: true,
    syncedAt: result.syncedAt,
    patchVersion: result.patchVersion,
    totalCachedOtpMatches: result.matches.length,
  });
}
