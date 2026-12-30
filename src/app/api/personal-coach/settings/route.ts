import { NextResponse } from 'next/server';
import { z } from 'zod';
import { applyAutoCaptureServerMode } from '@/lib/personalAutoCapture';
import {
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const UpdateSettingsSchema = z.object({
  autoCaptureEnabled: z.boolean().optional(),
  tiltAlertEnabled: z.boolean().optional(),
  tiltLossStreakThreshold: z.number().int().min(2).max(10).optional(),
  riotIdGameName: z.string().max(64).optional(),
  riotIdTagLine: z.string().max(16).optional(),
  riotPlatform: z.string().max(8).optional(),
  riotRegion: z.enum(['americas', 'europe', 'asia']).optional(),
  maxRiotScanMatches: z.number().int().min(10).max(200).optional(),
});

export async function GET() {
  const settings = await readPersonalCoachSettings();
  return NextResponse.json({ settings });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Configuración inválida.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const updated = await writePersonalCoachSettings(parsed.data);
  if (parsed.data.autoCaptureEnabled !== undefined) {
    applyAutoCaptureServerMode(updated.autoCaptureEnabled);
  }
  return NextResponse.json({ settings: updated });
}
