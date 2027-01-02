import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  WARMUP_REFERENCE_TIERS,
  WARMUP_TIER_DISCLAIMER,
} from '@/engine/warmupCoachEngine';
import {
  readWarmupStats,
  recordWarmupSession,
  updateWarmupSettings,
  WarmupKeybindsSchema,
  WarmupSessionSummarySchema,
} from '@/lib/warmupStore';

export const dynamic = 'force-dynamic';

const WarmupPostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('record_session'),
    summary: WarmupSessionSummarySchema,
  }),
  z.object({
    action: z.literal('update_settings'),
    soundEnabled: z.boolean().optional(),
    ghostEnabled: z.boolean().optional(),
    keybinds: WarmupKeybindsSchema.partial().optional(),
  }),
]);

export async function GET() {
  const stats = await readWarmupStats();
  return NextResponse.json({
    stats,
    referenceTiers: WARMUP_REFERENCE_TIERS,
    tierDisclaimer: WARMUP_TIER_DISCLAIMER,
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = WarmupPostSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos de calentamiento inválidos.' },
      { status: 400 }
    );
  }

  if (parsed.data.action === 'update_settings') {
    const stats = await updateWarmupSettings({
      soundEnabled: parsed.data.soundEnabled,
      ghostEnabled: parsed.data.ghostEnabled,
      keybinds: parsed.data.keybinds,
    });
    return NextResponse.json({
      stats,
      referenceTiers: WARMUP_REFERENCE_TIERS,
      tierDisclaimer: WARMUP_TIER_DISCLAIMER,
    });
  }

  const { stats, feedback } = await recordWarmupSession(parsed.data.summary);
  return NextResponse.json({
    stats,
    feedback,
    referenceTiers: WARMUP_REFERENCE_TIERS,
    tierDisclaimer: WARMUP_TIER_DISCLAIMER,
  });
}
