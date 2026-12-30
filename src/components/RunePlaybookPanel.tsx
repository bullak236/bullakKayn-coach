'use client';

import { useState } from 'react';
import type { PatchGuardianReport } from '@/engine/patchGuardian';
import type { RunePlaybookSummary } from '@/engine/runePlaybookEngine';

interface RunePlaybookPanelProps {
  playbook: RunePlaybookSummary;
  patchGuardian: PatchGuardianReport | null;
}

export function RunePlaybookPanel({
  playbook,
  patchGuardian,
}: RunePlaybookPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(
    playbook.entries[0]?.id ?? null
  );

  return (
    <section
      data-testid="rune-playbook-panel"
      aria-labelledby="rune-playbook-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <h2
          id="rune-playbook-heading"
          className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
        >
          Playbook de Runas y Ejecución
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {playbook.unverifiedCount > 0 ? (
            <span
              data-testid="unverified-runes-badge"
              className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200"
            >
              {playbook.unverifiedCount} sin verificar para este parche
            </span>
          ) : (
            <span className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
              Verificado para este parche
            </span>
          )}
        </div>
      </div>

      {patchGuardian?.needsReview ? (
        <div
          data-testid="patch-guardian-notice"
          className="mt-3 rounded-lg border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-xs text-amber-100"
        >
          <span className="font-semibold">Guardián de Parche: </span>
          {patchGuardian.summary}
        </div>
      ) : null}

      {/* Expandable per-rune execution cards */}
      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
        {playbook.entries.map((entry) => {
          const isOpen = expandedId === entry.id;
          return (
            <div
              key={entry.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setExpandedId(isOpen ? null : entry.id)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                    {entry.kind === 'KEYSTONE'
                      ? 'Clave'
                      : entry.kind === 'SHARD'
                        ? 'Shard'
                        : 'Runa'}
                  </span>
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {entry.nameEs}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {entry.isUnverifiedForPatch ? (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                      ref {entry.verifiedPatch} · sin verificar para este parche
                    </span>
                  ) : null}
                  <span className="text-xs text-[var(--text-muted)]">
                    {isOpen ? '−' : '+'}
                  </span>
                </div>
              </button>

              {isOpen ? (
                <div className="space-y-2 border-t border-[var(--border-subtle)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">Por qué entra: </span>
                    {entry.whyThisRune}
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--text-primary)]">Cómo se activa: </span>
                    {entry.howItActivates}
                  </p>
                  <p>
                    <span className="font-semibold text-emerald-300">Cómo explotarla: </span>
                    {entry.howToExploit}
                  </p>
                  <p>
                    <span className="font-semibold text-rose-300">Error común: </span>
                    {entry.commonMistakes}
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Dynamic Jack of All Trades Table */}
      {playbook.jackOfAllTrades ? (
        <div
          data-testid="jack-of-all-trades-table"
          className="mt-4 rounded-lg border border-purple-500/35 bg-purple-950/15 p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold text-purple-200">
              Tabla dinámica: Aprendiz de Todo (compra por compra)
            </h3>
            <span className="text-[11px] font-semibold tabular-nums text-purple-100">
              Máx: {playbook.jackOfAllTrades.maxUniqueStats} stats únicos
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {playbook.jackOfAllTrades.honestyNote}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-[11px]">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Compra</th>
                  <th className="py-1.5 pr-3 font-medium">Ítem</th>
                  <th className="py-1.5 pr-3 font-medium">Stats nuevos</th>
                  <th className="py-1.5 text-right font-medium">Acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]/50 text-[var(--text-secondary)]">
                {playbook.jackOfAllTrades.steps.map((step) => (
                  <tr key={step.slotKey}>
                    <td className="py-1.5 pr-3 font-medium text-[var(--text-primary)]">
                      {step.slotLabel}
                    </td>
                    <td className="py-1.5 pr-3">{step.itemName}</td>
                    <td className="py-1.5 pr-3">
                      {step.newStats.length > 0 ? step.newStats.join(', ') : '—'}
                    </td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">
                      {step.totalStacks}
                      {step.hits5 ? (
                        <span className="ml-1.5 rounded bg-sky-500/20 px-1 py-0.5 text-[10px] text-sky-200">
                          5 stacks
                        </span>
                      ) : null}
                      {step.hits10 ? (
                        <span className="ml-1.5 rounded bg-purple-500/30 px-1 py-0.5 text-[10px] text-purple-100">
                          10 stacks
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
