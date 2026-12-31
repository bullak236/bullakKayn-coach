import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  loadKaynKnowledgeBase,
  setKaynKnowledgeApproval,
} from '@/lib/kaynKnowledgeStore';

export const dynamic = 'force-dynamic';

const ApprovalPatchSchema = z.object({
  id: z.string().min(3).max(80),
  verifiedByUser: z.boolean(),
});

export async function GET() {
  try {
    const entries = await loadKaynKnowledgeBase();
    return NextResponse.json({
      total: entries.length,
      verifiedCount: entries.filter((e) => e.verifiedByUser).length,
      entries,
    });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo cargar la base de conocimiento de Kayn.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const parsed = ApprovalPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parámetros de aprobación inválidos.' },
      { status: 400 }
    );
  }

  const entries = await setKaynKnowledgeApproval(
    parsed.data.id,
    parsed.data.verifiedByUser
  );
  const exists = entries.some((e) => e.id === parsed.data.id);
  if (!exists) {
    return NextResponse.json(
      { error: `Entrada no encontrada: ${parsed.data.id}` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    total: entries.length,
    verifiedCount: entries.filter((e) => e.verifiedByUser).length,
    entries,
  });
}
