import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  DeathCauseTagSchema,
  PersonalTransformSchema,
} from '@/lib/personalCoachSchemas';
import { updateMatchPostGameReview } from '@/lib/personalCoachStore';
import { KaynFormSchema } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

const PatchReviewSchema = z.object({
  transform: PersonalTransformSchema.nullable().optional(),
  style: KaynFormSchema.nullable().optional(),
  suggestedFormByEngine: KaynFormSchema.nullable().optional(),
  deathTags: z.record(z.string(), DeathCauseTagSchema).optional(),
  note: z.string().max(1000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ matchKey: string }> }
) {
  const { matchKey } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = PatchReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Revisión post-partida inválida.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const updated = await updateMatchPostGameReview(matchKey, parsed.data);
  if (!updated) {
    return NextResponse.json(
      { error: 'Partida no encontrada.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ match: updated });
}
