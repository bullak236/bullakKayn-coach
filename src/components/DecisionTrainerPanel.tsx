'use client';

import { useState } from 'react';
import type { DecisionTrainerResult } from '@/engine/decisionTrainerEngine';

interface DecisionTrainerPanelProps {
  trainer: DecisionTrainerResult | null;
}

export function DecisionTrainerPanel({ trainer }: DecisionTrainerPanelProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});

  return (
    <section
      data-testid="decision-trainer-panel"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Entrenador de decisiones («¿Qué hacés acá?»)
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            Armado con situaciones de tus partidas; las respuestas salen únicamente de la base de conocimiento aprobada.
          </p>
        </div>
        {trainer ? (
          <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
            {trainer.approvedKnowledgeCount} reglas aprobadas
          </span>
        ) : null}
      </div>

      {!trainer ? (
        <p className="mt-2.5 text-[var(--text-muted)]">Cargando escenarios...</p>
      ) : trainer.status === 'NEEDS_APPROVED_KNOWLEDGE' ? (
        <p className="mt-2.5 rounded-md border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
          Para evitar respuestas sin validar, aprobá primero al menos una entrada en la sección «Base de conocimiento de Kayn» acá arriba.
        </p>
      ) : trainer.questions.length === 0 ? (
        <p className="mt-2.5 text-[var(--text-muted)]">
          No se encontraron situaciones nuevas que coincidan con tus reglas aprobadas.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {trainer.questions.map((q) => {
            const picked = answers[q.id];
            const answered = picked !== undefined;
            return (
              <div
                key={q.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
              >
                <p className="font-semibold text-[var(--text-primary)]">
                  {q.scenario}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-1.5">
                  {q.options.map((opt, idx) => {
                    const isCorrect = idx === q.correctIndex;
                    const isPicked = idx === picked;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: idx }))
                        }
                        className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                          answered
                            ? isCorrect
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                              : isPicked
                                ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-sky-400/50 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {answered ? (
                  <p className="mt-2 text-[11px] text-sky-200">
                    Fuente aprobada ({q.knowledgeTitle}): {q.explanation}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
