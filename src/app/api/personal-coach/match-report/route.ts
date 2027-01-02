import { NextResponse } from 'next/server';
import { z } from 'zod';
import { GeminiProviderAdapter } from '@/lib/aiProviderAdapter';
import { syncPatchData } from '@/lib/patchSync';
import { listPersonalMatches } from '@/lib/personalCoachStore';
import { generatePostMatchReport } from '@/lib/postMatchNarrator';

export const dynamic = 'force-dynamic';

const MatchReportRequestSchema = z.object({
  matchKey: z.string().trim().min(1).max(80).optional(),
});

export async function POST(request: Request) {
  let raw: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      raw = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = MatchReportRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parámetros inválidos.' },
      { status: 400 }
    );
  }

  const [matches, patch] = await Promise.all([
    listPersonalMatches(),
    syncPatchData().catch(() => null),
  ]);

  if (matches.length === 0) {
    return NextResponse.json(
      { error: 'Todavía no hay partidas guardadas para analizar.' },
      { status: 404 }
    );
  }

  const sortedByRecent = [...matches].sort(
    (a, b) => (b.gameCreation ?? 0) - (a.gameCreation ?? 0)
  );

  let target = parsed.data.matchKey
    ? sortedByRecent.find((m) => m.matchKey === parsed.data.matchKey)
    : undefined;

  if (parsed.data.matchKey && !target) {
    return NextResponse.json(
      { error: 'No encontramos esa partida en tu historial local.' },
      { status: 404 }
    );
  }

  if (!target) {
    target =
      sortedByRecent.find((m) => m.queueBucket === 'SOLOQ' && !m.isRemake) ??
      sortedByRecent.find((m) => !m.isRemake) ??
      sortedByRecent[0];
  }

  if (!target) {
    return NextResponse.json(
      { error: 'Todavía no hay partidas válidas para analizar.' },
      { status: 404 }
    );
  }

  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );
  const itemsById = new Map((patch?.items ?? []).map((item) => [item.id, item]));
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );

  const aiAdapter = new GeminiProviderAdapter();
  const report = await generatePostMatchReport({
    match: target,
    championNamesById,
    itemsById,
    completedItemIds,
    aiAdapter,
  });
  const usage = await aiAdapter.getUsageStatus();

  return NextResponse.json({
    report,
    usage,
  });
}
