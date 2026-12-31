import { NextResponse } from 'next/server';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { syncRiotOtpStats } from '@/lib/riotOtpSync';

export const dynamic = 'force-dynamic';

export async function POST() {
  const apiKey = getRuntimeSecret('RIOT_API_KEY');
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          'Falta configurar RIOT_API_KEY en .env.local. Copiá .env.example como .env.local en la raíz del proyecto y pegá tu Personal/Development API Key de Riot.',
      },
      { status: 400 }
    );
  }

  try {
    const stats = await syncRiotOtpStats({ apiKey });
    return NextResponse.json({ synced: true, stats }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo completar la sincronización con Riot Match-V5.',
      },
      { status: 502 }
    );
  }
}
