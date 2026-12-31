import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolvePersonalPuuid } from '@/lib/connectionVerifier';
import {
  getImportRuntimeState,
  readImportJobState,
  requestPauseHistoricalImport,
  startHistoricalImportInBackground,
} from '@/lib/historicalImportJob';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { syncPatchData } from '@/lib/patchSync';
import { readPersonalCoachSettings } from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const StartBodySchema = z.object({
  reset: z.boolean().optional(),
  maxScanTotal: z.number().int().min(1).max(2000).optional(),
});

export async function GET() {
  const state = await readImportJobState();
  const runtime = getImportRuntimeState();
  return NextResponse.json({
    ...state,
    isRunningInMemory: runtime.running,
  });
}

export async function POST(request: Request) {
  let rawBody: unknown = {};
  try {
    const txt = await request.text();
    rawBody = txt ? JSON.parse(txt) : {};
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = StartBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Parámetros inválidos.' }, { status: 400 });
  }

  const apiKey = getRuntimeSecret('RIOT_API_KEY');
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Falta RIOT_API_KEY. Cargala en la pestaña Conexiones.' },
      { status: 400 }
    );
  }

  const settings = await readPersonalCoachSettings();
  if (!settings.riotIdGameName || !settings.riotIdTagLine) {
    return NextResponse.json(
      { error: 'Completá tu Riot ID (Nombre#TAG) en la pestaña Conexiones.' },
      { status: 400 }
    );
  }

  const { puuid, warning } = await resolvePersonalPuuid({
    apiKey,
    gameName: settings.riotIdGameName,
    tagLine: settings.riotIdTagLine,
    region: settings.riotRegion,
  });
  if (!puuid) {
    return NextResponse.json(
      { error: warning ?? 'No se pudo resolver tu PUUID en account-v1.' },
      { status: 400 }
    );
  }

  const patch = await syncPatchData().catch(() => null);
  const itemsById = patch
    ? new Map(patch.items.map((it) => [it.id, it]))
    : undefined;

  const { started } = startHistoricalImportInBackground({
    apiKey,
    puuid,
    region: settings.riotRegion,
    reset: parsed.data.reset,
    maxScanTotal: parsed.data.maxScanTotal,
    itemsById,
  });

  const current = await readImportJobState();
  return NextResponse.json({
    started,
    state: current,
  });
}

export async function DELETE() {
  requestPauseHistoricalImport();
  const state = await readImportJobState();
  return NextResponse.json({ pausing: true, state });
}
