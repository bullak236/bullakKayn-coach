import { NextResponse } from 'next/server';
import { createDefaultRoutinePlan } from '@/engine/personalCoachEngine';
import { RoutinePlanSchema } from '@/lib/personalCoachSchemas';
import {
  readRoutinePlan,
  writeRoutinePlan,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const existing = await readRoutinePlan();
  return NextResponse.json({
    routine: existing ?? createDefaultRoutinePlan(),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = RoutinePlanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Rutina inválida.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const saved = await writeRoutinePlan(parsed.data);
  return NextResponse.json({ routine: saved });
}
