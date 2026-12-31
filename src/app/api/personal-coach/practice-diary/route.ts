import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addPracticeEntry,
  readPracticeEntries,
} from '@/lib/practiceDiaryStore';
import { MapSideSchema } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

const CreateEntrySchema = z.object({
  date: z.string().trim().min(4).max(20),
  route: z.string().trim().min(2).max(120),
  mapSide: MapSideSchema,
  clearTimeSec: z.number().int().min(60).max(600),
  smiteChargesUsed: z.number().int().min(0).max(2),
  note: z.string().max(240).optional().default(''),
});

export async function GET() {
  const entries = await readPracticeEntries();
  const bestSec =
    entries.length > 0 ? Math.min(...entries.map((e) => e.clearTimeSec)) : null;
  return NextResponse.json({
    entries,
    bestClearTimeSec: bestSec,
    benchmarksSec: { s26FastTarget: 195, s26SolidTarget: 205 },
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = CreateEntrySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Entrada inválida.' }, { status: 400 });
  }
  const entries = await addPracticeEntry(parsed.data);
  const bestSec =
    entries.length > 0 ? Math.min(...entries.map((e) => e.clearTimeSec)) : null;
  return NextResponse.json({
    entries,
    bestClearTimeSec: bestSec,
    benchmarksSec: { s26FastTarget: 195, s26SolidTarget: 205 },
  });
}
