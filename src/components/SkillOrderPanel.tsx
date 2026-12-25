import type { KaynForm, SkillOrderPlan, SpellSlot } from '@/engine/types';

interface SkillOrderPanelProps {
  skillOrder: SkillOrderPlan;
  recommendedForm: KaynForm;
}

const SPELL_ROWS: readonly SpellSlot[] = ['Q', 'W', 'E', 'R'] as const;

const FORM_ACCENT: Readonly<
  Record<KaynForm, { badge: string; cellActive: string; label: string }>
> = {
  BLUE: {
    badge: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    cellActive: 'bg-sky-500 text-slate-950',
    label: 'text-sky-300',
  },
  RED: {
    badge: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
    cellActive: 'bg-rose-500 text-slate-950',
    label: 'text-rose-300',
  },
  PURPLE: {
    badge: 'border-purple-400/50 bg-purple-500/15 text-purple-200',
    cellActive: 'bg-purple-500 text-slate-950',
    label: 'text-purple-300',
  },
};

export function SkillOrderPanel({
  skillOrder,
  recommendedForm,
}: SkillOrderPanelProps) {
  const accent = FORM_ACCENT[recommendedForm];
  const spellBySlot = new Map(skillOrder.kaynSpells.map((s) => [s.slot, s]));

  const level3BadgeLabel =
    skillOrder.level3Choice === 'Q2_FAST_CLEAR'
      ? 'Nv. 3: Q2 Fast Clear'
      : 'Nv. 3: W Early Play';

  return (
    <section
      data-testid="skill-order-panel"
      aria-labelledby="skill-order-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            id="skill-order-heading"
            className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            Orden de Habilidades (1–18)
          </h2>
          <span
            data-testid="skill-max-order-label"
            className={`rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${accent.badge}`}
          >
            {skillOrder.maxOrderLabel}
          </span>
        </div>

        <span
          data-testid="skill-level3-badge"
          className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
            skillOrder.level3Choice === 'Q2_FAST_CLEAR'
              ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
              : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {level3BadgeLabel}
        </span>
      </div>

      {/* Compact 1-18 Grid */}
      <div className="mt-3 overflow-x-auto pb-1">
        <table
          aria-label="Grilla de subida de habilidades del nivel 1 al 18"
          className="w-full min-w-[680px] border-separate border-spacing-y-1 text-xs"
        >
          <thead>
            <tr>
              <th className="w-[148px] pr-2 text-left text-[11px] font-medium text-[var(--text-muted)]">
                Habilidad
              </th>
              {skillOrder.levels.map((_, idx) => (
                <th
                  key={idx}
                  className={`w-7 text-center text-[10px] font-semibold tabular-nums ${
                    idx === 2
                      ? 'text-emerald-300'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {idx + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SPELL_ROWS.map((slot) => {
              const spell = spellBySlot.get(slot);
              return (
                <tr key={slot}>
                  <td className="pr-2">
                    <div className="flex items-center gap-2">
                      {spell ? (
                        <img
                          src={spell.iconUrl}
                          alt=""
                          width={24}
                          height={24}
                          className="h-6 w-6 shrink-0 rounded border border-[var(--border-strong)] object-cover"
                        />
                      ) : (
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-bold text-[var(--text-primary)]">
                          {slot}
                        </span>
                      )}
                      <div className="min-w-0">
                        <span className="font-bold text-[var(--text-primary)]">
                          {slot}
                        </span>{' '}
                        <span
                          translate="no"
                          className="truncate text-[11px] text-[var(--text-secondary)]"
                        >
                          {spell?.name ?? slot}
                        </span>
                      </div>
                    </div>
                  </td>
                  {skillOrder.levels.map((pickedSlot, lvlIdx) => {
                    const isPicked = pickedSlot === slot;
                    const isLvl3Highlight = isPicked && lvlIdx === 2;
                    return (
                      <td key={lvlIdx} className="text-center">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded text-[11px] font-bold tabular-nums ${
                            isPicked
                              ? `${accent.cellActive} ${
                                  isLvl3Highlight
                                    ? 'ring-2 ring-emerald-300 ring-offset-1 ring-offset-[var(--bg-panel)]'
                                    : ''
                                }`
                              : 'bg-[var(--bg-canvas)] text-transparent'
                          }`}
                        >
                          {isPicked ? slot : '·'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tactical explanations */}
      <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] md:grid-cols-2">
        <p>
          <strong className="font-semibold text-[var(--text-primary)]">
            Decisión Nivel 3:
          </strong>{' '}
          {skillOrder.level3Reason}
        </p>
        <p>
          <strong className="font-semibold text-[var(--text-primary)]">
            Prioridad de maxeo:
          </strong>{' '}
          {skillOrder.maxOrderReason}
        </p>
      </div>
    </section>
  );
}
