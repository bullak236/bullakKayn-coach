import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolvePersonalPuuid } from '@/lib/connectionVerifier';
import { defaultLcuAdapter } from '@/lib/lcuAdapter';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { syncPatchData } from '@/lib/patchSync';
import { ensureAutoCaptureInitialized } from '@/lib/personalAutoCapture';
import {
  listPersonalMatches,
  readPersonalCoachSettings,
  saveRawAndUpsertMatches,
} from '@/lib/personalCoachStore';
import {
  fetchPersonalMatchesFromLcu,
  fetchPersonalMatchesFromRiotApi,
} from '@/lib/personalMatchIngest';
import { captureRankSnapshot } from '@/lib/rankTracker';

export const dynamic = 'force-dynamic';

const SyncBodySchema = z.object({
  sources: z.array(z.enum(['LCU', 'RIOT_API'])).optional(),
  gameName: z.string().optional(),
  tagLine: z.string().optional(),
  maxScanMatches: z.number().int().min(10).max(200).optional(),
});

export async function GET() {
  void ensureAutoCaptureInitialized().catch(() => undefined);
  const [matches, settings] = await Promise.all([
    listPersonalMatches(),
    readPersonalCoachSettings(),
  ]);
  return NextResponse.json({
    matches,
    total: matches.length,
    autoCaptureEnabled: settings.autoCaptureEnabled,
    hasRiotApiKey: Boolean(getRuntimeSecret('RIOT_API_KEY')),
    hasGeminiApiKey: Boolean(getRuntimeSecret('GEMINI_API_KEY')),
  });
}

export async function POST(request: Request) {
  let rawBody: unknown = {};
  try {
    const text = await request.text();
    rawBody = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = SyncBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parámetros de sincronización inválidos.' },
      { status: 400 }
    );
  }

  const requestedSources = parsed.data.sources ?? ['LCU', 'RIOT_API'];
  const warnings: string[] = [];
  const allRecords = [];

  const [patch, settings] = await Promise.all([
    syncPatchData().catch(() => null),
    readPersonalCoachSettings(),
  ]);
  const itemsById = patch
    ? new Map(patch.items.map((it) => [it.id, it]))
    : undefined;

  if (requestedSources.includes('LCU')) {
    const lcuResult = await fetchPersonalMatchesFromLcu({
      adapter: defaultLcuAdapter,
      itemsById,
    });
    allRecords.push(...lcuResult.records);
    if (lcuResult.warning) warnings.push(lcuResult.warning);
  }

  if (requestedSources.includes('RIOT_API')) {
    const apiKey = getRuntimeSecret('RIOT_API_KEY');
    const gameName = (parsed.data.gameName ?? settings.riotIdGameName).trim();
    const tagLine = (parsed.data.tagLine ?? settings.riotIdTagLine).trim();
    if (apiKey && gameName && tagLine) {
      const riotResult = await fetchPersonalMatchesFromRiotApi({
        apiKey,
        gameName,
        tagLine,
        region: settings.riotRegion,
        maxKaynMatches: 50,
        maxScanMatches: parsed.data.maxScanMatches ?? settings.maxRiotScanMatches,
        itemsById,
      });
      allRecords.push(...riotResult.records);
      if (riotResult.warning) warnings.push(riotResult.warning);
    } else if (!apiKey && requestedSources.length === 1) {
      warnings.push(
        'Falta configurar RIOT_API_KEY en .env.local. Seguimos usando solo LCU.'
      );
    } else if (apiKey && (!gameName || !tagLine)) {
      warnings.push(
        'Completá tu Riot ID (Nombre#TAG) en ajustes para consultar match-v5.'
      );
    }
  }

  const summary = await saveRawAndUpsertMatches(allRecords);
  const matches = await listPersonalMatches();

  // Best-effort rank/LP snapshot whenever Riot API is configured
  const rankKey = getRuntimeSecret('RIOT_API_KEY');
  const rankGameName = (parsed.data.gameName ?? settings.riotIdGameName).trim();
  const rankTagLine = (parsed.data.tagLine ?? settings.riotIdTagLine).trim();
  if (rankKey && rankGameName && rankTagLine && requestedSources.includes('RIOT_API')) {
    const resolved = await resolvePersonalPuuid({
      apiKey: rankKey,
      gameName: rankGameName,
      tagLine: rankTagLine,
      region: settings.riotRegion,
    }).catch(() => ({ puuid: null, warning: null }));
    if (resolved.puuid) {
      await captureRankSnapshot({
        apiKey: rankKey,
        puuid: resolved.puuid,
        platform: settings.riotPlatform,
        afterMatchKey: matches[0]?.matchKey ?? null,
      }).catch(() => undefined);
    }
  }

  return NextResponse.json({
    ...summary,
    warnings,
    matches,
  });
}
