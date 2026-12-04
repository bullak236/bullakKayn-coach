import { NextResponse } from 'next/server';
import { checkGitHubReleaseUpdate } from '@/lib/updateChecker';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await checkGitHubReleaseUpdate();
  return NextResponse.json(result, { status: 200 });
}
