'use client';

import type { DeathListEntry } from '@/engine/personalCoachEngine';
import type { DeathCauseTag } from '@/lib/personalCoachSchemas';

interface DeathReviewQueueProps {
  deaths: readonly DeathListEntry[];
  onTagDeath: (matchKey: string, timestampSec: number, tag: DeathCauseTag) => Promise<void>;
}

const TAG_OPTIONS: ReadonlyArray<{ value: DeathCauseTag; label: string }> = [
  { value: 'INVADE_SIN_INFO', label: 'Invade sin info' },
  { value: 'GANK_FORZADO', label: 'Gank forzado' },
  { value: 'PELEA_OBJETIVO', label: 'Pelea objetivo' },
  { value: 'UNO_V_UNO_SIN_FORMA', label: '1v1 sin forma' },
  { value: 'SOBRE_EXTENSION', label: 'Sobre-extensión' },
];

export function DeathReviewQueue({ deaths, onTagDeath }: DeathReviewQueueProps) {
  return (
    <section
      data-testid="death-review-queue"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Cola de Revisión de Muertes ({deaths.length})
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            Minuto y segundo exacto para saltar directo en la repetición y etiquetar la causa.
          </p>
        </div>
      </div>

      {deaths.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          Todavía no hay muertes registradas con timestamp en este filtro.
        </p>
      ) : (
        <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto text-xs">
          {deaths.slice(0, 20).map((d) => (
            <div
              key={`${d.matchKey}-${d.timestampSec}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  title="Copiar minuto:segundo"
                  onClick={() =>
                    void navigator.clipboard?.writeText(d.minuteLabel).catch(() => undefined)
                  }
                  className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
                >
                  {d.minuteLabel}
                </button>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {d.matchKey}
                </span>
              </div>
              <select
                aria-label={`Causa muerte ${d.matchKey} ${d.minuteLabel}`}
                value={d.causeTag ?? ''}
                onChange={(e) => {
                  const val = e.target.value as DeathCauseTag;
                  if (val) void onTagDeath(d.matchKey, d.timestampSec, val);
                }}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                <option value="">Sin etiquetar</option>
                {TAG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
