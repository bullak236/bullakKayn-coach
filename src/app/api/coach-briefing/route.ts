import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { DraftAnalysisResult } from '@/engine/types';
import { generateCoachBriefing } from '@/lib/coachBriefing';
import {
  KaynFormSchema,
  LaneIdSchema,
  MapSideSchema,
  OrderedBuildPlanSchema,
} from '@/lib/schemas';

export const dynamic = 'force-dynamic';

const CoachBriefingRequestSchema = z.object({
  analysis: z
    .object({
      patchVersion: z.string().min(1),
      mapSide: MapSideSchema,
      resolvedEnemies: z.array(
        z
          .object({
            championId: z.number().int().positive(),
            name: z.string().min(1),
            role: z.string().min(1),
          })
          .passthrough()
      ),
      resolvedAllies: z.array(
        z
          .object({
            championId: z.number().int().positive(),
            name: z.string().min(1),
            role: z.string().min(1),
          })
          .passthrough()
      ),
      formRecommendation: z
        .object({
          recommendedForm: KaynFormSchema,
          confidencePercent: z.number(),
        })
        .passthrough(),
      orderedBuild: OrderedBuildPlanSchema,
      macroPlan: z
        .object({
          priorityLane: LaneIdSchema,
          jungleMatchup: z
            .object({
              enemyJunglerName: z.string().min(1),
              summary: z.string().min(1),
            })
            .passthrough(),
          teamfightPlan: z.tuple([z.string(), z.string(), z.string()]),
        })
        .passthrough(),
    })
    .passthrough(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = CoachBriefingRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Payload de DraftAnalysisResult inválido para coach-briefing.' },
        { status: 400 }
      );
    }

    const result = await generateCoachBriefing(
      parsed.data.analysis as unknown as DraftAnalysisResult
    );
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Solicitud inválida en coach-briefing.' },
      { status: 400 }
    );
  }
}
