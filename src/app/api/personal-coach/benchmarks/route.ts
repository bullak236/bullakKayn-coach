import { NextResponse } from 'next/server';
import {
  loadCoachBenchmarks,
  saveCoachBenchmarksOverride,
} from '@/lib/coachBenchmarks';
import { CoachBenchmarksFileSchema } from '@/lib/personalCoachSchemas';

export const dynamic = 'force-dynamic';

export async function GET() {
  const benchmarks = await loadCoachBenchmarks();
  return NextResponse.json({ benchmarks });
}

export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = CoachBenchmarksFileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Benchmarks inválidos.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const saved = await saveCoachBenchmarksOverride(parsed.data);
  return NextResponse.json({ benchmarks: saved });
}
