import { NextResponse } from 'next/server';
import { resolvePersonalPuuid } from '@/lib/connectionVerifier';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { readPersonalCoachSettings } from '@/lib/personalCoachStore';
import { captureRankSnapshot, readRankSnapshots } from '@/lib/rankTracker';

export const dynamic = 'force-dynamic';

export async function GET() {
  const snapshots = await readRankSnapshots();
  return NextResponse.json({
    snapshots,
    soloq: snapshots.filter((s) => s.queueType === 'RANKED_SOLO_5x5'),
    flex: snapshots.filter((s) => s.queueType === 'RANKED_FLEX_SR'),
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

  const settings = await readPersonalCoachSettings();
  if (!settings.riotIdGameName || !settings.riotIdTagLine) {
    return NextResponse.json(
      { error: 'Completá tu Riot ID en Conexiones.' },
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
      { error: warning ?? 'No se pudo resolver tu cuenta.' },
      { status: 400 }
    );
  }

  const result = await captureRankSnapshot({
    apiKey,
    puuid,
    platform: settings.riotPlatform,
  });

  return NextResponse.json({
    added: result.added,
    warning: result.warning,
    snapshots: result.snapshots,
    soloq: result.snapshots.filter((s) => s.queueType === 'RANKED_SOLO_5x5'),
    flex: result.snapshots.filter((s) => s.queueType === 'RANKED_FLEX_SR'),
  });
}
