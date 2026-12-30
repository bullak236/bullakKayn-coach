import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  readMatchupNotes,
  upsertMatchupNote,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

const UpsertNoteSchema = z.object({
  enemyJunglerId: z.number().int().positive(),
  enemyJunglerName: z.string().min(1),
  note: z.string().max(1000),
});

export async function GET() {
  const notes = await readMatchupNotes();
  return NextResponse.json({ notes });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = UpsertNoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Nota de matchup inválida.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const notes = await upsertMatchupNote(parsed.data);
  return NextResponse.json({ notes });
}
