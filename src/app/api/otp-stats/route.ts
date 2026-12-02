import { NextResponse } from 'next/server';
import { getOtpStatsStatusSnapshot } from '@/lib/riotOtpSync';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const snapshot = await getOtpStatsStatusSnapshot();
    return NextResponse.json(snapshot, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        synced: false,
        patchVersion: 'unknown',
        hasRiotApiKey: Boolean(process.env.RIOT_API_KEY?.trim()),
        hasGeminiApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
        stats: null,
        error: err instanceof Error ? err.message : 'Error al leer otp-stats local.',
      },
      { status: 200 }
    );
  }
}
