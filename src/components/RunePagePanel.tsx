import type { RunePageRecommendation } from '@/engine/types';

interface RunePagePanelProps {
  runes: RunePageRecommendation;
}

const TREE_LABELS_ES: Readonly<Record<string, string>> = {
  Precision: 'Precisión',
  Domination: 'Dominación',
  Sorcery: 'Brujería',
  Resolve: 'Valor',
  Inspiration: 'Inspiración',
};

function treeEs(tree: string): string {
  return TREE_LABELS_ES[tree] ?? tree;
}

export function RunePagePanel({ runes }: RunePagePanelProps) {
  return (
    <section
      data-testid="rune-page-panel"
      aria-labelledby="runes-panel-heading"
      className="flex h-full flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <h2
          id="runes-panel-heading"
          className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
        >
          Runas
        </h2>
        <span className="text-xs font-medium text-[var(--text-muted)]">
          {treeEs(runes.primaryTree)} + {treeEs(runes.secondaryTree)}
        </span>
      </div>

      <div className="mt-3 grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Primary Tree */}
        <div>
          <div className="flex items-center gap-2.5">
            <img
              src={runes.keystone.iconUrl}
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-0.5 object-contain"
            />
            <div className="min-w-0">
              <p
                data-testid="keystone-rune-name"
                className="truncate text-sm font-bold text-[var(--text-primary)]"
              >
                {runes.keystone.name}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {treeEs(runes.primaryTree)}
              </p>
            </div>
          </div>

          <ul className="mt-2.5 space-y-1.5">
            {runes.primaryPerks.map((perk) => (
              <li key={perk.id} className="flex items-center gap-2">
                <img
                  src={perk.iconUrl}
                  alt=""
                  width={24}
                  height={24}
                  className="h-6 w-6 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 object-contain"
                />
                <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                  {perk.name}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Secondary Tree + Stat Shards */}
        <div className="flex flex-col justify-between gap-2.5 sm:border-l sm:border-[var(--border-subtle)] sm:pl-3">
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
              {treeEs(runes.secondaryTree)}
            </p>
            <ul className="mt-2 space-y-1.5">
              {runes.secondaryPerks.map((perk) => (
                <li key={perk.id} className="flex items-center gap-2">
                  <img
                    src={perk.iconUrl}
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 object-contain"
                  />
                  <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                    {perk.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
              Fragmentos
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {runes.statShards.map((shard, idx) => (
                <span
                  key={idx}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  {shard}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
