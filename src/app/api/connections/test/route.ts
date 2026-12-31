import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  testGeminiApiConnection,
  testRiotApiConnection,
} from '@/lib/connectionVerifier';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import {
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const TestBodySchema = z.object({
  provider: z.enum(['riot', 'gemini']),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = TestBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Proveedor inválido.' }, { status: 400 });
  }

  if (parsed.data.provider === 'riot') {
    const settings = await readPersonalCoachSettings();
    const apiKey = getRuntimeSecret('RIOT_API_KEY');
    const result = await testRiotApiConnection({
      apiKey,
      riotKeyType: settings.riotKeyType,
      gameName: settings.riotIdGameName,
      tagLine: settings.riotIdTagLine,
      region: settings.riotRegion,
      platform: settings.riotPlatform,
    });
    if (result.ok && result.accountLabel) {
      const [gn, tl] = result.accountLabel.split('#');
      if (gn && tl) {
        await writePersonalCoachSettings({
          resolvedRiotAccount: {
            gameName: gn,
            tagLine: tl,
            region: settings.riotRegion,
            puuidResolvedAt: new Date().toISOString(),
          },
        });
      }
    }
    return NextResponse.json(result);
  }

  const geminiKey = getRuntimeSecret('GEMINI_API_KEY');
  const result = await testGeminiApiConnection({ apiKey: geminiKey });
  return NextResponse.json(result);
}
