import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleRiotKeyChanged } from '@/lib/connectionVerifier';
import { resolveEnvLocalPath } from '@/lib/dataDir';
import {
  computeDevKeyExpiryStatus,
  deleteLocalEnvSecret,
  detectGeminiKeyFormat,
  getRuntimeSecret,
  hashSecretFingerprint,
  setLocalEnvSecret,
} from '@/lib/localEnvStore';
import {
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const SaveConnectionsSchema = z.object({
  riotApiKey: z.string().max(256).optional(),
  riotKeyType: z.enum(['PERSONAL', 'DEVELOPMENT']).optional(),
  riotIdGameName: z.string().max(64).optional(),
  riotIdTagLine: z.string().max(16).optional(),
  riotPlatform: z.string().max(10).optional(),
  riotRegion: z.enum(['americas', 'europe', 'asia']).optional(),
  geminiApiKey: z.string().max(512).optional(),
});

async function buildSafeStatus() {
  const settings = await readPersonalCoachSettings();
  const riotKey = getRuntimeSecret('RIOT_API_KEY');
  const geminiKey = getRuntimeSecret('GEMINI_API_KEY');

  return {
    envLocalPath: resolveEnvLocalPath(),
    riot: {
      configured: Boolean(riotKey),
      keyType: settings.riotKeyType,
      fingerprint: settings.riotKeyFingerprint,
      savedAt: settings.riotKeySavedAt,
      expiryStatus: computeDevKeyExpiryStatus(
        settings.riotKeyType,
        settings.riotKeySavedAt
      ),
      gameName: settings.riotIdGameName,
      tagLine: settings.riotIdTagLine,
      platform: settings.riotPlatform,
      region: settings.riotRegion,
      resolvedAccount: settings.resolvedRiotAccount,
    },
    gemini: {
      configured: Boolean(geminiKey),
      keyFormat: geminiKey ? detectGeminiKeyFormat(geminiKey) : null,
      fingerprint: geminiKey ? hashSecretFingerprint(geminiKey) : null,
    },
  };
}

export async function GET() {
  return NextResponse.json(await buildSafeStatus());
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = SaveConnectionsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos de conexión inválidos.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const prevSettings = await readPersonalCoachSettings();
  const settingsUpdate: Record<string, unknown> = {};

  if (parsed.data.riotKeyType !== undefined) {
    settingsUpdate.riotKeyType = parsed.data.riotKeyType;
  }
  if (parsed.data.riotIdGameName !== undefined) {
    settingsUpdate.riotIdGameName = parsed.data.riotIdGameName.trim();
  }
  if (parsed.data.riotIdTagLine !== undefined) {
    settingsUpdate.riotIdTagLine = parsed.data.riotIdTagLine.trim();
  }
  if (parsed.data.riotPlatform !== undefined) {
    settingsUpdate.riotPlatform = parsed.data.riotPlatform.trim().toLowerCase();
  }
  if (parsed.data.riotRegion !== undefined) {
    settingsUpdate.riotRegion = parsed.data.riotRegion;
  }

  let puuidMessage: string | null = null;
  const newRiotKey = parsed.data.riotApiKey?.trim();
  if (newRiotKey) {
    const newFingerprint = hashSecretFingerprint(newRiotKey);
    const keyChanged = newFingerprint !== prevSettings.riotKeyFingerprint;
    await setLocalEnvSecret('RIOT_API_KEY', newRiotKey);
    settingsUpdate.riotKeyFingerprint = newFingerprint;
    settingsUpdate.riotKeySavedAt = new Date().toISOString();

    await writePersonalCoachSettings(settingsUpdate);

    if (keyChanged) {
      const reRes = await handleRiotKeyChanged({
        apiKey: newRiotKey,
        gameName:
          parsed.data.riotIdGameName?.trim() ?? prevSettings.riotIdGameName,
        tagLine:
          parsed.data.riotIdTagLine?.trim() ?? prevSettings.riotIdTagLine,
        region: parsed.data.riotRegion ?? prevSettings.riotRegion,
      });
      puuidMessage = reRes.resolvedAccount
        ? `PUUID actualizado para ${reRes.resolvedAccount.gameName}#${reRes.resolvedAccount.tagLine} (historial intacto).`
        : reRes.warning;
    }
  } else if (Object.keys(settingsUpdate).length > 0) {
    await writePersonalCoachSettings(settingsUpdate);
  }

  const newGeminiKey = parsed.data.geminiApiKey?.trim();
  if (newGeminiKey) {
    await setLocalEnvSecret('GEMINI_API_KEY', newGeminiKey);
  }

  const status = await buildSafeStatus();
  return NextResponse.json({
    ...status,
    puuidMessage,
  });
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const provider = url.searchParams.get('provider')?.toLowerCase();

  if (provider === 'riot') {
    await deleteLocalEnvSecret('RIOT_API_KEY');
    await writePersonalCoachSettings({
      riotKeyFingerprint: null,
      riotKeySavedAt: null,
      resolvedRiotAccount: null,
    });
  } else if (provider === 'gemini') {
    await deleteLocalEnvSecret('GEMINI_API_KEY');
  } else {
    return NextResponse.json(
      { error: 'Proveedor inválido. Usá ?provider=riot o ?provider=gemini.' },
      { status: 400 }
    );
  }

  return NextResponse.json(await buildSafeStatus());
}
