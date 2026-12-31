import { NextResponse } from 'next/server';
import {
  exportPersonalCoachBackup,
  importPersonalCoachBackup,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const bundle = await exportPersonalCoachBackup();
  await writePersonalCoachSettings({ lastBackupAt: bundle.exportedAt });
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="bullakkayn-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    },
  });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Archivo JSON inválido.' }, { status: 400 });
  }

  try {
    const result = await importPersonalCoachBackup(raw);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Respaldo inválido: ${err.message}`
            : 'No se pudo importar el respaldo.',
      },
      { status: 400 }
    );
  }
}
