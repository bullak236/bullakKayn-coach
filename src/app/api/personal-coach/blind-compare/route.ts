import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createBlindComparison,
  listBlindComparisons,
  resolveBlindComparison,
} from '@/lib/coachEvaluationStore';

export const dynamic = 'force-dynamic';

const CreateSchema = z.object({
  action: z.literal('create'),
  matchKey: z.string().min(1).max(60),
  externalAppLabel: z.string().min(1).max(40).default('iTero'),
  bullakText: z.string().min(1).max(1200),
  externalText: z.string().min(1).max(1200),
});

const ResolveSchema = z.object({
  action: z.literal('resolve'),
  id: z.string().min(1),
  pickedSide: z.enum(['A', 'B', 'TIE']),
});

export async function GET() {
  const data = await listBlindComparisons();
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsedCreate = CreateSchema.safeParse(raw);
  if (parsedCreate.success) {
    const entry = await createBlindComparison(parsedCreate.data);
    const all = await listBlindComparisons();
    return NextResponse.json({ entry, ...all });
  }

  const parsedResolve = ResolveSchema.safeParse(raw);
  if (parsedResolve.success) {
    const entry = await resolveBlindComparison(parsedResolve.data);
    if (!entry) {
      return NextResponse.json({ error: 'Comparación no encontrada.' }, { status: 404 });
    }
    const all = await listBlindComparisons();
    return NextResponse.json({ entry, ...all });
  }

  return NextResponse.json(
    { error: 'Parámetros inválidos para comparación a ciegas.' },
    { status: 400 }
  );
}
