import type { RunePageRecommendation } from '@/engine/types';

interface RunePagePanelProps {
  runes: RunePageRecommendation;
}

export function RunePagePanel({ runes }: RunePagePanelProps) {
  return (
    <section
      data-testid="rune-page-panel"
      aria-labelledby="runes-panel-heading"
      className="flex h-full flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <h2
          id="runes-panel-heading"
          className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          Página de Runas Recomendada
        </h2>
        <span className="text-xs font-medium text-[var(--text-muted)]" translate="no">
          {runes.primaryTree} + {runes.secondaryTree}
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Primary Tree */}
        <div>
          <div className="flex items-center gap-3">
            <img
              src={runes.keystone.iconUrl}
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-1 object-contain"
            />
            <div>
              <p
                translate="no"
                data-testid="keystone-rune-name"
                className="text-sm font-bold text-[var(--text-primary)]"
              >
                {runes.keystone.name}
              </p>
              <p className="text-xs text-[var(--text-muted)]" translate="no">
                Rama Primaria · {runes.primaryTree}
              </p>
            </div>
          </div>

          <ul className="mt-3 space-y-2">
            {runes.primaryPerks.map((perk) => (
              <li key={perk.id} className="flex items-center gap-2.5">
                <img
                  src={perk.iconUrl}
                  alt=""
                  width={28}
                  height={28}
                  className="h-7 w-7 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 object-contain"
                />
                <span
                  translate="no"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  {perk.name}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Secondary Tree + Stat Shards */}
        <div className="flex flex-col justify-between gap-3 sm:border-l sm:border-[var(--border-subtle)] sm:pl-4">
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]" translate="no">
              Rama Secundaria · {runes.secondaryTree}
            </p>
            <ul className="mt-2.5 space-y-2">
              {runes.secondaryPerks.map((perk) => (
                <li key={perk.id} className="flex items-center gap-2.5">
                  <img
                    src={perk.iconUrl}
                    alt=""
                    width={28}
                    height={28}
                    className="h-7 w-7 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 object-contain"
                  />
                  <span
                    translate="no"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    {perk.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Fragmentos de Estadísticas
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {runes.statShards.map((shard, idx) => (
                <span
                  key={idx}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  {shard}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3.5 border-t border-[var(--border-subtle)] pt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
        {runes.note}
      </p>
    </section>
  );
}
