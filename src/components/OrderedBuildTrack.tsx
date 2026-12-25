'use client';

import { useState } from 'react';
import type {
  BuildSlotRecommendation,
  FirstBackPlan,
  OrderedBuildPlan,
} from '@/engine/types';
import { ArrowRightIcon, ChevronDownIcon } from '@/components/icons';

interface OrderedBuildTrackProps {
  orderedBuild: OrderedBuildPlan;
  otpTopCoreItemIds?: ReadonlySet<number>;
  firstBackPlan?: FirstBackPlan;
}

const SLOT_DESCRIPTORS: ReadonlyArray<{
  key: keyof OrderedBuildPlan;
  stepNum: number;
  label: string;
}> = [
  { key: 'starter', stepNum: 1, label: 'Inicial' },
  { key: 'firstCore', stepNum: 2, label: '1.º Core' },
  { key: 'boots', stepNum: 3, label: 'Botas' },
  { key: 'secondCore', stepNum: 4, label: '2.º Core' },
  { key: 'thirdSlot', stepNum: 5, label: '3.º Slot' },
  { key: 'fourthSlot', stepNum: 6, label: '4.º Slot' },
  { key: 'fifthSlot', stepNum: 7, label: '5.º Slot' },
];

const goldFormatter = new Intl.NumberFormat('es-AR');

export function OrderedBuildTrack({
  orderedBuild,
  otpTopCoreItemIds,
  firstBackPlan,
}: OrderedBuildTrackProps) {
  const [openAltSlot, setOpenAltSlot] = useState<keyof OrderedBuildPlan | null>(
    null
  );

  return (
    <section
      data-testid="ordered-build-track"
      aria-labelledby="ordered-build-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3.5">
        <h2
          id="ordered-build-heading"
          className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          Secuencia Exacta de Compra (1 → 7)
        </h2>
        <span className="text-xs text-[var(--text-muted)]">
          Orden optimizado según escudos, curación, armadura y CC del draft rival
        </span>
      </div>

      {/* Hairline-divided sequential rail (no nested cards) */}
      <ol className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] md:grid-cols-2 lg:grid-cols-7 lg:divide-x lg:divide-y-0">
        {SLOT_DESCRIPTORS.map(({ key, stepNum, label }, index) => {
          const slot: BuildSlotRecommendation = orderedBuild[key];
          const isAltsOpen = openAltSlot === key;

          return (
            <li
              key={key}
              data-testid={`build-slot-${key}`}
              className="flex flex-col justify-between p-3.5"
            >
              <div>
                {/* Step header with directional connector */}
                <div className="flex items-center justify-between gap-1 pb-2.5">
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--bg-interactive)] text-[11px] font-bold tabular-nums text-[var(--text-primary)]">
                      {stepNum}
                    </span>
                    {label}
                    {(key === 'firstCore' || key === 'secondCore') &&
                    otpTopCoreItemIds?.has(slot.itemId) ? (
                      <span
                        data-testid={`otp-core-match-${key}`}
                        title="Coincide con el top 5 de ítems core de OTPs en este parche"
                        className="rounded border border-emerald-400/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200"
                      >
                        Top OTP
                      </span>
                    ) : null}
                  </span>

                  {index < SLOT_DESCRIPTORS.length - 1 ? (
                    <ArrowRightIcon className="hidden h-3.5 w-3.5 text-[var(--text-muted)] lg:block" />
                  ) : null}
                </div>

                {/* Item Icon + Gold row, followed by full non-truncated 2-line name */}
                <div className="flex items-center justify-between gap-2">
                  <img
                    src={slot.iconUrl}
                    alt=""
                    width={40}
                    height={40}
                    className="h-10 w-10 shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] object-cover"
                  />
                  <span className="rounded bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-300">
                    {goldFormatter.format(slot.totalGold)} oro
                  </span>
                </div>
                <p
                  translate="no"
                  data-testid={`build-slot-${key}-name`}
                  className="mt-2 line-clamp-2 text-[13px] leading-snug font-semibold text-[var(--text-primary)]"
                >
                  {slot.itemName}
                </p>

                {/* Positional Rationale */}
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {slot.reason}
                </p>
              </div>

              {/* Situational Alternatives Disclosure */}
              {slot.alternatives.length > 0 ? (
                <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
                  <button
                    type="button"
                    aria-expanded={isAltsOpen}
                    onClick={() =>
                      setOpenAltSlot((prev) => (prev === key ? null : key))
                    }
                    className="flex w-full items-center justify-between rounded px-1 py-0.5 text-left text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <span>Alternativas ({slot.alternatives.length})</span>
                    <ChevronDownIcon
                      className={`h-3.5 w-3.5 transition-transform ${
                        isAltsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isAltsOpen ? (
                    <ul className="mt-2 space-y-2">
                      {slot.alternatives.map((alt) => (
                        <li
                          key={alt.itemId}
                          className="flex items-start gap-2 rounded-md bg-[var(--bg-canvas)] p-2 text-[11px]"
                        >
                          <img
                            src={alt.iconUrl}
                            alt=""
                            width={28}
                            height={28}
                            loading="lazy"
                            className="h-7 w-7 shrink-0 rounded object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              translate="no"
                              className="truncate font-semibold text-[var(--text-primary)]"
                            >
                              {alt.itemName}{' '}
                              <span className="font-normal tabular-nums text-amber-300">
                                ({goldFormatter.format(alt.totalGold)}g)
                              </span>
                            </p>
                            <p className="mt-0.5 leading-snug text-[var(--text-secondary)]">
                              {alt.reason}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* First Back Gold Breakpoints Strip */}
      {firstBackPlan ? (
        <div
          data-testid="first-back-strip"
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-4 py-3"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Breakpoints de Primer Back (rumbo a{' '}
              <span translate="no">{firstBackPlan.firstCoreItemName}</span>)
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Precios reales del parche actual
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            {firstBackPlan.tiers.map((tier) => (
              <div
                key={tier.tierKey}
                data-testid={`first-back-tier-${tier.tierKey}`}
                className="flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {tier.label}
                  </span>
                  <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-300">
                    {goldFormatter.format(tier.totalGold)} oro
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {tier.components.map((comp) => (
                    <span
                      key={comp.id}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-secondary)]"
                    >
                      <img
                        src={comp.iconUrl}
                        alt=""
                        width={20}
                        height={20}
                        className="h-5 w-5 rounded-sm object-cover"
                      />
                      <span translate="no" className="font-medium text-[var(--text-primary)]">
                        {comp.quantity > 1 ? `${comp.quantity}× ` : ''}
                        {comp.name}
                      </span>
                    </span>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
                  {tier.note}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
