'use client';

import type { DraftAnalysisResult } from '@/engine/types';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';

interface PreGameMatchPlanCardProps {
  analysis: DraftAnalysisResult;
  diagnosis: PersonalCoachDiagnosis | null;
}

const FORM_LABEL = {
  BLUE: 'Asesino Sombrío (Azul)',
  RED: 'Rhaast Bruiser (Rojo)',
  PURPLE: 'Rhaast Letalidad (Morado)',
} as const;

export function PreGameMatchPlanCard({
  analysis,
  diagnosis,
}: PreGameMatchPlanCardProps) {
  const enemyJg = analysis.macroPlan.jungleMatchup.enemyJunglerName;
  const matchupRow = diagnosis?.matchupNotebook.find(
    (r) => r.enemyJunglerName.toLowerCase() === enemyJg.toLowerCase()
  );

  return (
    <section
      data-testid="pregame-match-plan"
      className="rounded-xl border border-sky-500/35 bg-sky-950/15 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-sky-100">
          Plan Rápido de Partida (Champ Select)
        </h3>
        {diagnosis ? (
          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-200">
            Foco del día: {diagnosis.routine.primary.label}
          </span>
        ) : null}
      </div>

      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <p className="text-[10px] uppercase text-[var(--text-muted)]">Forma</p>
          <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
            {FORM_LABEL[analysis.formRecommendation.recommendedForm]}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <p className="text-[10px] uppercase text-[var(--text-muted)]">1.º Clear</p>
          <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
            {analysis.pathingPlan.routeName}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <p className="text-[10px] uppercase text-[var(--text-muted)]">
            Amenaza ({enemyJg})
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {analysis.macroPlan.jungleMatchup.summary}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <p className="text-[10px] uppercase text-[var(--text-muted)]">
            Tu nota vs {enemyJg}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {matchupRow?.note
              ? matchupRow.note
              : 'Sin nota personal aún (agregala en Coach Personal).'}
          </p>
        </div>
      </div>
    </section>
  );
}
