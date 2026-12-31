import { NextResponse } from 'next/server';
import { buildDiagnosticsSnapshot } from '@/lib/connectionVerifier';

export const dynamic = 'force-dynamic';

export async function GET() {
  const snapshot = await buildDiagnosticsSnapshot();
  return NextResponse.json(snapshot);
}
