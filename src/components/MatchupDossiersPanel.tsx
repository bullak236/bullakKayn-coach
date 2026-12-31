'use client';

import { useState } from 'react';
import type { MatchupDossier } from '@/engine/matchupDossierEngine';

interface MatchupDossiersPanelProps {
  dossiers: MatchupDossier[];
  onSaveNote: (enemyJunglerId: number, enemyJunglerName: string, note: string) => Promise<void>;
}

export function MatchupDossiersPanel({
  dossiers,
  onSaveNote,
}: MatchupDossiersPanelProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  return (
    <section
      data-testid="matchup-dossiers-panel"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:col-span-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Fichas de matchup automáticas ({dossiers.length})
        </h3>
        <span className="text-[11px] text-[var(--text-muted)]">
          Historial propio + referencia OTP + tu nota + plan
        </span>
      </div>

      <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
        {dossiers.length === 0 ? (
          <p className="text-[var(--text-muted)]">
            Sincronizá partidas SoloQ para armar tus fichas de matchup automáticas.
          </p>
        ) : (
          dossiers.map((d) => (
            <div
              key={d.enemyJunglerId}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[var(--text-primary)]">
                    vs {d.enemyJunglerName}
                  </strong>
                  {d.smallSampleWarning ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                      {d.games}p (muestra chica)
                    </span>
                  ) : null}
                </div>
                <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                  {d.wins}W/{d.games - d.wins}L ({d.winrate}%) · GD@10:{' '}
                  {d.avgGoldDiffAt10 ?? '—'} · CSD@10: {d.avgCsDiffAt10 ?? '—'} · Muertes&lt;10:{' '}
                  {d.avgDeathsPre10 ?? '—'}
                </span>
              </div>

              <p className="mt-1 text-[11px] tabular-nums text-purple-200/90">
                OTP ref:{' '}
                {d.otpReference.sampleSize > 0
                  ? `${d.otpReference.sampleSize}p · Oro@10 ${d.otpReference.medianGoldAt10 ?? '—'} · Transf. ${d.otpReference.medianTransformMin ?? '—'}m`
                  : 'sin partidas cacheadas en este matchup'}
              </p>

              {d.plan ? (
                <p className="mt-1 text-[11px] text-sky-200">
                  Plan ({d.plan.verifiedByUser ? 'aprobado' : 'sin verificar'}):{' '}
                  {d.plan.actionableRule}
                </p>
              ) : null}

              {editingId === d.enemyJunglerId ? (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Tu nota táctica..."
                    className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void onSaveNote(d.enemyJunglerId, d.enemyJunglerName, noteDraft).then(() => {
                        setEditingId(null);
                        setNoteDraft('');
                      });
                    }}
                    className="rounded bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200"
                  >
                    Guardar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(d.enemyJunglerId);
                    setNoteDraft(d.note);
                  }}
                  className="mt-1 text-left text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {d.note ? `Tu nota: ${d.note}` : '+ Agregar nota personal'}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
