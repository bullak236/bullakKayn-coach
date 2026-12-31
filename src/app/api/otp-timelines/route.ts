import { NextResponse } from 'next/server';
import { compareAgainstOtps } from '@/engine/otpComparisonEngine';
import type { KaynForm, MapSide } from '@/engine/types';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import {
  readCachedOtpTimelines,
  syncOtpTimelines,
} from '@/lib/otpTimelineSync';
import { syncPatchData } from '@/lib/patchSync';
import {
  listPersonalMatches,
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';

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

  const [patch, myMatches, settings] = await Promise.all([
    syncPatchData().catch(() => null),
    listPersonalMatches(),
    readPersonalCoachSettings(),
  ]);
  const patchVersion = patch?.meta.patchVersion ?? 'unknown';
  const cached = await readCachedOtpTimelines(patchVersion);
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const champNames = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );

  const soloqMatches = myMatches.filter((m) => m.queueBucket === 'SOLOQ');
  const comparison = compareAgainstOtps({
    myMatches: soloqMatches,
    otpMatches: cached?.matches ?? [],
    completedItemIds,
    filters: { style, enemyJunglerId, patch: patchFilter, mapSide },
  });

  const availableEnemyJunglers = comparison.availableEnemyJunglerIds.map((id) => ({
    id,
    name: champNames.get(id) ?? `Campeón ${id}`,
  }));

  return NextResponse.json({
    synced: cached !== null,
    syncedAt: cached?.syncedAt ?? null,
    patchVersion,
    poolSize: settings.otpTimelinePoolSize,
    distinctOtpsCount: comparison.distinctOtpsCount,
    totalCachedOtpMatches: cached?.matches.length ?? 0,
    hasRiotApiKey: Boolean(getRuntimeSecret('RIOT_API_KEY')),
    availableEnemyJunglers,
    availablePatches: comparison.availablePatches,
    comparison,
  });
}

export async function POST(request: Request) {
  const apiKey = getRuntimeSecret('RIOT_API_KEY');
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Falta RIOT_API_KEY en Conexiones.' },
      { status: 400 }
    );
  }

  let requestedPoolSize: number | undefined;
  try {
    const body = (await request.json()) as { poolSize?: unknown };
    if (
      typeof body?.poolSize === 'number' &&
      Number.isInteger(body.poolSize) &&
      body.poolSize >= 2 &&
      body.poolSize <= 18
    ) {
      requestedPoolSize = body.poolSize;
      await writePersonalCoachSettings({ otpTimelinePoolSize: body.poolSize });
    }
  } catch {
    // Empty body is valid
  }

  const settings = await readPersonalCoachSettings();
  const patch = await syncPatchData();
  const itemsById = new Map(patch.items.map((i) => [i.id, i]));
  const result = await syncOtpTimelines({
    apiKey,
    patchVersion: patch.meta.patchVersion,
    poolSize: requestedPoolSize ?? settings.otpTimelinePoolSize,
    itemsById,
  });

  return NextResponse.json({
    synced: true,
    syncedAt: result.syncedAt,
    patchVersion: result.patchVersion,
    poolSize: result.poolSize ?? settings.otpTimelinePoolSize,
    distinctOtpsCount: result.distinctOtpsCount ?? 0,
    totalCachedOtpMatches: result.matches.length,
  });
}
